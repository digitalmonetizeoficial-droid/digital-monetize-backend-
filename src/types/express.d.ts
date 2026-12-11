import 'express';

declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: string; email: string; role: string; name: string; tenant_id: string };
    tenantId?: string;
    role?: string;
  }
}
