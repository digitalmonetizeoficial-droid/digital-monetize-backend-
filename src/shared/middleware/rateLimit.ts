import type { Request, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function hasBearerAuth(req: Request): boolean {
  const auth = req.headers.authorization;
  return typeof auth === 'string' && auth.startsWith('Bearer ');
}

function isPreflightOrHealth(req: Request): boolean {
  return req.method === 'OPTIONS' || (req.method === 'GET' && req.path === '/');
}

function isReadMethod(req: Request): boolean {
  return req.method === 'GET' || req.method === 'HEAD';
}

const PUBLIC_CATALOG_PREFIXES = [
  '/api/blog/posts',
  '/api/blog/categories',
  '/api/products',
  '/api/product-categories',
  '/api/product_categories',
];

function isPublicCatalogRead(req: Request): boolean {
  return (
    isReadMethod(req) &&
    !hasBearerAuth(req) &&
    PUBLIC_CATALOG_PREFIXES.some((prefix) => req.path.startsWith(prefix))
  );
}

/**
 * Leitura pública de catálogo/blog (1200 req / 15 min / IP real).
 * Comporta navegação simultânea, NAT compartilhado e prerender sem derrubar o site.
 */
export const publicReadLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 1200,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isPreflightOrHealth(req) || !isPublicCatalogRead(req),
});

/**
 * Operação autenticada do Painel de Gestão e leituras gerais (600 req / 15 min / IP real).
 */
export const authenticatedApiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    isPreflightOrHealth(req) ||
    isPublicCatalogRead(req) ||
    (req.method === 'POST' && req.path === '/api/leads'),
});

/**
 * Proteção anti-spam estrita na captação pública de leads (20 envios / 15 min / IP real).
 */
export const leadsSubmitLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method !== 'POST',
});

/**
 * Cache HTTP curto apenas para leituras públicas sem Authorization,
 * reduzindo hits repetidos sem afetar rascunhos ou visão autenticada do Painel.
 */
export const publicReadCacheHeaders: RequestHandler = (req, res, next) => {
  if (isReadMethod(req) && PUBLIC_CATALOG_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
    res.vary('Origin');
    res.vary('Authorization');
    if (hasBearerAuth(req)) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }
  }
  next();
};
