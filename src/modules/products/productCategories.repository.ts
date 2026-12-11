import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProductCategory } from './productCategories.types.js';
import type {
  CreateProductCategoryInput,
  UpdateProductCategoryInput,
} from './productCategories.dtos.js';

const CATEGORY_SELECT =
  'id, tenant_id, nome, slug, descricao, banner_image_url, created_at, updated_at';

interface ProductCategoryRow {
  id: string;
  tenant_id: string;
  nome: string;
  slug: string;
  descricao: string | null;
  banner_image_url: string | null;
  created_at: string;
  updated_at: string;
}

function mapCategory(row: ProductCategoryRow): ProductCategory {
  return {
    ...row,
    parent_id: null,
    status: 'active',
  };
}

// Só persistência. Toda query filtra por tenant_id.
export class ProductCategoriesRepository {
  constructor(private readonly db: SupabaseClient) { }

  async findById(id: string, tenantId: string): Promise<ProductCategory | null> {
    const { data, error } = await this.db
      .from('product_categories')
      .select(CATEGORY_SELECT)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCategory(data as ProductCategoryRow) : null;
  }

  async findBySlug(slug: string, tenantId: string): Promise<ProductCategory | null> {
    const { data, error } = await this.db
      .from('product_categories')
      .select(CATEGORY_SELECT)
      .eq('slug', slug)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCategory(data as ProductCategoryRow) : null;
  }

  async listActive(tenantId: string): Promise<ProductCategory[]> {
    const { data, error } = await this.db
      .from('product_categories')
      .select(CATEGORY_SELECT)
      .eq('tenant_id', tenantId)
      .order('nome');
    if (error) throw error;
    return ((data as ProductCategoryRow[] | null) ?? []).map(mapCategory);
  }

  async insert(
    values: CreateProductCategoryInput & { slug: string; tenant_id: string },
  ): Promise<ProductCategory> {
    const { data, error } = await this.db
      .from('product_categories')
      .insert({
        tenant_id: values.tenant_id,
        nome: values.nome,
        slug: values.slug,
        descricao: values.descricao ?? null,
        banner_image_url: values.banner_image_url ?? null,
      })
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    return mapCategory(data as ProductCategoryRow);
  }

  async update(
    id: string,
    tenantId: string,
    values: UpdateProductCategoryInput,
  ): Promise<ProductCategory> {
    const payload: Record<string, unknown> = {};
    if (values.nome !== undefined) payload.nome = values.nome;
    if (values.slug !== undefined) payload.slug = values.slug;
    if (values.descricao !== undefined) payload.descricao = values.descricao;
    if (values.banner_image_url !== undefined) {
      payload.banner_image_url = values.banner_image_url;
    }

    const { data, error } = await this.db
      .from('product_categories')
      .update(payload)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    return mapCategory(data as ProductCategoryRow);
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const { error } = await this.db
      .from('product_categories')
      .delete()
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }

  async countProductsByCategory(categoryId: string, tenantId: string): Promise<number> {
    const { count } = await this.db
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', categoryId)
      .eq('tenant_id', tenantId);
    return count ?? 0;
  }

  async countActiveProducts(categoryId: string, tenantId: string): Promise<number> {
    const { count } = await this.db
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', categoryId)
      .eq('tenant_id', tenantId)
      .eq('status', 'active');
    return count ?? 0;
  }

  // Contagem de produtos ativos por categoria, em UMA query (evita N+1).
  async countActiveProductsGrouped(tenantId: string): Promise<Map<string, number>> {
    const { data, error } = await this.db
      .from('products')
      .select('category_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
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
