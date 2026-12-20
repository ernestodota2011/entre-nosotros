FROM oven/bun:1.3.13-alpine AS web-build
WORKDIR /app
COPY package.json bun.lock tsconfig.base.json ./
COPY packages/core/package.json ./packages/core/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/desktop/package.json ./apps/desktop/package.json
RUN bun install --frozen-lockfile
COPY packages/core ./packages/core
COPY apps/web ./apps/web
RUN bun run --cwd apps/web build

FROM oven/bun:1.3.13-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock tsconfig.base.json ./
COPY packages/core/package.json ./packages/core/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/desktop/package.json ./apps/desktop/package.json
RUN bun install --frozen-lockfile --production
COPY packages/core ./packages/core
COPY apps/server ./apps/server
COPY --from=web-build /app/apps/web/dist ./apps/web/dist
RUN mkdir -p /app/data && chown -R bun:bun /app/data
USER bun
ENV HOST=0.0.0.0
ENV PORT=8787
ENV DB_PATH=/app/data/entre-nosotros.sqlite
ENV WEB_DIST=/app/apps/web/dist
EXPOSE 8787
VOLUME ["/app/data"]
CMD ["bun", "apps/server/src/index.ts"]
