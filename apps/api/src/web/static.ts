import fastifyStatic from '@fastify/static';
import { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { existsSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { notFoundHandler } from '../errors.js';

/** Vite puts content-hashed files under assets/, so a changed file gets a new name. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Everything else (index.html, service worker, manifest, icons) must be revalidated. */
const REVALIDATE = 'no-cache';

/**
 * Serves the built web app from `webDist` and sets the SPA not-found handler.
 * Fails at startup if there is no build there, instead of serving 404s.
 */
export async function registerWeb(app: FastifyInstance, webDist: string): Promise<void> {
  const root = resolve(webDist);
  if (!existsSync(join(root, 'index.html'))) {
    throw new Error(`WEB_DIST has no index.html: ${root}`);
  }

  await app.register(fastifyStatic, {
    root,
    cacheControl: false,
    dotfiles: 'ignore',
    setHeaders: (reply, filePath) => {
      const hashed = relative(root, filePath).startsWith(`assets${sep}`);
      reply.header('cache-control', hashed ? IMMUTABLE : REVALIDATE);
    },
  });

  app.setNotFoundHandler(spaNotFoundHandler);
}

function spaNotFoundHandler(request: FastifyRequest, reply: FastifyReply) {
  const path = request.url.split('?')[0]!;
  const isApi = path === '/api' || path.startsWith('/api/');
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  if (isApi || !isRead) return notFoundHandler(request, reply);

  // A missing file must never become index.html: a service worker would precache it.
  if (extname(path) !== '') {
    return reply.code(404).type('text/plain').send('Not found');
  }
  if (request.headers.accept?.includes('text/html')) return reply.sendFile('index.html');
  return notFoundHandler(request, reply);
}
