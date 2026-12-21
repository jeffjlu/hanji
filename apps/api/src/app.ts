import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { type Deps } from './deps.js';
import { apiRoutes } from './routes/index.js';
import { errorHandler, HttpError, notFoundHandler } from './errors.js';
import { originHook } from './auth/origin-hook.js';
import { registerWeb } from './web/static.js';

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const hops = deps.config.TRUST_PROXY;
  const app = Fastify({
    // req.ip keys the rate limiter. By default it is the socket address and
    // X-Forwarded-For is ignored. Behind a proxy, TRUST_PROXY is the number of
    // proxy hops to trust. A function is required: Fastify treats a plain
    // number as "trust nothing".
    trustProxy: hops > 0 ? (_address: string, hop: number) => hop < hops : false,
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

  await app.register(cookie, {
    hook: 'onRequest',
  });

  app.addHook('onRequest', originHook(deps.config.WEB_ORIGIN));

  await app.register(rateLimit, {
    global: false,
    max: deps.config.RATE_LIMIT_MAX,
    timeWindow: deps.config.RATE_LIMIT_WINDOW_SECONDS * 1000,
    errorResponseBuilder: () => new HttpError(429, 'Rate limit exceeded. Please try again later.'),
  });

  await app.register(apiRoutes(deps), { prefix: '/api/v1' });

  // Development uses Vite, so WEB_DIST is unset there.
  if (deps.config.WEB_DIST) await registerWeb(app, deps.config.WEB_DIST);
  else app.setNotFoundHandler(notFoundHandler);

  app.addHook('onClose', async () => {
    await deps.close();
  });

  return app;
}
