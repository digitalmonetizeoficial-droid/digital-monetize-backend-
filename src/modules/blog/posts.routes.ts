import { Router } from 'express';
import { supabase } from '../../config/supabase.js';
import { ok } from '../../shared/http/HttpResponse.js';
import { authMiddleware } from '../../shared/middleware/auth.middleware.js';
import { optionalAuth } from '../../shared/middleware/optionalAuth.middleware.js';
import { requireRole } from '../../shared/middleware/requireRole.middleware.js';
import { resolveTenantBySlugIfAnonymous } from '../../shared/middleware/resolveTenant.middleware.js';
import { tenantMiddleware } from '../../shared/middleware/tenant.middleware.js';
import { parsePagination } from '../../shared/pagination/pagination.js';
import { validateBody, validateQuery } from '../../shared/middleware/validateBody.js';
import { uuidSchema } from '../../shared/validation/commonSchemas.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { BlogPostsRepository } from './posts.repository.js';
import { BlogPostsService } from './posts.service.js';
import { BlogCategoriesRepository } from './categories.repository.js';
import { ProductsRepository } from '../products/products.repository.js';
import { SupabaseStorageRepository } from '../../shared/storage/SupabaseStorageRepository.js';
import { StorageService } from '../../shared/storage/StorageService.js';
import { createPostSchema, listPostsQuerySchema, updatePostSchema } from './posts.validation.js';

const postsRepo = new BlogPostsRepository(supabase);
const categoriesRepo = new BlogCategoriesRepository(supabase);
// Usado para validar os `product_ids` enviados no create/update (mesmo tenant).
const productsRepo = new ProductsRepository(supabase);
// Storage: usado pela limpeza automática da capa antiga (update/delete).
const storageRepo = new SupabaseStorageRepository(supabase);
const storage = new StorageService(storageRepo);
const postsService = new BlogPostsService(
  postsRepo,
  categoriesRepo,
  storage,
  storageRepo,
  productsRepo,
);

export const blogPostsRoutes = Router();

// ---- Públicas (só published) ----
blogPostsRoutes.get(
  '/',
  optionalAuth,
  resolveTenantBySlugIfAnonymous(),
  validateQuery(listPostsQuerySchema),
  async (req, res) => {
    const q = req.query as {
      category?: string;
      featured?: boolean;
      status?: 'draft' | 'published' | 'archived';
    };
    const canViewUnpublished =
      req.user !== undefined && (req.role === 'admin' || req.role === 'editor');
    const result = await postsService.list(req.tenantId as string, {
      pagination: parsePagination(req.query),
      categoryId: q.category,
      featured: q.featured,
      status: canViewUnpublished ? q.status : undefined,
      publishedOnly: !canViewUnpublished,
    });
    ok(res, result);
  },
);

blogPostsRoutes.get(
  '/:idOrSlug',
  optionalAuth,
  resolveTenantBySlugIfAnonymous(),
  async (req, res) => {
    const key = req.params.idOrSlug as string;
    const publicOnly = req.user === undefined;
    const isUuid = uuidSchema.validate(key).error === undefined;
    const post = isUuid
      ? await postsService.getById(key, req.tenantId as string, publicOnly)
      : await postsService.getBySlug(key, req.tenantId as string, publicOnly);
    ok(res, post);
  },
);

// Produtos (serviços) associados ao post — usada pelos cards do site/dashboard.
// `:id` = UUID do post (slug não é aceito). Público: só produtos ativos.
blogPostsRoutes.get(
  '/:id/products',
  optionalAuth,
  resolveTenantBySlugIfAnonymous(),
  async (req, res) => {
    const id = req.params.id as string;
    // Evita erro de cast UUID no Postgres (ex.: front enviou o slug).
    if (uuidSchema.validate(id).error !== undefined) {
      throw new NotFoundError('Post not found');
    }
    const products = await postsService.listProducts(
      id,
      req.tenantId as string,
      req.user === undefined,
    );
    ok(res, products);
  },
);

// ---- Admin ----
blogPostsRoutes.post(
  '/',
  authMiddleware,
  tenantMiddleware,
  requireRole(['admin', 'editor']),
  validateBody(createPostSchema),
  async (req, res) => {
    const post = await postsService.create(req.tenantId as string, req.body);
    ok(res, post, 'Created', 201);
  },
);

blogPostsRoutes.put(
  '/:id',
  authMiddleware,
  tenantMiddleware,
  requireRole(['admin', 'editor']),
  validateBody(updatePostSchema),
  async (req, res) => {
    const post = await postsService.update(
      req.params.id as string,
      req.tenantId as string,
      req.body,
    );
    ok(res, post, 'Updated');
  },
);

blogPostsRoutes.delete(
  '/:id',
  authMiddleware,
  tenantMiddleware,
  requireRole(['admin', 'editor']),
  async (req, res) => {
    await postsService.delete(req.params.id as string, req.tenantId as string);
    ok(res, { id: req.params.id }, 'Deleted');
  },
);
