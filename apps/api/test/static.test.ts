import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb } from '@hanji/db';
import { type FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { buildTestConfig } from './app.js';

let dist: string;
const apps: FastifyInstance[] = [];

// No database: nothing here reaches a query (postgres connects lazily).
async function build(env: Record<string, string> = {}) {
  const app = await buildApp({
    ...createDb('postgres://u:p@127.0.0.1:1/none'),
    config: buildTestConfig(env),
    now: () => new Date(),
  });
  apps.push(app);
  return app;
}

beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), 'hanji-dist-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Hanji</title>');
  writeFileSync(join(dist, 'sw.js'), '// sw');
  writeFileSync(join(dist, 'manifest.webmanifest'), '{}');
  writeFileSync(join(dist, 'assets', 'index-abc123.js'), '// app');
});

afterAll(async () => {
  await Promise.all(apps.map((app) => app.close()));
  rmSync(dist, { recursive: true, force: true });
});

describe('serving the web app', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await build({ WEB_DIST: dist });
  });
  const get = (url: string, accept = 'text/html') =>
    app.inject({ method: 'GET', url, headers: { accept } });

  it.each(['/', '/index.html', '/app/session', '/login?next=1'])(
    'returns the app for %s, never cached without revalidation',
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('Hanji');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  );

  it.each(['/sw.js', '/manifest.webmanifest'])('sends %s with no-cache', async (url) => {
    expect((await get(url, '*/*')).headers['cache-control']).toBe('no-cache');
  });

  it('caches hashed assets for a year', async () => {
    const res = await get('/assets/index-abc123.js', '*/*');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it.each(['/api', '/api/v1/nope'])('keeps the problem+json 404 for %s', async (url) => {
    const res = await get(url);
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('returns a plain 404, not HTML, for a missing file', async () => {
    const res = await get('/assets/missing.js');
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('text/plain');
  });

  it('keeps a CSP that allows only same-origin scripts and workers', async () => {
    const csp = String((await get('/')).headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("font-src 'self'");
  });

  it('serves nothing when WEB_DIST is unset', async () => {
    const res = await (await build()).inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(404);
  });

  it('fails at startup when WEB_DIST has no build', async () => {
    await expect(build({ WEB_DIST: join(dist, 'assets') })).rejects.toThrow(/index\.html/);
  });
});

describe('TRUST_PROXY', () => {
  // An empty body fails validation (400) before any query, but still counts.
  const login = (app: FastifyInstance, forwardedFor: string) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:5173', 'x-forwarded-for': forwardedFor },
      payload: {},
    });

  it('ignores X-Forwarded-For by default', async () => {
    const app = await build({ RATE_LIMIT_MAX: '1' });
    expect((await login(app, '1.1.1.1')).statusCode).toBe(400);
    expect((await login(app, '2.2.2.2')).statusCode).toBe(429);
  });

  it('gives each client its own bucket behind one proxy', async () => {
    const app = await build({ RATE_LIMIT_MAX: '1', TRUST_PROXY: '1' });
    expect((await login(app, '1.1.1.1')).statusCode).toBe(400);
    expect((await login(app, '2.2.2.2')).statusCode).toBe(400);
    // A client-supplied entry sits left of the proxy's and is not trusted.
    expect((await login(app, '9.9.9.9, 1.1.1.1')).statusCode).toBe(429);
  });
});
