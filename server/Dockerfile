# ─── deps ────────────────────────────────────────────────────────────────────
FROM oven/bun:1.4-slim AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --production

# ─── runner ──────────────────────────────────────────────────────────────────
# Bun runs the server directly from the TypeScript sources: no build step.
FROM oven/bun:1.4-slim AS runner
WORKDIR /app

# mpv plays the audio. python3 runs yt-dlp (brotli: compressed responses). ca-certificates +
# curl are needed to fetch yt-dlp below, and by yt-dlp for HTTPS.
RUN apt-get update \
    && apt-get install -y --no-install-recommends mpv python3 python3-brotli ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

# yt-dlp is the zipapp release, run by the system python3, not the PyInstaller binary: that one
# unpacks itself (tens of MB) into /tmp on every run, which is slow and wears the host's SD card.
# Like the binary, the zipapp updates itself in place (`yt-dlp -U`, run by the server), which is
# what keeps playback working when YouTube changes. The release checksum is verified; "latest"
# is deliberate.
RUN asset=yt-dlp \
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
