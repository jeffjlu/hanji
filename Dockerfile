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
COPY --from=prod /app/node_modules ./node_modules
COPY --from=prod /app/package.json ./package.json
COPY --from=prod /app/apps/api/dist ./apps/api/dist
COPY --from=prod /app/apps/api/package.json ./apps/api/package.json
COPY --from=prod /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod /app/apps/web/dist ./apps/web/dist
COPY --from=prod /app/packages ./packages
COPY --from=build /app/apps/web/dist ./apps/web/dist
# tsx is a dependency of apps/api, so Node resolves it from here.
WORKDIR /app/apps/api
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "src/server.ts"]
