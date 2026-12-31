# syntax=docker/dockerfile:1

# ---- Étape 1 : installation et build ----
FROM node:22-alpine AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

# Manifestes d'abord pour profiter du cache Docker sur l'installation.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/cards/package.json packages/cards/
COPY packages/engine/package.json packages/engine/
COPY packages/game/package.json packages/game/
COPY packages/match-view/package.json packages/match-view/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @vbm/web build

# ---- Étape 2 : image d'exécution minimale ----
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null || exit 1
CMD ["node", "apps/web/server.js"]
