# syntax=docker/dockerfile:1
FROM node:24-slim AS base
ENV CI=true
RUN npm install -g pnpm@12.27.0
WORKDIR /app

# Build the web app (needs dev dependencies).
FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @hanji/web build

# Production dependencies for the API and the workspace packages it uses.
FROM base AS prod-deps
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter "@hanji/api..."

FROM node:24-slim AS runtime
ENV NODE_ENV=production PORT=3000 WEB_DIST=/app/web
WORKDIR /app
COPY --from=prod-deps /app/package.json /app/pnpm-workspace.yaml /app/tsconfig.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api ./apps/api
COPY --from=prod-deps /app/packages ./packages
COPY --from=build /app/apps/web/dist ./web
COPY --chmod=755 docker/release.sh /usr/local/bin/release
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/v1/health`).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
WORKDIR /app/apps/api
# node is PID 1, so SIGTERM reaches the server's shutdown handler.
CMD ["node", "--import", "tsx", "src/server.ts"]
