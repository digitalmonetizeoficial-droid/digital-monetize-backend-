import type { BlogCategory } from './categories.types.js';

// Schema novo: blog_categories só tem nome, slug e tenant_id.
export interface CreateBlogCategoryInput {
  nome: string;
  slug?: string;
}

export interface UpdateBlogCategoryInput {
  nome?: string;
  slug?: string;
}

export type BlogCategoryDto = Omit<BlogCategory, 'tenant_id'>;
