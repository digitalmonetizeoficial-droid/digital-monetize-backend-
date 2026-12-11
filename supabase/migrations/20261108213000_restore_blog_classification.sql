-- Instalar no Supabase antes de alterar o backend.
-- Somente leitura. Não altera posts, índices ou políticas RLS.
BEGIN;

CREATE OR REPLACE FUNCTION public.md_listar_posts_classificados_v1(
    p_tenant_id uuid,
    p_category_id uuid DEFAULT NULL,
    p_location_id uuid DEFAULT NULL,
    p_location_slug text DEFAULT NULL,
    p_tag text DEFAULT NULL,
    p_featured boolean DEFAULT NULL,
    p_status text DEFAULT NULL,
    p_published_only boolean DEFAULT true,
    p_limit integer DEFAULT 9,
    p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant_id obrigatório.' USING ERRCODE = '22023';
    END IF;
    IF p_limit IS NULL OR p_limit < 1
       OR p_offset IS NULL OR p_offset < 0 THEN
        RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE = '22023';
    END IF;
    IF p_status IS NOT NULL AND p_status NOT IN ('draft','published','archived') THEN
        RAISE EXCEPTION 'Status inválido.' USING ERRCODE = '22023';
    END IF;

    WITH RECURSIVE
    locais_por_id(id) AS (
        SELECT l.id FROM public.locations l
        WHERE l.tenant_id = p_tenant_id AND l.id = p_location_id
        UNION
        SELECT filho.id
        FROM public.locations filho
        JOIN locais_por_id pai ON pai.id = filho.parent_id
        WHERE filho.tenant_id = p_tenant_id
    ),
    locais_por_slug(id) AS (
        SELECT l.id FROM public.locations l
        WHERE l.tenant_id = p_tenant_id AND l.slug = p_location_slug
        UNION
        SELECT filho.id
        FROM public.locations filho
        JOIN locais_por_slug pai ON pai.id = filho.parent_id
        WHERE filho.tenant_id = p_tenant_id
    ),
    filtrados AS MATERIALIZED (
        SELECT
            p.id, p.title, p.slug, p.excerpt, p.cover_image_url,
            p.status, p.featured, p.category_id, p.location_id,
            p.published_at, p.created_at, p.tags
        FROM public.blog_posts p
        WHERE p.tenant_id = p_tenant_id
          AND (NOT coalesce(p_published_only, true) OR p.status = 'published')
          AND (p_status IS NULL OR p.status = p_status)
          AND (p_featured IS NULL OR p.featured = p_featured)
          AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag]::text[])
          AND (
              p_category_id IS NULL
              OR p.category_id = p_category_id
              OR EXISTS (
                  SELECT 1 FROM public.blog_post_categories secundarias
                  WHERE secundarias.tenant_id = p_tenant_id
                    AND secundarias.post_id = p.id
                    AND secundarias.category_id = p_category_id
              )
          )
          AND (
              p_location_id IS NULL
              OR p.location_id IN (SELECT id FROM locais_por_id)
              OR EXISTS (
                  SELECT 1 FROM public.blog_post_locations adicionais
                  WHERE adicionais.tenant_id = p_tenant_id
                    AND adicionais.post_id = p.id
                    AND adicionais.location_id IN (SELECT id FROM locais_por_id)
              )
          )
          AND (
              p_location_slug IS NULL
              OR p.location_id IN (SELECT id FROM locais_por_slug)
              OR EXISTS (
                  SELECT 1 FROM public.blog_post_locations adicionais
                  WHERE adicionais.tenant_id = p_tenant_id
                    AND adicionais.post_id = p.id
                    AND adicionais.location_id IN (SELECT id FROM locais_por_slug)
              )
          )
    ),
    pagina AS (
        SELECT * FROM filtrados
        ORDER BY created_at DESC, id DESC
        LIMIT p_limit OFFSET p_offset
    ),
    itens AS (
        SELECT
            p.id, p.title, p.slug, p.excerpt, p.cover_image_url,
            p.status, p.featured, p.category_id, p.location_id,
            CASE WHEN l.id IS NULL THEN NULL ELSE
                jsonb_build_object('id',l.id,'nome',l.nome,'slug',l.slug)
            END AS location,
            p.published_at, p.created_at, p.tags
        FROM pagina p
        LEFT JOIN public.locations l
          ON l.tenant_id = p_tenant_id AND l.id = p.location_id
    )
    SELECT jsonb_build_object(
        'items', coalesce(
            (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at DESC,i.id DESC)
             FROM itens i), '[]'::jsonb
        ),
        'total', (SELECT count(*) FROM filtrados)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

-- Endpoint interno do backend. Não oferece leitura privilegiada ao público.
REVOKE ALL ON FUNCTION public.md_listar_posts_classificados_v1(
    uuid,uuid,uuid,text,text,boolean,text,boolean,integer,integer
) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.md_listar_posts_classificados_v1(
    uuid,uuid,uuid,text,text,boolean,text,boolean,integer,integer
) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
