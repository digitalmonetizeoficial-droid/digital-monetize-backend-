import express from 'express';
import compression from 'compression';
import {
  authenticatedApiLimiter,
  leadsSubmitLimiter,
  publicReadCacheHeaders,
  publicReadLimiter,
} from './shared/middleware/rateLimit.js';
import { corsMiddleware } from './config/cors.js'; // ← CORS centralizado, aplicado antes das rotas
import { errorHandler } from './shared/middleware/errorHandler.js';
import { notFoundHandler } from './shared/middleware/notFoundHandler.js';
import { blogCategoriesRoutes } from './modules/blog/categories.routes.js';
import { blogPostsRoutes } from './modules/blog/posts.routes.js';
import { productCategoriesRoutes } from './modules/products/productCategories.routes.js';
import { productsRoutes } from './modules/products/products.routes.js';
import { categoryUploadRoutes } from './modules/products/categoryUpload.routes.js';
import { blogUploadRoutes } from './modules/blog/upload.routes.js';
import { productsUploadRoutes } from './modules/products/upload.routes.js';
import { leadsRoutes } from './modules/leads/leads.routes.js';
import { usersRoutes } from './modules/users/users.routes.js';


export function createApp(): express.Express {
  const app = express();

  // Easypanel/Traefik/Docker Swarm: confia em todos os hops de rede privada/loopback
  // para extrair o IP público real do cliente sem que visitantes dividam o mesmo balde de rate limit.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  // Compressão gzip/brotli — só respostas maiores que 1KB (payloads pequenos não valem o custo de CPU).
  app.use(compression({ threshold: 1024 }));
  app.use(corsMiddleware);

  // Rate limiting segmentado por perfil de rota (leitura pública, painel autenticado e anti-spam em leads).
  app.use(publicReadLimiter);
  app.use(authenticatedApiLimiter);
  app.use(publicReadCacheHeaders);

  app.get('/', (_req, res) => {
    res.status(200).json({ success: true, data: { status: 'running' }, message: 'OK' });
  });

  // Catálogo e conteúdo
  app.use('/api/blog/categories', blogCategoriesRoutes);
  app.use('/api/blog/posts', blogPostsRoutes);
  app.use('/api/products/categories', productCategoriesRoutes);
  app.use('/api/product-categories', productCategoriesRoutes);
  app.use('/api/product_categories', productCategoriesRoutes); // rota usada pelo Dashboard
  app.use('/api/products', productsRoutes);

  // Perfil do usuário logado (GET /api/users/me)
  app.use('/api/users', usersRoutes);

  // Captação de leads (público: POST /api/leads com anti-spam estrito | privado: GET /api/leads)
  app.use('/api/leads', leadsSubmitLimiter, leadsRoutes);

  // Uploads (Storage)
  app.use('/api/blog/upload', blogUploadRoutes);
  app.use('/api/products/upload', productsUploadRoutes);
  app.use('/api/categories/upload', categoryUploadRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
