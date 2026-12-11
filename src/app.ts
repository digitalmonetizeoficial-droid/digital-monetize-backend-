import express from 'express';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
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

  // Render/Heroku: confia no primeiro hop do proxy para obter o IP real do cliente
  // (necessário para o express-rate-limit funcionar corretamente atrás de proxy).
  app.set('trust proxy', 1);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  // Compressão gzip/brotli — só respostas maiores que 1KB (payloads pequenos não valem o custo de CPU).
  app.use(compression({ threshold: 1024 }));
  app.use(corsMiddleware);

  // Rate limiting global: protege rotas públicas contra scraping (300 req / 15 min / IP).
  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(globalLimiter);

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

  // Captação de leads (público: POST /api/leads | privado: GET /api/leads)
  app.use('/api/leads', leadsRoutes);

  // Uploads (Storage)
  app.use('/api/blog/upload', blogUploadRoutes);
  app.use('/api/products/upload', productsUploadRoutes);
  app.use('/api/categories/upload', categoryUploadRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
