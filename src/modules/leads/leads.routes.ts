import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { supabase } from '../../config/supabase.js';
import { fail, ok } from '../../shared/http/HttpResponse.js';
import { authMiddleware } from '../../shared/middleware/auth.middleware.js';
import { requireRole } from '../../shared/middleware/requireRole.middleware.js';
import { resolveTenantBySlug } from '../../shared/middleware/resolveTenant.middleware.js';
import { tenantMiddleware } from '../../shared/middleware/tenant.middleware.js';
import { parsePagination } from '../../shared/pagination/pagination.js';
import { validateBody, validateQuery } from '../../shared/middleware/validateBody.js';
import { uuidSchema } from '../../shared/validation/commonSchemas.js';
import { LeadsRepository } from './leads.repository.js';
import { LeadsService } from './leads.service.js';
import {
  createLeadSchema,
  listLeadsQuerySchema,
  updateLeadStatusSchema,
} from './leads.validation.js';

const repo = new LeadsRepository(supabase);
const service = new LeadsService(repo);

// Formulário público: limite específico além do global do app.
const createLeadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

export const leadsRoutes = Router();

// ---- Público ----
// O tenant vem do header X-Tenant-Slug (mesmo contrato das demais rotas públicas).
leadsRoutes.post(
  '/',
  createLeadLimiter,
  // Valida antes de tocar no banco: payload inválido não custa uma query.
  validateBody(createLeadSchema),
  resolveTenantBySlug(),
  async (req, res) => {
    const lead = await service.create(req.tenantId as string, req.body);
    ok(res, lead, 'Lead recebido', 201);
  },
);

// ---- Privado (JWT com app_metadata.tenant_id) ----
leadsRoutes.get(
  '/',
  authMiddleware,
  tenantMiddleware,
  requireRole(['admin', 'editor']),
  validateQuery(listLeadsQuerySchema),
  async (req, res) => {
    const q = req.query as { status?: string };
    const result = await service.list(req.tenantId as string, {
      pagination: parsePagination(req.query),
      status: q.status,
    });
    ok(res, result);
  },
);

leadsRoutes.get(
  '/:id',
  authMiddleware,
  tenantMiddleware,
  requireRole(['admin', 'editor']),
  async (req, res) => {
    const id = req.params.id as string;
    if (uuidSchema.validate(id).error) {
      fail(res, 400, 'Invalid lead id');
      return;
    }
    const lead = await service.getById(id, req.tenantId as string);
    ok(res, lead);
  },
);

leadsRoutes.patch(
  '/:id/status',
  authMiddleware,
  tenantMiddleware,
  requireRole(['admin', 'editor']),
  validateBody(updateLeadStatusSchema),
  async (req, res) => {
    const id = req.params.id as string;
    if (uuidSchema.validate(id).error) {
      fail(res, 400, 'Invalid lead id');
      return;
    }
    const lead = await service.updateStatus(id, req.tenantId as string, req.body.status);
    ok(res, lead, 'Status updated');
  },
);
