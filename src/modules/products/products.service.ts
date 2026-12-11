import { ConflictError } from '../../shared/errors/ConflictError.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { ValidationError } from '../../shared/errors/ValidationError.js';
import { buildMeta } from '../../shared/pagination/pagination.js';
import type { parsePagination } from '../../shared/pagination/pagination.js';
import { slugify } from '../../shared/utils/slug.js';
import { normalizeSeoText } from '../../shared/utils/normalizeSeoText.js';
import type { ProductsRepository } from './products.repository.js';
import type { ProductCategoriesRepository } from './productCategories.repository.js';
import type {
  CreateProductInput,
  PaginatedProducts,
  ProductDto,
  UpdateProductInput,
} from './products.dtos.js';
import type { Product, ProductSort, ProductStatus } from './products.types.js';

interface ListOptions {
  pagination: ReturnType<typeof parsePagination>;
  categoryId?: string;
  categorySlug?: string;
  status?: ProductStatus;
  includeDrafts: boolean;
  kind?: string;
  featured?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort?: ProductSort;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Sentinela interna para "slug de categoria não existe no tenant".
const CATEGORY_NOT_FOUND = Symbol('CATEGORY_NOT_FOUND');

// Mapper explícito (whitelist): a resposta sai exatamente com o novo contrato,
// sem vazar tenant_id, kind ou qualquer campo legado.
function toDto(product: Product): ProductDto {
  return {
    id: product.id,
    nome: product.nome,
    slug: product.slug,
    descricao: product.descricao,
    price: product.price,
    status: product.status,
    featured: product.featured,
    category_id: product.category_id,
    attributes: product.attributes,
    images: product.images,
    meta_title: product.meta_title,
    meta_description: product.meta_description,
    og_image_url: product.og_image_url,
    created_at: product.created_at,
    updated_at: product.updated_at,
  };
}

// Aceita imagens vindas do Dashboard como string simples ('https://...')
// ou objeto ({ url, alt, displayOrder }). Normaliza tudo para ProductImage.
function normalizeImages(
  value: CreateProductInput['images'],
): { url: string; alt?: string; displayOrder: number }[] {
  return (value ?? []).map((image, index) => {
    if (typeof image === 'string') return { url: image, displayOrder: index };
    return {
      url: image.url,
      ...(image.alt !== undefined && image.alt !== null ? { alt: image.alt } : {}),
      displayOrder: image.displayOrder ?? index,
    };
  });
}

function normalizeAttributes(
  value: Record<string, unknown> | null | undefined,
): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  return {};
}

export class ProductsService {
  constructor(
    private readonly repo: ProductsRepository,
    private readonly categoriesRepo: ProductCategoriesRepository,
  ) { }

  async listPublic(tenantId: string, options: ListOptions): Promise<PaginatedProducts> {
    return this.list(tenantId, options);
  }

  async listAdmin(tenantId: string, options: ListOptions): Promise<PaginatedProducts> {
    return this.list(tenantId, options);
  }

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

  private async list(tenantId: string, options: ListOptions): Promise<PaginatedProducts> {
    const categoryId = await this.resolveCategoryId(options.categoryId, tenantId);
    if (categoryId === CATEGORY_NOT_FOUND) {
      // Slug inexistente: lista vazia (não 404, para não quebrar o front).
      return {
        items: [],
        meta: buildMeta(0, options.pagination.page, options.pagination.limit),
      };
    }

    const { items, total } = await this.repo.list(tenantId, {
      pagination: options.pagination,
      categoryId: categoryId ?? undefined,
      categorySlug: options.categorySlug,
      status: options.status,
      includeDrafts: options.includeDrafts,
      kind: options.kind,
      featured: options.featured,
      minPrice: options.minPrice,
      maxPrice: options.maxPrice,
      sort: options.sort,
    });

    return {
      items: items.map(toDto),
      meta: buildMeta(total, options.pagination.page, options.pagination.limit),
    };
  }

  async getById(id: string, tenantId: string, publicOnly: boolean): Promise<ProductDto> {
    const product = await this.repo.findById(id, tenantId);
    if (!product) throw new NotFoundError('Product not found');
    if (publicOnly && product.status !== 'active') throw new NotFoundError('Product not found');
    return toDto(product);
  }

  async getBySlug(slug: string, tenantId: string, publicOnly: boolean): Promise<ProductDto> {
    const product = await this.repo.findBySlug(slug, tenantId);
    if (!product) throw new NotFoundError('Product not found');
    if (publicOnly && product.status !== 'active') throw new NotFoundError('Product not found');
    return toDto(product);
  }

  async create(tenantId: string, input: CreateProductInput): Promise<ProductDto> {
    const slug = input.slug ?? slugify(input.nome);
    if (!slug) throw new ValidationError('Could not generate a valid slug');

    if (await this.repo.findBySlug(slug, tenantId)) {
      throw new ConflictError(`Slug "${slug}" already exists in this tenant`);
    }
    if (input.category_id) {
      await this.assertCategoryInTenant(input.category_id, tenantId);
    }

    // `price` é o campo canônico; `preco` existe só para clientes antigos.
    const price =
      input.price !== undefined
        ? input.price
        : input.preco !== undefined
          ? input.preco
          : 0;

    const product = await this.repo.insert({
      nome: input.nome,
      slug,
      tenant_id: tenantId,
      descricao: input.descricao ?? null,
      price,
      category_id: input.category_id ?? null,
      kind: input.kind?.trim() || 'service',
      attributes: normalizeAttributes(input.attributes) ?? {},
      images: normalizeImages(input.images),
      status: input.status ?? 'active',
      featured: input.featured ?? false,
      meta_title: normalizeSeoText(input.meta_title) ?? null,
      meta_description: normalizeSeoText(input.meta_description) ?? null,
      og_image_url: normalizeSeoText(input.og_image_url) ?? null,
    });

    return toDto(product);
  }

  async update(id: string, tenantId: string, input: UpdateProductInput): Promise<ProductDto> {
    const current = await this.repo.findById(id, tenantId);
    if (!current) throw new NotFoundError('Product not found');

    if (input.slug && input.slug !== current.slug) {
      if (await this.repo.findBySlug(input.slug, tenantId)) {
        throw new ConflictError(`Slug "${input.slug}" already exists in this tenant`);
      }
    }
    if (input.category_id) {
      await this.assertCategoryInTenant(input.category_id, tenantId);
    }

    const normalized: UpdateProductInput = { ...input };
    delete normalized.preco;

    const price = input.price !== undefined ? input.price : input.preco;
    if (price !== undefined) normalized.price = price;
    if (input.attributes !== undefined) {
      normalized.attributes = normalizeAttributes(input.attributes);
    }
    if (input.images !== undefined) {
      normalized.images = normalizeImages(input.images);
    }

    // SEO: '' / espaços => null; ausente => preserva.
    const seoFields = ['meta_title', 'meta_description', 'og_image_url'] as const;
    for (const field of seoFields) {
      const value = normalizeSeoText(input[field]);
      if (value !== undefined) normalized[field] = value;
      else delete normalized[field];
    }

    const updated = await this.repo.update(id, tenantId, normalized);
    return toDto(updated);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const product = await this.repo.findById(id, tenantId);
    if (!product) throw new NotFoundError('Product not found');
    await this.repo.delete(id, tenantId);
  }

  private async assertCategoryInTenant(categoryId: string, tenantId: string): Promise<void> {
    const category = await this.categoriesRepo.findById(categoryId, tenantId);
    if (!category) throw new ValidationError('category_id does not exist in this tenant');
  }
}
