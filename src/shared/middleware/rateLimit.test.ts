import { describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import {
  authenticatedApiLimiter,
  leadsSubmitLimiter,
  publicReadCacheHeaders,
  publicReadLimiter,
} from './rateLimit.js';

function startTestServer() {
  const app = express();
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(publicReadLimiter);
  app.use(authenticatedApiLimiter);
  app.use(publicReadCacheHeaders);
  app.get('/', (_req, res) => res.json({ ok: true }));
  app.get('/api/blog/posts', (req, res) => res.json({ ip: req.ip }));
  app.post('/api/leads', leadsSubmitLimiter, (req, res) => res.status(201).json({ ip: req.ip }));
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('rateLimit + trust proxy + publicReadCacheHeaders', () => {
  it('isola baldes de rate limit por IP real atrás de múltiplos hops privados (Traefik/Docker)', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const r1 = await fetch(`${baseUrl}/api/blog/posts`, {
        headers: { 'X-Forwarded-For': '203.0.113.10, 10.0.0.5, 172.18.0.2' },
      });
      const b1 = (await r1.json()) as { ip: string };
      expect(r1.status).toBe(200);
      expect(b1.ip).toBe('203.0.113.10');
      expect(r1.headers.get('ratelimit-limit')).toBe('1200');
      expect(r1.headers.get('cache-control')).toBe('public, max-age=60, stale-while-revalidate=300');

      const r2 = await fetch(`${baseUrl}/api/blog/posts`, {
        headers: { 'X-Forwarded-For': '198.51.100.20, 10.0.0.5, 172.18.0.2' },
      });
      const b2 = (await r2.json()) as { ip: string };
      expect(b2.ip).toBe('198.51.100.20');
      expect(r2.headers.get('ratelimit-remaining')).toBe('1199');
    } finally {
      server.close();
    }
  });

  it('usa limite autenticado e desabilita cache público quando há Authorization Bearer', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const r = await fetch(`${baseUrl}/api/blog/posts`, {
        headers: {
          Authorization: 'Bearer fake-token',
          'X-Forwarded-For': '203.0.113.55, 10.0.0.5',
        },
      });
      expect(r.status).toBe(200);
      expect(r.headers.get('ratelimit-limit')).toBe('600');
      expect(r.headers.get('cache-control')).toBe('private, no-store');
    } finally {
      server.close();
    }
  });

  it('isenta GET / (healthcheck) e aplica anti-spam estrito (20/15min) em POST /api/leads', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const health = await fetch(`${baseUrl}/`);
      expect(health.status).toBe(200);
      expect(health.headers.get('ratelimit-limit')).toBeNull();

      const lead = await fetch(`${baseUrl}/api/leads`, {
        method: 'POST',
        headers: { 'X-Forwarded-For': '203.0.113.99, 10.0.0.5' },
      });
      expect(lead.status).toBe(201);
      expect(lead.headers.get('ratelimit-limit')).toBe('20');
    } finally {
      server.close();
    }
  });
});
