# Multi-stage image: build dist/, run with production deps + ripgrep.
# Usage: docker run --rm -i -e RG_MCP_ALLOWED_ROOTS=/work -v "$PWD":/work:ro rg-mcp:local

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ripgrep \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
# RG_MCP_ALLOWED_ROOTS (and optional RG_MCP_CONFIG) must be set by the operator.
ENTRYPOINT ["node", "dist/index.js"]
