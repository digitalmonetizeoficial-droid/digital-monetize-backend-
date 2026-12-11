import type { RequestHandler } from 'express';
import { supabase } from '../../config/supabase.js';
import { UnauthorizedError } from '../errors/UnauthorizedError.js';
import { serializeError } from '../errors/serializeError.js';
import { logger } from '../logger.js';

const TENANT_CACHE_TTL_MS = 60 * 60 * 1000;
const tenantCache = new Map<string, { tenantId: string; expiresAt: number }>();

// Rotas públicas não têm JWT com tenant. O tenant é resolvido pelo
// header X-Tenant-Slug (ou pelo authMiddleware, que o sobrescreve).
export function resolveTenantBySlugIfAnonymous(headerName = 'x-tenant-slug'): RequestHandler {
  return (req, res, next) => {
    if (req.user && req.tenantId) {
      next();
      return;
    }
    resolveTenantBySlug(headerName)(req, res, next);
  };
}

export function resolveTenantBySlug(headerName = 'x-tenant-slug'): RequestHandler {
  return (req, _res, next) => {
    const slug = req.header(headerName);
    if (!slug) {
      next(new UnauthorizedError('Missing tenant identification'));
      return;
    }

    const cachedTenant = tenantCache.get(slug);
    if (cachedTenant && cachedTenant.expiresAt > Date.now()) {
      req.tenantId = cachedTenant.tenantId;
      next();
      return;
    }
    if (cachedTenant) tenantCache.delete(slug);

    void (async () => {
      const { data, error } = await supabase
        .from('tenants')
        .select('id, status')
        .eq('slug', slug)
        .single();

      // Falha de infraestrutura (ex.: GRANT ausente no service_role) NÃO é
      // "tenant inválido": devolve 500 com o erro real para facilitar o diagnóstico.
      if (error) {
        logger.error('Failed to resolve tenant by slug', {
          slug,
          error: serializeError(error),
        });
        next(error);
        return;
      }
      if (!data || data.status !== 'active') {
        next(new UnauthorizedError('Unknown or inactive tenant'));
        return;
      }
      const tenantId = data.id as string;
      tenantCache.set(slug, { tenantId, expiresAt: Date.now() + TENANT_CACHE_TTL_MS });
      req.tenantId = tenantId;
      next();
    })();
  };
}
