# Bun installs; Node builds and runs the standalone server (the Bun image has no `node`).
FROM oven/bun:1.4-slim AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Node with Bun copied in: Bun drives the scripts, Next builds on the runtime it will run on.
FROM node:26-slim AS builder
COPY --from=oven/bun:1.4-slim /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholders so the modules that read the environment at import time (`required()` in the auth
# and API clients) can be evaluated while Next collects page data. Inline on this command, so they
# never reach an image layer; the real values come from the container's environment at runtime.
RUN MUSIC_SERVER_URL=http://localhost:4000 \
    AUTH_SECRET=build-time-placeholder \
    AUTH_URL=http://localhost:3000 \
    AUTH_GITHUB_ID=build \
    AUTH_GITHUB_SECRET=build \
    LASTFM_API_KEY=build \
    node node_modules/.bin/next build

FROM node:26-slim AS runner
WORKDIR /app
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs \
    && mkdir -p /app/logs && chown nextjs:nodejs /app/logs
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME="0.0.0.0"
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
