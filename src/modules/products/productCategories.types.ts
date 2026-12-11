export interface ProductCategory {
  id: string;
  tenant_id: string;
  nome: string;
  slug: string;
  created_at: string;
  updated_at: string;

  descricao?: string | null;
  banner_image_url?: string | null;

  // ---- Compatibilidade com o front antigo ----
  parent_id: string | null;
  status: 'active' | 'archived';
}

// Categoria com contagem de produtos ativos (listagem pública).
export interface ProductCategoryWithCount extends ProductCategory {
  product_count: number;
}
