import type { BlogPost, BlogPostListItem, PostStatus } from './posts.types.js';
import type { RelatedProductItem } from '../products/products.types.js';
import type { PaginatedData } from '../../shared/http/types.js';

export interface CreatePostInput {
  title: string;
  slug?: string;
  excerpt?: string | null;
  content: string;
  cover_image_url?: string | null;
  status?: PostStatus;
  featured?: boolean;
  category_id?: string | null;
  /** Produtos (serviços) associados ao post — sincronizados em `post_products`. */
  product_ids?: string[];
  /** SEO: título customizado (fallback do front: `title`). */
  meta_title?: string | null;
  /** SEO: meta description. */
  meta_description?: string | null;
  /** SEO: imagem para Open Graph. */
  og_image_url?: string | null;
}

export interface UpdatePostInput {
  title?: string;
  slug?: string;
  excerpt?: string | null;
  content?: string;
  cover_image_url?: string | null;
  status?: PostStatus;
  featured?: boolean;
  category_id?: string | null;
  /** Se enviado, substitui TODA a lista de produtos associados ao post. */
  product_ids?: string[];
  meta_title?: string | null;
  meta_description?: string | null;
  og_image_url?: string | null;
}

export type PostDto = Omit<BlogPost, 'tenant_id'>;
export type PostDetailDto = PostDto & { related_products: RelatedProductItem[] };
export type PaginatedPosts = PaginatedData<Omit<BlogPostListItem, 'tenant_id'>>;
