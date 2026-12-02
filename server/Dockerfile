# ─── deps ────────────────────────────────────────────────────────────────────
FROM oven/bun:1.4-slim AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --production

# ─── runner ──────────────────────────────────────────────────────────────────
# Bun runs the server directly from the TypeScript sources: no build step.
FROM oven/bun:1.4-slim AS runner
ARG TARGETARCH
WORKDIR /app

# mpv plays the audio. ca-certificates + curl are only needed to fetch yt-dlp below.
RUN apt-get update \
    && apt-get install -y --no-install-recommends mpv ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

# yt-dlp is the standalone binary, not the pip package: it bundles what YouTube extraction needs
# and can update itself in place (`yt-dlp -U`, run by the server), which is what keeps playback
# working when YouTube changes. The release checksum is verified; "latest" is deliberate.
RUN case "$TARGETARCH" in \
      amd64) asset=yt-dlp_linux ;; \
      arm64) asset=yt-dlp_linux_aarch64 ;; \
      *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
    && base=https://github.com/yt-dlp/yt-dlp/releases/latest/download \
    && curl -fsSL "$base/$asset" -o "/tmp/$asset" \
    && curl -fsSL "$base/SHA2-256SUMS" -o /tmp/SHA2-256SUMS \
    && (cd /tmp && grep " $asset\$" SHA2-256SUMS | sha256sum -c -) \
    && install -m 755 "/tmp/$asset" /usr/local/bin/yt-dlp \
    && rm -f "/tmp/$asset" /tmp/SHA2-256SUMS \
    && yt-dlp --version

ENV NODE_ENV=production \
    PORT=4000 \
    DATA_DIR=/data

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
RUN mkdir -p /data

# Runs as root on purpose: the PulseAudio socket and cookie are mounted from the host user's
# session, and root can use them whatever that user's uid is.
EXPOSE 4000
CMD ["bun", "src/index.ts"]
