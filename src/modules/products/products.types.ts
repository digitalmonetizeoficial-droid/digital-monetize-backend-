export type ProductStatus = 'draft' | 'active' | 'archived';

// O banco novo usa `kind` como texto livre (default: "service").
// Mantemos string para não engessar a taxonomia criada no dashboard.
export type ProductKind = string;

export type ProductSort =
  | 'newest'
  | 'oldest'
  | 'name_asc'
  | 'name_desc'
  | 'price_asc'
  | 'price_desc';

export interface ProductImage {
  url: string;
  alt?: string;
  displayOrder: number;
}

export interface Product {
  id: string;
  tenant_id: string;
  category_id: string | null;
  nome: string;
  slug: string;
  descricao: string | null;
  kind: ProductKind;
  /** JSONB livre do schema novo. */
  attributes: Record<string, unknown>;
  images: ProductImage[];
  /** Coluna `price` do schema novo. */
  price: number | null;
  status: ProductStatus;
  featured: boolean;
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  created_at: string;
  updated_at: string;
}

export type ProductListItem = Product;

// Continua existindo para os arquivos legados de associação post↔produto
// compilarem, mesmo sem a tabela blog_post_products no banco novo.
type RelatedProductFields =
  | 'id'
  | 'nome'
  | 'slug'
  | 'images'
  | 'kind'
  | 'price'
  | 'status'
  | 'meta_title'
  | 'meta_description'
  | 'og_image_url';

export type RelatedProductItem = Pick<Product, RelatedProductFields> &
  Partial<Omit<Product, RelatedProductFields | 'tenant_id'>>;
