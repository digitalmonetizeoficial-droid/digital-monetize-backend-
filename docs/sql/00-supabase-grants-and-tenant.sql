-- Digital Monetize — preparação do Supabase para o backend
-- Projeto: retvnmrwrjbvxumrlwre
--
-- Execute este arquivo no SQL Editor do Supabase (role postgres).
-- Ele NÃO altera RLS nem tenant_id: apenas concede ao service_role os
-- privilégios de tabela/sequência que o PostgREST exige. O service_role
-- continua bypassando RLS; o isolamento por tenant é feito no repository.
--
-- Sintoma que este script resolve:
--   HTTP 403 / code 42501 "permission denied for table tenants"

begin;

grant usage on schema public to service_role;

grant select, insert, update, delete
  on all tables in schema public
  to service_role;

grant usage, select
  on all sequences in schema public
  to service_role;

-- Vale para objetos futuros criados pelo role que executa este script.
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

alter default privileges in schema public
  grant usage, select on sequences to service_role;

commit;

-- ---------------------------------------------------------------------------
-- Conferências (somente leitura)
-- ---------------------------------------------------------------------------

-- Deve listar: tenants, products, product_categories, blog_posts,
-- blog_categories e leads.
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_type = 'BASE TABLE'
order by table_name;

-- Use o slug retornado aqui no header X-Tenant-Slug e no .env do front
-- (VITE_DEFAULT_TENANT_SLUG).
select id, name, slug, status, created_at
from public.tenants
order by created_at;

-- ---------------------------------------------------------------------------
-- Seed opcional do tenant "default"
-- Só execute se a consulta acima não retornar nenhum tenant com slug "default".
-- ---------------------------------------------------------------------------
insert into public.tenants (name, slug, status)
select 'Digital Monetize', 'default', 'active'
where not exists (
  select 1 from public.tenants where slug = 'default'
);

select id, name, slug, status
from public.tenants
order by created_at;
