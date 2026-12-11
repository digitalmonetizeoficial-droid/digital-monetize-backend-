import type { ProductImage, ProductKind, ProductStatus } from './products.types.js';
import type { PaginatedData } from '../../shared/http/types.js';

export type ProductImageInput =
  | string
  | { url: string; alt?: string; displayOrder?: number };

export interface CreateProductInput {
  nome: string;
  slug?: string;
  descricao?: string | null;
  /** Campo canônico do schema novo. */
  price?: number | null;
  /** @deprecated Aceito apenas para compatibilidade com clientes antigos. */
  preco?: number | null;
  category_id?: string | null;
  kind?: ProductKind;
  attributes?: Record<string, unknown> | null;
  images?: ProductImageInput[];
  status?: ProductStatus;
  featured?: boolean;
  /** SEO: título customizado (fallback do front: `nome`). */
  meta_title?: string | null;
  /** SEO: meta description. */
  meta_description?: string | null;
  /** SEO: imagem para Open Graph. */
  og_image_url?: string | null;
}

export interface UpdateProductInput {
  nome?: string;
  slug?: string;
  descricao?: string | null;
  price?: number | null;
  /** @deprecated Aceito apenas para compatibilidade com clientes antigos. */
  preco?: number | null;
  category_id?: string | null;
  kind?: ProductKind;
  attributes?: Record<string, unknown> | null;
  images?: ProductImageInput[];
  status?: ProductStatus;
  featured?: boolean;
  meta_title?: string | null;
  meta_description?: string | null;
  og_image_url?: string | null;
}

// Contrato PÚBLICO de saída (Dashboard/API). Qualquer campo novo na entidade
// (ex.: `kind`, `tenant_id`) fica de fora até ser adicionado explicitamente aqui.
export interface ProductDto {
  id: string;
  nome: string;
  slug: string;
  descricao: string | null;
  price: number | null;
  status: ProductStatus;
  featured: boolean;
  category_id: string | null;
  attributes: Record<string, unknown>;
  images: ProductImage[];
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  created_at: string;
  updated_at: string;
}

export type PaginatedProducts = PaginatedData<ProductDto>;
