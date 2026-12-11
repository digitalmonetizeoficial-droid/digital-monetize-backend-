import { ConflictError } from '../../shared/errors/ConflictError.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { ValidationError } from '../../shared/errors/ValidationError.js';
import { buildMeta } from '../../shared/pagination/pagination.js';
import type { parsePagination } from '../../shared/pagination/pagination.js';
import { slugify } from '../../shared/utils/slug.js';
import { sanitizeHtml } from '../../shared/utils/sanitizeHtml.js';
import { normalizeSeoText } from '../../shared/utils/normalizeSeoText.js';
import { env } from '../../config/env.js';
import { logger } from '../../shared/logger.js';
import type { StorageService } from '../../shared/storage/StorageService.js';
import type { SupabaseStorageRepository } from '../../shared/storage/SupabaseStorageRepository.js';
import type { BlogCategoriesRepository } from './categories.repository.js';
import type {
  CreatePostInput,
  PaginatedPosts,
  PostDetailDto,
  PostDto,
  UpdatePostInput,
} from './posts.dtos.js';
import type { BlogPostsRepository } from './posts.repository.js';
import type { BlogPost, PostStatus } from './posts.types.js';
import type { ProductsRepository } from '../products/products.repository.js';
import type { RelatedProductItem } from '../products/products.types.js';

interface ListOptions {
  pagination: ReturnType<typeof parsePagination>;
  categoryId?: string;
  featured?: boolean;
  status?: PostStatus;
  publishedOnly: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Sentinela interna para "slug de categoria não existe no tenant".
const CATEGORY_NOT_FOUND = Symbol('CATEGORY_NOT_FOUND');

function toDto(post: BlogPost): PostDto {
  const { tenant_id: _tenantId, ...dto } = post;
  return dto;
}

export class BlogPostsService {
  constructor(
    private readonly repo: BlogPostsRepository,
    private readonly categoriesRepo: BlogCategoriesRepository,
    private readonly storage: StorageService,
    private readonly storageRepo: SupabaseStorageRepository,
    private readonly productsRepo: ProductsRepository,
  ) { }

  /**
   * Limpeza best-effort da capa antiga do bucket. NUNCA propaga erro
   * nem reverte a operação no banco.
   * Regras: só URLs do próprio bucket; só apaga se nenhuma outra linha
   * do tenant usar a mesma URL.
   */
  private async cleanupCoverImage(
    url: string | null | undefined,
    excludePostId: string,
    tenantId: string,
  ): Promise<void> {
    if (!url) return;
    try {
      const bucket = env.blogStorageBucket;
      const path = this.storageRepo.extractPathFromPublicUrl(url, bucket);
      if (!path) return; // URL externa ou de outro bucket: não mexe

      const sharedCount = await this.repo.countByCoverUrl(url, excludePostId, tenantId);
      if (sharedCount > 0) return; // ainda usada por outro post

      await this.storage.deleteImage(bucket, tenantId, path);
      logger.info('Cover image removed from storage', { path });
    } catch (err) {
      logger.warn('Failed to remove old cover image from storage', {
        url,
        error: String(err),
      });
    }
  }

  // Aceita UUID de categoria OU slug. Slug inexistente => filtro sem match.
  private async resolveCategoryId(
    category: string | undefined,
    tenantId: string,
  ): Promise<string | typeof CATEGORY_NOT_FOUND | null> {
    if (!category) return null;
    if (UUID_RE.test(category)) return category; // UUID válido: usa direto
    const cat = await this.categoriesRepo.findBySlug(category, tenantId);
    if (!cat) return CATEGORY_NOT_FOUND;
    return cat.id;
  }

  async list(tenantId: string, options: ListOptions): Promise<PaginatedPosts> {
    const categoryId = await this.resolveCategoryId(options.categoryId, tenantId);
    if (categoryId === CATEGORY_NOT_FOUND) {
      // Slug não existe no tenant: lista vazia (não 404, para não quebrar front).
      return {
        items: [],
        meta: buildMeta(0, options.pagination.page, options.pagination.limit),
      };
    }

    const { items, total } = await this.repo.list(tenantId, {
      pagination: options.pagination,
      categoryId: categoryId ?? undefined,
      featured: options.featured,
      status: options.status,
      publishedOnly: options.publishedOnly,
    });

    return {
      items: items.map(toDto),
      meta: buildMeta(total, options.pagination.page, options.pagination.limit),
    };
  }

  async getById(id: string, tenantId: string, publicOnly: boolean): Promise<PostDetailDto> {
    const post = await this.repo.findById(id, tenantId);
    if (!post || (publicOnly && post.status !== 'published')) {
      throw new NotFoundError('Post not found');
    }
    return this.withRelatedProducts(post, tenantId, publicOnly);
  }

  async getBySlug(slug: string, tenantId: string, publicOnly: boolean): Promise<PostDetailDto> {
    const post = await this.repo.findBySlug(slug, tenantId);
    if (!post || (publicOnly && post.status !== 'published')) {
      throw new NotFoundError('Post not found');
    }
    return this.withRelatedProducts(post, tenantId, publicOnly);
  }

  // Produtos do post para a rota dedicada GET /api/blog/posts/:id/products.
  // `:id` é o UUID do post (slug não é aceito aqui).
  async listProducts(
    id: string,
    tenantId: string,
    publicOnly: boolean,
  ): Promise<RelatedProductItem[]> {
    const post = await this.repo.findById(id, tenantId);
    if (!post || (publicOnly && post.status !== 'published')) {
      throw new NotFoundError('Post not found');
    }
    return this.repo.findRelatedProducts(post.id, tenantId, !publicOnly);
  }

