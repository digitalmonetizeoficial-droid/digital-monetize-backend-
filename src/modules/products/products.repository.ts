import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Product,
  ProductImage,
  ProductListItem,
  ProductSort,
  ProductStatus,
} from './products.types.js';
import type {
  CreateProductInput,
  ProductImageInput,
  UpdateProductInput,
} from './products.dtos.js';
import type { Pagination } from '../../shared/pagination/pagination.js';

const PRODUCT_SELECT =
  'id, tenant_id, category_id, nome, slug, descricao, kind, attributes, images, price, status, featured, meta_title, meta_description, og_image_url, created_at, updated_at';

function imageUrlsForStorage(images: ProductImageInput[] | undefined): string[] {
  return (images ?? []).map((image) => (typeof image === 'string' ? image : image.url));
}

export interface ProductListFilters {
  pagination: Pagination;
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

interface ProductRow {
  id: string;
  tenant_id: string;
  category_id: string | null;
  nome: string;
  slug: string;
  descricao: string | null;
  kind: string | null;
  attributes: unknown;
  images: unknown;
  price: number | string | null;
  status: string | null;
  featured: boolean | null;
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  created_at: string;
  updated_at: string;
}

function normalizeImages(value: unknown): ProductImage[] {
  if (!Array.isArray(value)) return [];

  const images: ProductImage[] = [];
  value.forEach((item, index) => {
    if (typeof item === 'string') {
      const url = item.trim();
      if (url) images.push({ url, displayOrder: index });
      return;
    }
    if (!item || typeof item !== 'object') return;

    const obj = item as Record<string, unknown>;
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!url) return;

    const alt = typeof obj.alt === 'string' ? obj.alt : undefined;
    const displayOrder =
      typeof obj.displayOrder === 'number' && Number.isFinite(obj.displayOrder)
        ? obj.displayOrder
        : index;
    images.push({ url, ...(alt !== undefined ? { alt } : {}), displayOrder });
  });

  return images.sort((a, b) => a.displayOrder - b.displayOrder);
}

