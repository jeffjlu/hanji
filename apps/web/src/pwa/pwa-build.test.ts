// @vitest-environment node
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';

const WEB_ROOT = fileURLToPath(new URL('../..', import.meta.url));
let dist: string;
let sw: string;
let precached: string[];
const read = (name: string) => readFileSync(join(dist, name), 'utf8');

beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'production');
  dist = mkdtempSync(join(tmpdir(), 'hanji-pwa-'));
  await build({
    root: WEB_ROOT,
    mode: 'production',
    logLevel: 'silent',
    build: { outDir: dist, emptyOutDir: true, sourcemap: false },
  });
  sw = read('sw.js');
  precached = [...sw.matchAll(/url:\s*"([^"]+)"/g)].map((m) => m[1]!);
}, 180_000);
afterAll(() => vi.unstubAllEnvs());

describe('production build: precache', () => {
  it('holds the shell, hashed assets, manifest and every icon', () => {
    expect(precached).toEqual(
      expect.arrayContaining([
        'index.html',
        'manifest.webmanifest',
        'favicon.svg',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'maskable-icon-512x512.png',
        'apple-touch-icon-180x180.png',
      ])
    );
    expect(precached.some((u) => /^assets\/.+\.js$/.test(u))).toBe(true);
    expect(precached.some((u) => /^assets\/.+\.css$/.test(u))).toBe(true);
  });

  it('holds no source maps and nothing from /api/', () => {
    expect(precached.filter((u) => u.endsWith('.map') || u.includes('api/'))).toEqual([]);
  });
});

describe('production build: the worker never touches /api/', () => {
  it('registers exactly one route, the navigation fallback', () => {
    expect((sw.match(/registerRoute\(/g) ?? []).length).toBe(1);
    expect(sw).toContain('NavigationRoute');
    expect(sw).toContain('/index.html');
  });

  it('denies /api/ navigations, and no precached URL matches the denylist', () => {
    const source = sw.match(/denylist:\[\/(.+?)\/\]/)?.[1];
    expect(source).toBeDefined();
    const denylist = new RegExp(source!);
    expect(denylist.test('/api/v1/me')).toBe(true);
    expect(denylist.test('/app')).toBe(false);
    expect(precached.some((u) => denylist.test(`/${u}`))).toBe(false);
  });

  it('cleans up old caches and waits for the learner before taking over', () => {
    expect(sw).toContain('cleanupOutdatedCaches');
    expect(sw).toContain('SKIP_WAITING'); // prompt mode: activation only on this message
  });
});

describe('production build: installability', () => {
  const manifest = () => JSON.parse(read('manifest.webmanifest')) as Record<string, unknown>;

  it('has a standalone manifest that starts at /app', () => {
    expect(manifest()).toMatchObject({ display: 'standalone', start_url: '/app', name: 'Hanji' });
  });

  it('lists 192, 512 and maskable icons', () => {
    const icons = manifest()['icons'] as { sizes: string; purpose?: string }[];
    expect(icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === undefined)).toBe(true);
    expect(icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('links the manifest, an Apple icon and a theme colour from index.html', () => {
    const html = read('index.html');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('name="theme-color"');
  });
});