  // Detalhe do post + produtos ligados via `post_products` (público vê só ativos).
  private async withRelatedProducts(
    post: BlogPost,
    tenantId: string,
    publicOnly: boolean,
  ): Promise<PostDetailDto> {
    const related = await this.repo.findRelatedProducts(post.id, tenantId, !publicOnly);
    return { ...toDto(post), related_products: related };
  }

  async create(tenantId: string, input: CreatePostInput): Promise<PostDto> {
    const slug = input.slug ?? slugify(input.title);
    if (!slug) throw new ValidationError('Could not generate a valid slug');

    if (await this.repo.findBySlug(slug, tenantId)) {
      throw new ConflictError(`Slug "${slug}" already exists in this tenant`);
    }
    if (input.category_id) {
      await this.assertCategoryInTenant(input.category_id, tenantId);
    }

    const status: PostStatus = input.status ?? 'draft';
    const { product_ids: productIds, ...postFields } = input;
    // TEMP DEBUG (remover após diagnóstico).
    console.log('[posts.create] product_ids recebidos:', JSON.stringify(productIds));
    if (productIds !== undefined) {
      await this.assertProductsInTenant(productIds, tenantId);
    }

    const post = await this.repo.insert({
      ...postFields,
      content: sanitizeHtml(input.content),
      slug,
      tenant_id: tenantId,
      status,
      published_at: status === 'published' ? new Date().toISOString() : null,
      meta_title: normalizeSeoText(input.meta_title) ?? null,
      meta_description: normalizeSeoText(input.meta_description) ?? null,
      og_image_url: normalizeSeoText(input.og_image_url) ?? null,
    });

    // Sincroniza a associação post ↔ produtos (tabela `post_products`).
    if (productIds !== undefined) {
      await this.repo.syncProducts(post.id, tenantId, productIds);
    }

    return toDto(post);
  }

  async update(id: string, tenantId: string, input: UpdatePostInput): Promise<PostDto> {
    const current = await this.repo.findById(id, tenantId);
    if (!current) throw new NotFoundError('Post not found');

    if (input.slug && input.slug !== current.slug) {
      if (await this.repo.findBySlug(input.slug, tenantId)) {
        throw new ConflictError(`Slug "${input.slug}" already exists in this tenant`);
      }
    }
    if (input.category_id) {
      await this.assertCategoryInTenant(input.category_id, tenantId);
    }

    const { product_ids: productIds, ...postFields } = input;
    // TEMP DEBUG (remover após diagnóstico).
    console.log('[posts.update] product_ids recebidos:', JSON.stringify(productIds));
    if (productIds !== undefined) {
      await this.assertProductsInTenant(productIds, tenantId);
    }

    // Regras de publicação:
    // - draft -> published: published_at = now (se ainda não tiver)
    // - published -> draft / archived: manter published_at (histórico)
    let published_at = current.published_at;
    if (input.status && input.status !== current.status) {
      if (input.status === 'published' && !published_at) {
        published_at = new Date().toISOString();
      }
    }

    const updated = await this.repo.update(id, tenantId, {
      ...postFields,
      content: input.content !== undefined ? sanitizeHtml(input.content) : undefined,
      published_at,
      // SEO: '' / espaços => null; ausente => preserva o valor atual.
      meta_title: normalizeSeoText(input.meta_title),
      meta_description: normalizeSeoText(input.meta_description),
      og_image_url: normalizeSeoText(input.og_image_url),
    });

    // Só sincroniza quando o campo vem no payload (omitir = preservar vínculos).
    if (productIds !== undefined) {
      await this.repo.syncProducts(id, tenantId, productIds);
    }

    // Depois de persistir: se a capa mudou, limpa a antiga (best-effort).
    const oldCover = current.cover_image_url;
    if (input.cover_image_url !== undefined && oldCover && oldCover !== input.cover_image_url) {
      await this.cleanupCoverImage(oldCover, id, tenantId);
    }
    return toDto(updated);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const post = await this.repo.findById(id, tenantId);
    if (!post) throw new NotFoundError('Post not found');

    // Antes de deletar a linha: limpa a capa (best-effort, nunca quebra).
    await this.cleanupCoverImage(post.cover_image_url, id, tenantId);
    // Remove os vínculos em `post_products` antes do post (libera FK).
    await this.repo.deleteAllProducts(id, tenantId);
    await this.repo.delete(id, tenantId);
  }

  private async assertCategoryInTenant(categoryId: string, tenantId: string): Promise<void> {
    const category = await this.categoriesRepo.findById(categoryId, tenantId);
    if (!category) throw new ValidationError('category_id does not exist in this tenant');
  }

  // Valida todos os produtos em uma única query (mesmo tenant).
  private async assertProductsInTenant(productIds: string[], tenantId: string): Promise<void> {
    const unique = [...new Set(productIds)];
    if (unique.length === 0) return;
    const found = await this.productsRepo.findManyByIds(unique, tenantId);
    if (found.length !== unique.length) {
      const missing = unique.filter((pid) => !found.some((p) => p.id === pid));
      throw new ValidationError(
        `Products not found in this tenant: ${missing.join(', ')}`,
      );
    }
  }
}
