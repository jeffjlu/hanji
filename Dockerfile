# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV CI=true
RUN npm install --global pnpm@12

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --config.enable-global-virtual-store=false
RUN pnpm --filter @hanji/web build

FROM base AS prod
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter "@hanji/api..." --config.enable-global-virtual-store=false

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=8080 WEB_DIST=/app/apps/web/dist
WORKDIR /app
# In the final runtime stage
COPY --from=prod /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=prod /app/node_modules ./node_modules

# Shared workspace packages (needed at runtime via tsx)
COPY --from=prod /app/packages/schemas/package.json ./packages/schemas/package.json
COPY --from=prod /app/packages/schemas/src ./packages/schemas/src
COPY --from=prod /app/packages/schemas/node_modules ./packages/schemas/node_modules

COPY --from=prod /app/packages/core/package.json ./packages/core/package.json
COPY --from=prod /app/packages/core/src ./packages/core/src
COPY --from=prod /app/packages/core/node_modules ./packages/core/node_modules

COPY --from=prod /app/packages/db/package.json ./packages/db/package.json
COPY --from=prod /app/packages/db/src ./packages/db/src
COPY --from=prod /app/packages/db/drizzle ./packages/db/drizzle
COPY --from=prod /app/packages/db/seed ./packages/db/seed
COPY --from=prod /app/packages/db/node_modules ./packages/db/node_modules

# API (runs from src/ via tsx)
COPY --from=prod /app/apps/api/package.json ./apps/api/package.json
COPY --from=prod /app/apps/api/src ./apps/api/src
COPY --from=prod /app/apps/api/node_modules ./apps/api/node_modules

# Built frontend & PWA assets
COPY --from=build /app/apps/web/dist ./apps/web/dist

# Release job script (used by hanji-release)
COPY --from=prod /app/docker/release.sh ./docker/release.sh
# tsx is a dependency of apps/api, so Node resolves it from here.
WORKDIR /app/apps/api
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "src/server.ts"]
