# Velocity AI — multi-stage build for the Node/TypeScript workspace.
#
# One image builds the entire npm workspace (so the @velocity/* package links
# resolve correctly), then each container runs a specific service by overriding
# the command in docker-compose. Keeping a single image avoids duplicating the
# monorepo install across per-service Dockerfiles.
#
# NOTE: this is intended to run on a machine with Docker. It is wired here so
# the stack is reproducible; building/running it is not required for local
# TypeScript development (npm run build at the repo root is enough for that).

# ---- build stage -----------------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Install dependencies against the full workspace manifest set so the
# @velocity/* symlinks are created. Copy lockfile + every workspace manifest
# first to maximise layer caching.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/schema/package.json packages/schema/
COPY services/aggregation/package.json services/aggregation/
COPY services/processing/package.json services/processing/
COPY services/gateway/package.json services/gateway/
# apps/mobile is a client workspace; exclude it from the server image to keep
# the install lean. --ignore-scripts avoids running mobile/native postinstalls.
RUN npm ci --ignore-scripts

# Copy sources and build every server workspace.
COPY packages/schema packages/schema
COPY services/aggregation services/aggregation
COPY services/processing services/processing
COPY services/gateway services/gateway
RUN npm run build -w @velocity/schema \
 && npm run build -w @velocity/processing \
 && npm run build -w @velocity/aggregation \
 && npm run build -w @velocity/gateway

# ---- runtime stage ---------------------------------------------------------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Bring over the installed workspace + compiled dist output.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/packages ./packages
COPY --from=build /app/services ./services

# Run as the non-root user that the node image already provides.
USER node

# Default to the gateway; docker-compose overrides this per service.
CMD ["node", "services/gateway/dist/index.js"]
