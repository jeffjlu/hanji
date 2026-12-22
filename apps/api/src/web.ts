import { extname, join, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { notFoundHandler } from './errors.js';
import { existsSync } from 'node:fs';

const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Serves the built web app. Only Vite's content-hashed files under assets/ are cached forever. */
export async function registerWeb(app: FastifyInstance, root: string) {
  const assets = join(root, 'assets') + sep;
  if (!existsSync(join(root, 'index.html'))) {
    throw new Error(`WEB_DIST has no index.html: ${root}`);
  }
  await app.register(fastifyStatic, {
    root,
    cacheControl: false,
    setHeaders: (reply, path) => {
      reply.header('cache-control', path.startsWith(assets) ? IMMUTABLE : 'no-cache');
    },
  });
}

/** Deep links get index.html. API paths and missing files stay 404. */
export function spaNotFoundHandler(request: FastifyRequest, reply: FastifyReply) {
  const pathname = request.url.split('?')[0] ?? '/';
  const isApi = pathname === '/api' || pathname.startsWith('/api/');
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  if (isApi || !isRead) return notFoundHandler(request, reply);

  if (extname(pathname) !== '') {
    return reply.code(404).type('text/plain').send('Not Found');
  }

  return reply.sendFile('index.html');
}