function normalizeAttributes(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function mapProduct(row: ProductRow): Product {
  const attributes = normalizeAttributes(row.attributes);
  const numericPrice =
    row.price === null || row.price === undefined || row.price === ''
      ? null
      : Number(row.price);
  const price = numericPrice !== null && Number.isFinite(numericPrice) ? numericPrice : null;

  return {
    ...row,
    kind: row.kind ?? 'service',
    status: (row.status ?? 'active') as ProductStatus,
    featured: row.featured ?? false,
    meta_title: row.meta_title ?? null,
    meta_description: row.meta_description ?? null,
    og_image_url: row.og_image_url ?? null,
    attributes,
    images: normalizeImages(row.images),
    price,
  };
}

// Só persistência. Toda query filtra por tenant_id.
export class ProductsRepository {
  constructor(private readonly db: SupabaseClient) { }

  /** Valida existência de vários produtos em UMA única query (evita N+1). */
  async findManyByIds(ids: string[], tenantId: string): Promise<Product[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.db
      .from('products')
      .select('id')
      .in('id', ids)
      .eq('tenant_id', tenantId);
    if (error) throw error;
    return (data as Product[] | null) ?? [];
  }

  async findById(id: string, tenantId: string): Promise<Product | null> {
    const { data, error } = await this.db
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapProduct(data as ProductRow) : null;
  }

  async findBySlug(slug: string, tenantId: string): Promise<Product | null> {
    const { data, error } = await this.db
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('slug', slug)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapProduct(data as ProductRow) : null;
  }

  async list(
    tenantId: string,
    filters: ProductListFilters,
  ): Promise<{ items: ProductListItem[]; total: number }> {
    const selectColumns: string = filters.categorySlug
      ? `${PRODUCT_SELECT}, product_categories!inner(slug)`
      : PRODUCT_SELECT;
    let query = this.db
      .from('products')
      .select(selectColumns, { count: 'exact' })
      .eq('tenant_id', tenantId);

    if (filters.status) query = query.eq('status', filters.status);
    else if (!filters.includeDrafts) query = query.eq('status', 'active');

    if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters.categorySlug) {
      query = query
        .eq('product_categories.slug', filters.categorySlug)
        .eq('product_categories.tenant_id', tenantId);
    }
    if (filters.kind) query = query.eq('kind', filters.kind);
    if (filters.featured !== undefined) query = query.eq('featured', filters.featured);
    if (filters.minPrice !== undefined) query = query.gte('price', filters.minPrice);
    if (filters.maxPrice !== undefined) query = query.lte('price', filters.maxPrice);

    switch (filters.sort) {
      case 'name_asc':
        query = query.order('nome', { ascending: true });
        break;
      case 'name_desc':
        query = query.order('nome', { ascending: false });
        break;
      case 'oldest':
        query = query.order('created_at', { ascending: true });
        break;
      case 'price_asc':
        query = query.order('price', { ascending: true, nullsFirst: false });
        break;
      case 'price_desc':
        query = query.order('price', { ascending: false, nullsFirst: false });
        break;
      case 'newest':
        query = query.order('created_at', { ascending: false });
        break;
      default:
        query = query.order('created_at', { ascending: false });
    }

    const { data, error, count } = await query.range(
      filters.pagination.offset,
      filters.pagination.offset + filters.pagination.limit - 1,
    );
    if (error) throw error;

    return {
      items: ((data as unknown as ProductRow[] | null) ?? []).map(mapProduct),
      total: count ?? 0,
    };
  }

  async insert(values: CreateProductInput & { slug: string; tenant_id: string }): Promise<Product> {
    const images = imageUrlsForStorage(values.images);
    console.log('Salvando produto com imagens:', images);
    const { data, error } = await this.db
      .from('products')
      .insert({
        tenant_id: values.tenant_id,
        nome: values.nome,
        slug: values.slug,
        descricao: values.descricao ?? null,
        price: values.price === undefined ? 0 : values.price,
        category_id: values.category_id ?? null,
        kind: values.kind?.trim() || 'service',
        attributes: values.attributes ?? {},
        images,
        status: values.status ?? 'active',
        featured: values.featured ?? false,
        meta_title: values.meta_title ?? null,
        meta_description: values.meta_description ?? null,
        og_image_url: values.og_image_url ?? null,
      })
      .select(PRODUCT_SELECT)
      .single();
    if (error) throw error;
    return mapProduct(data as ProductRow);
  }

  async update(id: string, tenantId: string, values: UpdateProductInput): Promise<Product> {
    const payload: Record<string, unknown> = {};

    if (values.nome !== undefined) payload.nome = values.nome;
    if (values.slug !== undefined) payload.slug = values.slug;
    if (values.descricao !== undefined) payload.descricao = values.descricao;
    if (values.price !== undefined) payload.price = values.price;
    if (values.category_id !== undefined) payload.category_id = values.category_id;
    if (values.kind !== undefined) payload.kind = values.kind.trim() || 'service';
    if (values.attributes !== undefined) payload.attributes = values.attributes ?? {};
    if (values.images !== undefined) payload.images = imageUrlsForStorage(values.images);
    if (values.status !== undefined) payload.status = values.status;
    if (values.featured !== undefined) payload.featured = values.featured;
    if (values.meta_title !== undefined) payload.meta_title = values.meta_title;
    if (values.meta_description !== undefined) {
      payload.meta_description = values.meta_description;
    }
    if (values.og_image_url !== undefined) payload.og_image_url = values.og_image_url;

    console.log('Salvando produto com imagens:', payload.images);
    const { data, error } = await this.db
      .from('products')
      .update(payload)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select(PRODUCT_SELECT)
      .single();
    if (error) throw error;
    return mapProduct(data as ProductRow);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const { error } = await this.db
      .from('products')
      .delete()
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }
}
