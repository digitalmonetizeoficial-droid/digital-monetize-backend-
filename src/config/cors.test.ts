import cors from 'cors';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { createCorsOptions } from './cors.js';
import { parseCorsAllowedOrigins } from './corsOrigins.js';

describe('parseCorsAllowedOrigins', () => {
  it('parses comma-separated origins and normalizes whitespace, slashes, and duplicates', () => {
    expect(
      parseCorsAllowedOrigins(
        ' https://digitalmonetize.com.br/ , https://dashboard.digitalmonetize.com.br, http://localhost:3000/, http://localhost:5173, https://digitalmonetize.com.br ',
      ),
    ).toEqual([
      'https://digitalmonetize.com.br',
      'https://dashboard.digitalmonetize.com.br',
      'http://localhost:3000',
      'http://localhost:5173',
    ]);
  });

  it('returns no allowed origins when the variable is missing or empty', () => {
    expect(parseCorsAllowedOrigins(undefined)).toEqual([]);
    expect(parseCorsAllowedOrigins(' ,  ')).toEqual([]);
  });

  it.each([
    'https://*.example.com',
    'https://example.com/path',
    'https://example.com?',
    'https://@example.com',
    'http://example.com',
    'ftp://example.com',
  ])('rejects invalid origin %s', (origin) => {
    expect(() => parseCorsAllowedOrigins(origin)).toThrow(/CORS_ALLOWED_ORIGINS/);
  });
});

describe('CORS middleware', () => {
  let server: ReturnType<express.Express['listen']> | undefined;

  it('does not allow cross-origin requests when the configured list is empty', async () => {
    const originPolicy = createCorsOptions(parseCorsAllowedOrigins(undefined)).origin;
    if (typeof originPolicy !== 'function') throw new Error('Expected a dynamic CORS origin policy');

    await new Promise<void>((resolve, reject) => {
      originPolicy('https://outside.example.com', (error, allowed) => {
        if (error) return reject(error);
        expect(allowed).toBe(false);
        return resolve();
      });
    });
  });

  afterEach(async () => {
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => (error ? reject(error) : resolve()));
    });
    server = undefined;
  });

  it('allows configured origins, handles preflight, and preserves authenticated headers', async () => {
    const allowedOrigins = parseCorsAllowedOrigins(
      'https://digitalmonetize.com.br,https://dashboard.digitalmonetize.com.br,http://localhost:3000,http://localhost:5173',
    );
    const app = express();
    app.use(cors(createCorsOptions(allowedOrigins)));
    app.get('/private', (request, response) => {
      if (request.get('Authorization') !== 'Bearer test-token') {
        return response.sendStatus(401);
      }
      return response.json({ tenant: request.get('x-tenant-slug') });
    });

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server?.once('listening', resolve);
      server?.once('error', reject);
    });

    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not start');
    const endpoint = `http://127.0.0.1:${address.port}`;

    const preflight = await fetch(`${endpoint}/private`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://dashboard.digitalmonetize.com.br',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization,x-tenant-slug',
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(
      'https://dashboard.digitalmonetize.com.br',
    );
    expect(preflight.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(preflight.headers.get('access-control-allow-headers')).toContain('x-tenant-slug');

    const primaryDomain = await fetch(`${endpoint}/private`, {
      headers: {
        Origin: 'https://digitalmonetize.com.br',
        Authorization: 'Bearer test-token',
      },
    });
    expect(primaryDomain.headers.get('access-control-allow-origin')).toBe(
      'https://digitalmonetize.com.br',
    );

    const localhostPort3000 = await fetch(`${endpoint}/private`, {
      headers: {
        Origin: 'http://localhost:3000',
        Authorization: 'Bearer test-token',
      },
    });
    expect(localhostPort3000.headers.get('access-control-allow-origin')).toBe(
      'http://localhost:3000',
    );

    const authenticated = await fetch(`${endpoint}/private`, {
      headers: {
        Origin: 'http://localhost:5173',
        Authorization: 'Bearer test-token',
        'x-tenant-slug': 'store-one',
      },
    });
    expect(authenticated.status).toBe(200);
    expect(authenticated.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    await expect(authenticated.json()).resolves.toEqual({ tenant: 'store-one' });

    const unlistedPort = await fetch(`${endpoint}/private`, {
      headers: {
        Origin: 'http://localhost:5174',
        Authorization: 'Bearer test-token',
      },
    });
    expect(unlistedPort.status).toBe(200);
    expect(unlistedPort.headers.get('access-control-allow-origin')).toBeNull();

    const unauthorizedDomain = await fetch(`${endpoint}/private`, {
      headers: {
        Origin: 'https://unknown.example.com',
        Authorization: 'Bearer test-token',
      },
    });
    expect(unauthorizedDomain.headers.get('access-control-allow-origin')).toBeNull();
  });
});
