import type { SupabaseClient } from '@supabase/supabase-js';
import type { BlogPost, BlogPostListItem, PostStatus } from './posts.types.js';
import type { RelatedProductItem } from '../products/products.types.js';
import type { CreatePostInput, UpdatePostInput } from './posts.dtos.js';
import type { Pagination } from '../../shared/pagination/pagination.js';

// Schema novo: sem location, tags, created_by/updated_by.
const POST_SELECT =
  'id, tenant_id, category_id, title, slug, excerpt, content, cover_image_url, status, featured, published_at, meta_title, meta_description, og_image_url, created_at, updated_at';

// Tabela de associação post ↔ produto (serviços do tenant).
const POST_PRODUCTS_TABLE = 'post_products';
// Colunas da lista de produtos embutida no detalhe do post.
const RELATED_PRODUCT_COLUMNS =
  'id, nome, slug, images, kind, price, attributes, status, meta_title, meta_description, og_image_url';

export interface PostListFilters {
  pagination: Pagination;
  categoryId?: string;
  featured?: boolean;
  status?: PostStatus;
  publishedOnly: boolean;

}

interface PostRow {
  id: string;
  tenant_id: string;
  category_id: string | null;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  status: string | null;
  featured: boolean | null;
  published_at: string | null;
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  created_at: string;
  updated_at: string;
}

function mapPost(row: PostRow): BlogPost {
  return {
    ...row,
    status: (row.status ?? 'draft') as PostStatus,
    featured: row.featured ?? false,
    meta_title: row.meta_title ?? null,
    meta_description: row.meta_description ?? null,
    og_image_url: row.og_image_url ?? null,
    // Defaults para o contrato antigo do front.
    tags: [],
    created_by: null,
    updated_by: null,
  };
}

// Só persistência. Toda query filtra por tenant_id.
export class BlogPostsRepository {
  constructor(private readonly db: SupabaseClient) { }

  async findById(id: string, tenantId: string): Promise<BlogPost | null> {
    const { data, error } = await this.db
      .from('blog_posts')
      .select(POST_SELECT)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapPost(data as PostRow) : null;
  }

  async findBySlug(slug: string, tenantId: string): Promise<BlogPost | null> {
    const { data, error } = await this.db
      .from('blog_posts')
      .select(POST_SELECT)
      .eq('slug', slug)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapPost(data as PostRow) : null;
  }

  async list(
    tenantId: string,
    filters: PostListFilters,
  ): Promise<{ items: BlogPostListItem[]; total: number }> {
    let query = this.db
      .from('blog_posts')
      .select(POST_SELECT, { count: 'exact' })
      .eq('tenant_id', tenantId);

    if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters.featured !== undefined) query = query.eq('featured', filters.featured);

    if (filters.status) query = query.eq('status', filters.status);
    else if (filters.publishedOnly) query = query.eq('status', 'published');

    const { data, error, count } = await query
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range(
        filters.pagination.offset,
        filters.pagination.offset + filters.pagination.limit - 1,
      );
    if (error) throw error;

