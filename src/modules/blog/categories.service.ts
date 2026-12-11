import { ConflictError } from '../../shared/errors/ConflictError.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { ValidationError } from '../../shared/errors/ValidationError.js';
import { slugify } from '../../shared/utils/slug.js';
import type { BlogCategoriesRepository } from './categories.repository.js';
import type { CreateBlogCategoryInput, UpdateBlogCategoryInput } from './categories.dtos.js';
import type { BlogCategory, BlogCategoryWithCount } from './categories.types.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class BlogCategoriesService {
  constructor(private readonly repo: BlogCategoriesRepository) { }

  /** `includeArchived` é aceito por compatibilidade; não há status no schema novo. */
  async list(tenantId: string, includeArchived: boolean): Promise<BlogCategory[]> {
    return includeArchived ? this.repo.listAll(tenantId) : this.repo.listActive(tenantId);
  }

  // Listagem com contagem de posts publicados por categoria.
  // Uma única query extra (contagem agrupada), sem N+1.
  async listWithPostCount(
    tenantId: string,
    includeArchived: boolean,
  ): Promise<BlogCategoryWithCount[]> {
    const [items, counts] = await Promise.all([
      includeArchived ? this.repo.listAll(tenantId) : this.repo.listActive(tenantId),
      this.repo.countActivePostsGrouped(tenantId),
    ]);
    return items.map((category) => ({
      ...category,
      post_count: counts.get(category.id) ?? 0,
    }));
  }

  async getBySlugOrId(slugOrId: string, tenantId: string): Promise<BlogCategory> {
    // Evita consultar uma coluna uuid com slug (PostgREST devolveria 400).
    const byId = UUID_RE.test(slugOrId) ? await this.repo.findById(slugOrId, tenantId) : null;
    const category = byId ?? (await this.repo.findBySlug(slugOrId, tenantId));
    if (!category) throw new NotFoundError('Category not found');
    return category;
  }

  async create(tenantId: string, input: CreateBlogCategoryInput): Promise<BlogCategory> {
    const slug = input.slug ?? slugify(input.nome);
    if (!slug) throw new ValidationError('Could not generate a valid slug');

    if (await this.repo.findBySlug(slug, tenantId)) {
      throw new ConflictError(`Slug "${slug}" already exists in this tenant`);
    }

    return this.repo.insert({
      nome: input.nome,
      slug,
      tenant_id: tenantId,
    });
  }

  async update(
    id: string,
    tenantId: string,
    input: UpdateBlogCategoryInput,
  ): Promise<BlogCategory> {
    const current = await this.repo.findById(id, tenantId);
    if (!current) throw new NotFoundError('Category not found');

    if (input.slug && input.slug !== current.slug) {
      if (await this.repo.findBySlug(input.slug, tenantId)) {
        throw new ConflictError(`Slug "${input.slug}" already exists in this tenant`);
      }
    }

    return this.repo.update(id, tenantId, input);
  }

  async delete(id: string, tenantId: string, force: boolean): Promise<void> {
    const category = await this.repo.findById(id, tenantId);
    if (!category) throw new NotFoundError('Category not found');

    const associatedPosts = await this.repo.countPostsByCategory(id, tenantId);
    if (associatedPosts > 0 && !force) {
      throw new ConflictError(
        `Categoria tem ${associatedPosts} post(s) associado(s). Use ?force=true para forçar.`,
      );
    }

    await this.repo.delete(id, tenantId);
  }
}
