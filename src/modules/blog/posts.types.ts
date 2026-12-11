export type PostStatus = 'draft' | 'published' | 'archived';

export interface BlogPost {
  id: string;
  tenant_id: string;
  category_id: string | null;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  status: PostStatus;
  featured: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;

  // ---- Compatibilidade com o front antigo ----
  tags: string[];
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  created_by: string | null;
  updated_by: string | null;
}

export type BlogPostListItem = BlogPost;