    return {
      items: ((data as PostRow[] | null) ?? []).map(mapPost),
      total: count ?? 0,
    };
  }

  async insert(
    values: CreatePostInput & {
      slug: string;
      tenant_id: string;
      published_at: string | null;
    },
  ): Promise<BlogPost> {
    const { data, error } = await this.db
      .from('blog_posts')
      .insert({
        tenant_id: values.tenant_id,
        title: values.title,
        slug: values.slug,
        excerpt: values.excerpt ?? null,
        content: values.content,
        cover_image_url: values.cover_image_url ?? null,
        status: values.status ?? 'draft',
        featured: values.featured ?? false,
        category_id: values.category_id ?? null,
        published_at: values.published_at,
        meta_title: values.meta_title ?? null,
        meta_description: values.meta_description ?? null,
        og_image_url: values.og_image_url ?? null,
      })
      .select(POST_SELECT)
      .single();
    if (error) throw error;
    return mapPost(data as PostRow);
  }

  async update(
    id: string,
    tenantId: string,
    values: UpdatePostInput & { published_at?: string | null },
  ): Promise<BlogPost> {
    const payload: Record<string, unknown> = {};

    if (values.title !== undefined) payload.title = values.title;
    if (values.slug !== undefined) payload.slug = values.slug;
    if (values.excerpt !== undefined) payload.excerpt = values.excerpt;
    if (values.content !== undefined) payload.content = values.content;
    if (values.cover_image_url !== undefined) payload.cover_image_url = values.cover_image_url;
    if (values.status !== undefined) payload.status = values.status;
    if (values.featured !== undefined) payload.featured = values.featured;
    if (values.category_id !== undefined) payload.category_id = values.category_id;
    if (values.published_at !== undefined) payload.published_at = values.published_at;
    if (values.meta_title !== undefined) payload.meta_title = values.meta_title;
    if (values.meta_description !== undefined) {
      payload.meta_description = values.meta_description;
    }
    if (values.og_image_url !== undefined) payload.og_image_url = values.og_image_url;

    const { data, error } = await this.db
      .from('blog_posts')
      .update(payload)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select(POST_SELECT)
      .single();
    if (error) throw error;
    return mapPost(data as PostRow);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const { error } = await this.db
      .from('blog_posts')
      .delete()
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }

  /**
   * Sincroniza `post_products`: apaga TODOS os vínculos atuais do post e
   * insere a nova lista (mantendo a ordem recebida).
   */
  async syncProducts(postId: string, tenantId: string, productIds: string[]): Promise<void> {
    // TEMP DEBUG (remover após diagnóstico): payload do sync.
    console.log('[syncProducts] post_id:', postId, '| tenant_id:', tenantId, '| product_ids:', productIds);

    const { error: deleteError } = await this.db
      .from(POST_PRODUCTS_TABLE)
      .delete()
      .eq('post_id', postId)
      .eq('tenant_id', tenantId);
    if (deleteError) throw deleteError;

    if (productIds.length === 0) return;

    const { error: insertError } = await this.db.from(POST_PRODUCTS_TABLE).insert(
      productIds.map((productId, index) => ({
        post_id: postId,
        product_id: productId,
        display_order: index,
        tenant_id: tenantId,
      })),
    );
    if (insertError) {
      // TEMP DEBUG: erro exato do Supabase (constraint FK, RLS, unique...).
      console.error('ERRO AO INSERIR PRODUTOS:', JSON.stringify(insertError, null, 2));
      throw insertError;
    }
  }

  /** Remove todos os vínculos post↔produto (usado antes de deletar o post). */
  async deleteAllProducts(postId: string, tenantId: string): Promise<void> {
    const { error } = await this.db
      .from(POST_PRODUCTS_TABLE)
      .delete()
      .eq('post_id', postId)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }

  /**
   * Produtos associados ao post (JOIN post_products → products), já
   * filtrados por tenant e, quando público, apenas `status = 'active'`.
   */
  async findRelatedProducts(
    postId: string,
    tenantId: string,
    includeInactive: boolean,
  ): Promise<RelatedProductItem[]> {
    let query = this.db
      .from(POST_PRODUCTS_TABLE)
      .select(`display_order, products!inner(${RELATED_PRODUCT_COLUMNS})`)
      .eq('post_id', postId)
      .eq('products.tenant_id', tenantId)
      .order('display_order');
    if (!includeInactive) query = query.eq('products.status', 'active');

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data as unknown as { products: RelatedProductItem }[] | null) ?? [];
    // `images` é coluna text/JSONB flexível: normaliza para array válido.
    return rows.map((row) => {
      const product = row.products;
      if (product && !Array.isArray(product.images)) {
        return { ...product, images: [] };
      }
      return product;
    });
  }

  // Quantos outros posts do tenant usam a mesma URL de capa.
  // Usado antes de remover a imagem do bucket (evita apagar em uso compartilhado).
  async countByCoverUrl(url: string, excludePostId: string, tenantId: string): Promise<number> {
    const { count } = await this.db
      .from('blog_posts')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('cover_image_url', url)
      .neq('id', excludePostId);
    return count ?? 0;
  }
}
