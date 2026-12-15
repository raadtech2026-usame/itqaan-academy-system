# syntax=docker/dockerfile:1
# ITQAAN Kids System — single image: Express API + built React app.

# ── 1. Install all workspace deps (cached on lockfile) ──
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund

# ── 2. Build web (Vite) + server (esbuild bundle) ──
FROM deps AS build
COPY shared shared
COPY server server
COPY web web
RUN npm run build -w web && npm run build -w server

# ── 3. Production-only server dependencies ──
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --no-audit --no-fund -w server --include-workspace-root=false

# ── 4. Runtime ──
FROM node:22-alpine AS runtime
RUN apk add --no-cache tzdata wget
ENV NODE_ENV=production \
    PORT=4000 \
    TZ=Africa/Mogadishu
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node server/package.json ./server/package.json
COPY --chown=node:node server/migrations ./server/migrations
COPY --from=build --chown=node:node /app/server/dist ./server/dist
COPY --from=build --chown=node:node /app/web/dist ./web/dist

ARG SOURCE_COMMIT=dev
ENV APP_VERSION=${SOURCE_COMMIT}

USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health >/dev/null || exit 1
CMD ["node", "--enable-source-maps", "server/dist/index.js"]
