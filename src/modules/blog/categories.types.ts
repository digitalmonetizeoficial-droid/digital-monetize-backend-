export interface BlogCategory {
  id: string;
  tenant_id: string;
  nome: string;
  slug: string;
  created_at: string;
  updated_at: string;

  // ---- Compatibilidade com o front antigo ----
  // Não existem no schema novo; o repository devolve defaults.
  descricao: string | null;
  parent_id: string | null;
  display_order: number;
  status: 'active' | 'archived';
}

// Categoria com contagem de posts publicados (listagem pública).
export interface BlogCategoryWithCount extends BlogCategory {
  post_count: number;
}
