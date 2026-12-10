# Spotosh

A shared music player. Anyone signed in to the web app can search for tracks, queue them and control playback, while a single server plays the audio out loud on the machine it runs on. Think of a house jukebox with a web remote.

## Features

- **Search and browse** – tracks, artist top tracks and album tracklists, powered by Deezer
- **Genre and chart presets** – one-click queueing of Top 50 playlists and genre charts
- **Spin the wheel** – for when you don't know what to listen to: the wheel lands on a genre or a mood and picks a random track from that Deezer radio
- **Recommendations** – suggestions based on what was played, from Deezer's artist radio, and an automatic "radio" that fills an empty queue
- **Shared queue** – add, remove and reorder tracks; everyone sees the same state
- **Real-time sync** – playback state is pushed to every connected client over Server-Sent Events, including the number of listeners
- **Full playback controls** – play/pause, skip, previous (restarts the track if you are more than 3 s in), seek, volume and mute
- **History** – the last 50 played tracks, persisted across restarts
- **Ad-free audio** – streams are resolved through `yt-dlp` and [SponsorBlock](https://sponsor.ajay.app/) segments are skipped
- **Playback that recovers on its own** – a failed stream is retried with a fresh URL, a crashed `mpv` resumes at the same position, and every failure is shown in the UI instead of leaving a silent player
- **Fast transitions** – the next track's stream URL is resolved in advance
- **GitHub sign-in** – no passwords and no user database, optionally limited to an allowlist of GitHub accounts

## How it works

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| W[web<br/>Next.js]
    W -->|REST + SSE<br/>X-User header| S[server<br/>Bun]
    W -.->|search, charts, covers,<br/>recommendations| D[(Deezer API)]
    S -->|JSON IPC socket| M[mpv]
    S -->|search + extract| Y[yt-dlp]
    S -.->|segments| SB[(SponsorBlock API)]
    Y --> YT[(YouTube)]
    M -->|stream URL| YT
    M -->|PulseAudio| A[Speakers]
```

- **`web/`** is a Next.js 16 app (App Router). It handles authentication, renders the UI and talks to the music server on the browser's behalf. Server actions send commands; route handlers serve reads and the event stream. Third-party API keys never reach the browser.
- **`server/`** is a Bun service written in TypeScript. It owns the queue and the playback state, keeps **one long-lived `mpv`** process in idle mode (driven over its JSON IPC socket) and broadcasts every state change to the connected clients.
- **Audio does not come from Deezer.** Deezer only provides metadata and recommendations. For each track the server asks `yt-dlp` for the YouTube results of `"<artist> <title>"`, keeps the ones whose duration matches the real track (so loops, live streams and "full album" uploads are skipped), and hands the stream URL to `mpv`.
- **Sound comes out of the server**, not out of the browser. Open tabs are remote controls.

### Why playback is reliable

- Every load carries a generation token: a track that was skipped while still resolving can never start late.
- `mpv` stays up between tracks, and tells the server why a file ended (`end-file` reason), so the server never guesses from an exit code.
- A refused or expired stream URL is re-resolved once, excluding the video that failed. A stream that dies mid-song resumes from the same position. A stalled stream is detected after 20 s.
- After three tracks in a row fail, playback stops with an explanation instead of hammering YouTube, and the automatic radio stays off until the error is dismissed.
- `yt-dlp` updates itself at boot, daily, and when an extraction fails in a way that looks like a stale extractor.

## Tech stack

| Area | Technology |
| --- | --- |
| Web | Next.js 16, React 19, TypeScript, Tailwind CSS v4, shadcn/ui, lucide-react, sonner, zod |
| Auth | Auth.js (`next-auth` v5 beta), GitHub OAuth, JWT sessions |
| Server | Bun, TypeScript, zod, `mpv`, `yt-dlp` (standalone binary) |
| Metadata | Deezer API (no key needed) |
| Tooling | Bun, Biome, `bun test` |
| Delivery | Docker, Docker Compose, GitHub Actions, GHCR |

## Getting started

### Prerequisites

- A **Linux host with PulseAudio** (or PipeWire with `pipewire-pulse`) on the machine that should play the music
- [Docker](https://docs.docker.com/get-docker/) with the Compose plugin
- A **GitHub OAuth app** – create one at <https://github.com/settings/applications/new>
  - Homepage URL: your `AUTH_URL`
  - Authorization callback URL: `<AUTH_URL>/api/auth/callback/github`

### Run with Docker Compose

1. Clone the repository:

   ```bash
   git clone https://github.com/dwesh163/spotosh.git
   cd spotosh
   ```

2. Create a `.env` file next to `docker-compose.yml`:

   ```env
   AUTH_URL=http://localhost:3000
   AUTH_SECRET=<output of: openssl rand -base64 32>
   AUTH_GITHUB_ID=<your GitHub OAuth client id>
   AUTH_GITHUB_SECRET=<your GitHub OAuth client secret>
   # Optional: comma-separated GitHub logins allowed to sign in (empty = any GitHub account)
   ALLOWED_USERNAMES=
   # Optional: lets /display?key=<this> control playback without a session (openssl rand -hex 32)
   DISPLAY_KEY=
   ```

3. Build and start both services:

   ```bash
   docker compose up -d --build
   ```

4. Open <http://localhost:3000>, sign in with GitHub and queue something.

The compose file gives the `server` container access to the host's sound system by mounting `/dev/snd`, the PulseAudio socket (`$XDG_RUNTIME_DIR/pulse`) and the PulseAudio cookie (`~/.config/pulse/cookie`). If your setup differs, adjust those volumes. The `server` container runs as root on purpose: it has to read the PulseAudio cookie.

### Local development

**With Docker** (hot reload, no local toolchain needed):

```bash
docker compose -f docker-compose.dev.yml up
```

**Without Docker**, you need [Bun](https://bun.sh), Node.js 22+, `mpv` and [`yt-dlp`](https://github.com/yt-dlp/yt-dlp/releases) (set `YTDLP_BIN` if it is not on your `PATH`):

```bash
# Terminal 1 – music server (http://localhost:4000)
cd server
bun install
bun run dev

# Terminal 2 – web app (http://localhost:3000)
cd web
bun install
cp .env.example .env.local   # then fill in the values
bun run dev
```

Useful scripts (the same names exist in `web/` and `server/` unless noted):

| Command | Description |
| --- | --- |
| `bun run dev` | Start in watch mode (`web/`: Turbopack) |
| `bun run build` | Production build, standalone output (`web/` only) |
| `bun run lint` | Lint with Biome |
| `bun run typecheck` | Type-check with `tsc` |
| `bun run test` | Run the unit tests (`server/` only) |
| `bun run format` | Format with Biome |

### Deploy

`deploy.sh` deploys the images that CI built for the versions in `web/package.json` and `server/package.json` to the Raspberry Pi:

```bash
./deploy.sh --dry-run      # local checks, and what would be sent, without touching the host
./deploy.sh                # tune the host, upload the config, pull, restart and verify
./deploy.sh --reboot       # same, and reboot the host if a boot setting changed
./deploy.sh --skip-setup   # without the host tuning
./deploy.sh --no-kiosk     # without the kiosk on the Pi's screen
./deploy.sh --help
```

Push the `[version]` commit and wait for the pipeline to finish before deploying: the images only exist once CI has pushed them. Each run:

1. **Checks locally** the tools, the versions, `.env.production` (every required variable set, no placeholder) and that both images are published on GHCR.
2. **Tunes the host**, idempotently: Docker if missing, compressed swap in RAM (zram, lz4) instead of DietPi's swap file on the SD card, earlyoom, no desktop or display manager, unused services masked, automatic updates at night, a capped journal, `gpu_mem=32` and the memory cgroup that Docker needs for `mem_limit` (these two need a reboot).
3. **Shows the app on the screen** with [cog](https://github.com/Igalia/cog), a WPE WebKit browser that draws straight to the screen (DRM/KMS) without X or a compositor, in a fraction of Chromium's memory. It opens `http://localhost:3000/display?lite=1` (the display without the blurs and animations that cost CPU on the Pi) once the app answers (`KIOSK_URL` to change it). When `.env.production` sets `DISPLAY_KEY`, `&key=<DISPLAY_KEY>` is added so that the screen shows the play, previous, next and volume buttons, and its progress bar becomes a timeline to tap or drag; the key is hidden in the script's output.
4. **Uploads** the compose file (without the `build:` blocks, image tags pinned to the local versions, diff shown) and `.env.production` as the host's `.env`, readable by root only. Without a local `.env.production`, the host's `.env` is kept.
5. **Pulls and restarts** the stack, one image at a time to spare the SD card.
6. **Verifies** that every container runs the expected image and is healthy, and that `/display` answers 200 from the host, then shows memory, swap and disk use.

`DEPLOY_HOST` and `DEPLOY_DIR` override the target, `ENV_FILE` the local env file, `HEALTH_TIMEOUT` the time allowed for the stack to start, and `IMAGE_PREFIX` the registry the images come from (default `ghcr.io/dwesh163/spotosh`): set it to deploy images you built and pushed yourself, such as a branch that is not merged yet, tagged with the versions in `web/package.json` and `server/package.json`. Output is colored on a terminal, unless `NO_COLOR` is set.

## Configuration

### Web (`web/`)

| Variable | Required | Description |
| --- | --- | --- |
| `AUTH_SECRET` | yes | Secret used to sign sessions. Generate with `openssl rand -base64 32` |
| `AUTH_GITHUB_ID` | yes | GitHub OAuth client ID |
| `AUTH_GITHUB_SECRET` | yes | GitHub OAuth client secret |
| `MUSIC_SERVER_URL` | yes | URL of the music server, e.g. `http://localhost:4000` |
| `AUTH_URL` | in production | Public URL of the web app, used to build OAuth callbacks |
| `ALLOWED_USERNAMES` | no | Comma-separated GitHub logins allowed to sign in. Unset or empty means any GitHub account |
| `DISPLAY_KEY` | no | Key that lets `/display?key=...` (the kiosk) show and use the controls without a session. At least 32 letters, digits, `-` or `_`: generate with `openssl rand -hex 32`. Unset means only a signed-in user sees the controls on `/display` |
| `LOG_FILE` | no | Path of the log file. Defaults to `logs/web.log` |

A missing required variable stops the app at startup with the name of the variable.

### Music server (`server/`)

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | no | Port to listen on. Defaults to `4000` |
| `DATA_DIR` | no | Where the history and the `yt-dlp` cache are stored. Defaults to `./data` |
| `LOG_FILE` | no | Path of the log file. Defaults to `<DATA_DIR>/logs/server.log` |
| `MPV_BIN` | no | `mpv` executable. Defaults to `mpv` |
| `MPV_AO` | no | `mpv` audio output. Defaults to `pulse,alsa,` (first one that works) |
| `MPV_SOCKET` | no | Path of the `mpv` IPC socket. Defaults to a file in the system temp directory |
| `MPV_INITIAL_VOLUME` | no | Volume at boot, 0–100. Defaults to `80` |
| `YTDLP_BIN` | no | `yt-dlp` executable. Defaults to `yt-dlp` |
| `YTDLP_COOKIES_FILE` | no | A `cookies.txt` exported from a logged-in browser, see below |
| `YTDLP_AUTO_UPDATE` | no | Set to `false` to stop `yt-dlp` from updating itself. Defaults to `true` |
| `PULSE_SERVER`, `PULSE_COOKIE` | in Docker | How `mpv` reaches PulseAudio (set by `docker-compose.yml`) |

### When YouTube says "confirm you're not a bot"

Some hosts (cloud providers in particular) are asked by YouTube to prove they are not a bot. The server then shows "YouTube is asking this server to prove it is not a bot" in the player. Export a `cookies.txt` from a browser where you are signed in to YouTube, put it in the data volume (for example `/data/cookies.txt`) and set `YTDLP_COOKIES_FILE=/data/cookies.txt` for the `server` service.

## Music server API

The web app is the only intended client. Every request may carry an `X-User` header (URL-encoded) that is used to attribute actions in the logs and to count listeners, and `X-User-Name` and `X-User-Avatar` headers (URL-encoded) with the name and profile picture shown to others: every queued item records them as `addedBy: { name, avatar }`. An avatar that is not an `https` URL is dropped. Errors are always `{ "error": { "code", "message" } }`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Always `200` once the server is up. Reports `engineConnected` (is `mpv` reachable) |
| `GET` | `/events` | Server-Sent Events: `state` (full snapshot) on every change, `progress` every second while playing, `activity` when someone skips or adds tracks (`{ id, kind: "skip" \| "add", by, title, count, at }`, announced at the bottom of `/display`; never replayed on connect), and a keep-alive comment every 10 s |
| `GET` | `/state` | The same snapshot as the `state` event: queue, current track, status, position, volume, mute, listeners, last error |
| `POST` | `/queue` | Body: `{ "items": [1–200 tracks], "mode": "append" \| "autofill" }`. `autofill` is only accepted while the player is idle with an empty queue and no pending error, so several open tabs cannot fill it twice. Each added item gets `addedBy` from `X-User-Name` and `X-User-Avatar` (`null` for `autofill`, which is a recommendation). Returns `{ accepted, added }`. `429` when the queue holds 1000 items |
| `PATCH` | `/queue/reorder` | Body: `{ "ids": [...] }` |
| `DELETE` | `/queue/:id` | Remove a queued item (`204`) |
| `GET` | `/history` | The last 50 played tracks, newest first |
| `DELETE` | `/history/:id` | Remove an entry from the history |
| `POST` | `/controls` | Body: `{ "action": "pause" \| "resume" \| "skip" \| "back" \| "dismiss-error" }`, or `{ "action": "seek" \| "volume", "value": number }` (seconds, 0–100), or `{ "action": "mute", "value": boolean }` |

The queue and playback state live in memory and are lost when the server restarts. Only the history is persisted (`<DATA_DIR>/history.json`).

## Project structure

```
spotosh/
├── web/                         Next.js app
│   └── src/
│       ├── app/
│       │   ├── (auth)/login/    GitHub sign-in page
│       │   ├── (app)/           Authenticated pages: home, spin, history, artist, album
│       │   └── api/             Route handlers: search, genre, playlist, radio, similar,
│       │                        events (SSE proxy), NextAuth
│       ├── actions/             Server actions: player controls, queue, history, auth
│       ├── services/            deezer, playback (reads from the music server)
│       ├── providers/           PlayerProvider: the one SSE connection, shared by the UI
│       ├── hooks/               player, controls, mutation, search, recommendations, spin
│       ├── components/          player, queue, home, history, track, wheel, ui
│       ├── constants/           typed errors, user-facing messages, genre presets, wheel
│       ├── validations/         zod schemas shared by actions, routes and the SSE client
│       ├── lib/                 api client, auth, action/route/load helpers, utils
│       └── proxy.ts             Requires a session on every route but login and /api/auth
├── server/                      Bun music server
│   └── src/
│       ├── player/              player state machine (+ tests), mpv engine, yt-dlp resolver,
│       │                        SponsorBlock client
│       ├── http/                routes, request schemas, SSE hub
│       ├── config.ts            Environment configuration
│       └── history.ts           Atomic history persistence
├── docker-compose.yml           Production stack
├── docker-compose.dev.yml       Development stack with hot reload
├── deploy.sh                    Pins the host's compose file to the local versions and restarts
└── .github/workflows/build.yml  CI/CD
```

## CI/CD

On every push to `main`, GitHub Actions:

1. Lints and type-checks `web/` and `server/`, and runs the `server/` tests.
2. Reads the version from `web/package.json`. If a `v<version>` release already exists, the pipeline stops here.
3. Otherwise builds the `web` and `server` images for `linux/amd64` and `linux/arm64`, pushes them to GHCR as `ghcr.io/dwesh163/spotosh/<service>:latest` and `:<version>`, and creates a GitHub release with the commit messages as notes.

To cut a release, bump the version in `web/package.json` (and `server/package.json`, to keep them aligned) in a `[version]` commit and push it to `main`.

## Security notes

- **The music server has no authentication of its own.** It trusts the `X-User`, `X-User-Name` and `X-User-Avatar` headers, which are only used for logging, listener counts and showing who added a track. Never expose port 4000 to an untrusted network. The production compose file only `expose`s it to the web container, while the dev compose file publishes it on the host.
- **Access control is GitHub sign-in**, plus the optional `ALLOWED_USERNAMES` allowlist. Without it, any GitHub account that can reach the web app can sign in and control playback: set it, or keep the app on a private network or behind a reverse proxy.
- **`/display` is public and shows who added the current and next tracks**: the GitHub name (or login) and profile picture, never the email.
- Every page and every `/api/*` route requires a session, and every server action and route handler checks it again. Only the login page, `/api/auth/*`, `/display` and its read-only event stream are public.
- **`DISPLAY_KEY` is a password for playback controls.** Anyone with the kiosk's URL can pause, skip, seek and change the volume without signing in (but not queue tracks or see anything else). It is stored in the kiosk's systemd unit on the host, which any local user can read: keep it secret, and change it if it leaks.

## Disclaimer

Spotosh does not host or distribute any audio. It plays whatever `yt-dlp` resolves from YouTube. Make sure your use complies with the terms of the services involved and with the laws that apply to you.
