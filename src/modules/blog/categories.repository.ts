import type { SupabaseClient } from '@supabase/supabase-js';
import type { BlogCategory } from './categories.types.js';
import type { CreateBlogCategoryInput, UpdateBlogCategoryInput } from './categories.dtos.js';

const CATEGORY_SELECT = 'id, tenant_id, nome, slug, created_at, updated_at';

interface BlogCategoryRow {
  id: string;
  tenant_id: string;
  nome: string;
  slug: string;
  created_at: string;
  updated_at: string;
}

function mapCategory(row: BlogCategoryRow): BlogCategory {
  return {
    ...row,
    // Defaults para o contrato antigo do front.
    descricao: null,
    parent_id: null,
    display_order: 0,
    status: 'active',
  };
}

// Só persistência. Toda query filtra por tenant_id.
export class BlogCategoriesRepository {
  constructor(private readonly db: SupabaseClient) { }

  async findById(id: string, tenantId: string): Promise<BlogCategory | null> {
    const { data, error } = await this.db
      .from('blog_categories')
      .select(CATEGORY_SELECT)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCategory(data as BlogCategoryRow) : null;
  }

  async findBySlug(slug: string, tenantId: string): Promise<BlogCategory | null> {
    const { data, error } = await this.db
      .from('blog_categories')
      .select(CATEGORY_SELECT)
      .eq('slug', slug)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCategory(data as BlogCategoryRow) : null;
  }

  // O schema novo não tem status: todas as categorias são listáveis.
  async listActive(tenantId: string): Promise<BlogCategory[]> {
    return this.listAll(tenantId);
  }

  async listAll(tenantId: string): Promise<BlogCategory[]> {
    const { data, error } = await this.db
      .from('blog_categories')
      .select(CATEGORY_SELECT)
      .eq('tenant_id', tenantId)
      .order('nome');
    if (error) throw error;
    return ((data as BlogCategoryRow[] | null) ?? []).map(mapCategory);
  }

  async insert(values: CreateBlogCategoryInput & { slug: string; tenant_id: string }): Promise<BlogCategory> {
    const { data, error } = await this.db
      .from('blog_categories')
      .insert({
        tenant_id: values.tenant_id,
        nome: values.nome,
        slug: values.slug,
      })
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    return mapCategory(data as BlogCategoryRow);
  }

  async update(id: string, tenantId: string, values: UpdateBlogCategoryInput): Promise<BlogCategory> {
    const payload: Record<string, unknown> = {};
    if (values.nome !== undefined) payload.nome = values.nome;
    if (values.slug !== undefined) payload.slug = values.slug;

    const { data, error } = await this.db
      .from('blog_categories')
      .update(payload)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    return mapCategory(data as BlogCategoryRow);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const { error } = await this.db
      .from('blog_categories')
      .delete()
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }

  async countPostsByCategory(categoryId: string, tenantId: string): Promise<number> {
    const { count } = await this.db
      .from('blog_posts')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', categoryId)
      .eq('tenant_id', tenantId);
    return count ?? 0;
  }

  async countActivePosts(categoryId: string, tenantId: string): Promise<number> {
    const { count } = await this.db
      .from('blog_posts')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', categoryId)
      .eq('tenant_id', tenantId)
      .eq('status', 'published');
    return count ?? 0;
  }

  // Contagem de posts publicados por categoria, em UMA query (evita N+1 no front).
  async countActivePostsGrouped(tenantId: string): Promise<Map<string, number>> {
    const { data, error } = await this.db
      .from('blog_posts')
      .select('category_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'published')
      .not('category_id', 'is', null);
    if (error) throw error;
    const rows = (data as { category_id: string }[] | null) ?? [];
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(row.category_id, (map.get(row.category_id) ?? 0) + 1);
    }
    return map;
  }
}
