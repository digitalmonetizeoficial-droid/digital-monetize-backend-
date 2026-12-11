import type { ProductCategory } from './productCategories.types.js';

// Schema novo: product_categories só tem nome, slug e tenant_id.
export interface CreateProductCategoryInput {
  nome: string;
  slug?: string;
  descricao?: string;
  banner_image_url?: string;
}

export interface UpdateProductCategoryInput {
  nome?: string;
  slug?: string;
  descricao?: string;
  banner_image_url?: string;
}

export type ProductCategoryDto = Omit<ProductCategory, 'tenant_id'>;
