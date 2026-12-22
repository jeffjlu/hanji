import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { type Deps } from './deps.js';
import { apiRoutes } from './routes/index.js';
import { errorHandler, HttpError, notFoundHandler } from './errors.js';
import { originHook } from './auth/origin-hook.js';
import { registerWeb, spaNotFoundHandler } from './web.js';

/**
 * Trusts the nearest `hops` proxies. Fastify ignores a plain number, because it
 * cannot check who connected, so only set this where the proxy is the sole way in.
 */
function trustHops(hops: number) {
  return hops > 0 ? (_address: string, hop: number) => hop < hops : false;
}

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: trustHops(deps.config.TRUST_PROXY),
    logger:
      deps.config.NODE_ENV === 'development'
        ? {
            level: 'debug',
            transport: {
              target: 'pino-pretty',
              options: {
                colorize: true,
                translateTime: 'SYS:standard',
              },
            },
          }
        : true,
  });

  await app.register(helmet);

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(deps.config.WEB_DIST ? spaNotFoundHandler : notFoundHandler);

  await app.register(cookie, {
    hook: 'onRequest',
  });

  app.addHook('onRequest', originHook(deps.config.WEB_ORIGIN));

  // Rate limiting keys requests by req.ip: the direct connection address, or,
  // with TRUST_PROXY set, the address the trusted proxy appended.
  await app.register(rateLimit, {
    global: false,
    max: deps.config.RATE_LIMIT_MAX,
    timeWindow: deps.config.RATE_LIMIT_WINDOW_SECONDS * 1000,
    errorResponseBuilder: () => new HttpError(429, 'Rate limit exceeded. Please try again later.'),
  });

  await app.register(apiRoutes(deps), { prefix: '/api/v1' });

  if (deps.config.WEB_DIST) await registerWeb(app, deps.config.WEB_DIST);

  app.addHook('onClose', async () => {
    await deps.close();
  });

  return app;
}
