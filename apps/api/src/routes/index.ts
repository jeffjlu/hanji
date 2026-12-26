import { healthRoutes } from './health.js';
import { type Deps } from '../deps.js';
import { type FastifyPluginAsync, type FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/require-auth.js';
import { authRoutes } from './auth.js';
import { meRoute } from './me.js';
import { syncRoutes } from './sync.js';
import { contentRoutes } from './content.js';

export function apiRoutes(deps: Deps): FastifyPluginAsync {
  return async (app: FastifyInstance) => {
    // Public routes
    await app.register(healthRoutes(deps.sql));
    await app.register(authRoutes(deps), { prefix: '/auth' });
    // TODO: add rest of routes

    // Protected routes
    await app.register(async (protectedScope) => {
      protectedScope.addHook('onRequest', requireAuth(deps));
      await protectedScope.register(meRoute(deps));
      await protectedScope.register(syncRoutes(deps));
      await protectedScope.register(contentRoutes(deps), { prefix: '/content' });
      // TODO: add rest of routes
    });
  };
}
