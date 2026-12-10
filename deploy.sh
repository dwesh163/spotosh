#!/usr/bin/env bash
# Deploys spotosh to the Raspberry Pi: tunes the host, uploads the compose file and the .env,
# pulls the images CI built for the versions in web/package.json and server/package.json,
# restarts the stack and checks that it answers.
#
# Run ./deploy.sh --help for the options. Push the [version] commit and wait for the pipeline
# (.github/workflows/build.yml) before deploying: the images only exist once CI has pushed them.
set -Eeuo pipefail

# ── settings ──────────────────────────────────────────────────────────────────────────────────
HOST="${DEPLOY_HOST:-root@mb827ebfe0935.dyn.epfl.ch}"
DIR="${DEPLOY_DIR:-/srv/spotosh}"
ENV_FILE="${ENV_FILE:-.env.production}"
IMAGE_PREFIX="${IMAGE_PREFIX:-ghcr.io/dwesh163/spotosh}"
APP_URL="${APP_URL:-http://localhost:3000}"   # as seen from the host itself
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-240}"        # seconds; the Pi is slow to start Next.js
KIOSK_URL_GIVEN="${KIOSK_URL:+yes}"
KIOSK_URL="${KIOSK_URL:-http://localhost:3000/display?lite=1}"  # shown on the Pi's screen (lite: no CPU-drawn effects)
REQUIRED_ENV=(AUTH_URL AUTH_SECRET AUTH_GITHUB_ID AUTH_GITHUB_SECRET)

# ── output ────────────────────────────────────────────────────────────────────────────────────
# Colors only on a terminal, never when NO_COLOR is set (https://no-color.org) or TERM is dumb.
if [[ -t 1 && -z "${NO_COLOR-}" && "${TERM-}" != dumb ]]; then
  BOLD=$'\e[1m' DIM=$'\e[2m' RED=$'\e[31m' GREEN=$'\e[32m' YELLOW=$'\e[33m' BLUE=$'\e[34m' RESET=$'\e[0m'
  COLOR=1
else
  BOLD='' DIM='' RED='' GREEN='' YELLOW='' BLUE='' RESET=''
  COLOR=0
fi
step() { printf '\n%s==>%s %s%s%s\n' "$BLUE" "$RESET" "$BOLD" "$*" "$RESET"; }
info() { printf '    %s\n' "$*"; }
ok()   { printf '    %s✓%s %s\n' "$GREEN" "$RESET" "$*"; }
warn() { printf '    %s!%s %s\n' "$YELLOW" "$RESET" "$*" >&2; }
die()  { printf '\n%s✗ %s%s\n' "$RED" "$*" "$RESET" >&2; exit 1; }
trap 'die "unexpected failure (exit $?) at line $LINENO: $BASH_COMMAND"' ERR

usage() {
  cat <<EOF
${BOLD}Usage:${RESET} $0 [options]

  --dry-run      run the local checks and show what would be sent, without touching the host
  --skip-setup   do not tune the host (packages, swap, services, boot config)
  --reboot       reboot the host at the end if a boot setting changed
  --no-kiosk     do not show the app on the Pi's screen (and stop the kiosk if it runs)
  -h, --help     show this help

${BOLD}Environment:${RESET}
  DEPLOY_HOST     ssh target          (${HOST})
  DEPLOY_DIR      directory on host   (${DIR})
  ENV_FILE        local env file      (${ENV_FILE}), replaces the host's .env when present
  HEALTH_TIMEOUT  seconds to wait for the stack to answer (${HEALTH_TIMEOUT})
  IMAGE_PREFIX    registry and path of the web and server images (${IMAGE_PREFIX})
  KIOSK_URL       page shown on the screen (${KIOSK_URL}, plus &key=DISPLAY_KEY when set)
EOF
}

DRY_RUN=false SETUP=true REBOOT=false KIOSK=true
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --skip-setup) SETUP=false ;;
    --reboot) REBOOT=true ;;
    --no-kiosk) KIOSK=false ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $arg" ;;
  esac
done

cd "$(dirname "$0")"
STARTED_AT=$SECONDS

# ── local checks ──────────────────────────────────────────────────────────────────────────────
step "Local checks"

for tool in jq ssh curl awk sed cmp diff; do
  command -v "$tool" >/dev/null || die "missing local tool: $tool"
done
for file in docker-compose.yml web/package.json server/package.json; do
  [[ -f "$file" ]] || die "missing file: $file"
done
ok "tools and files present"

version_of() { jq -er .version "$1/package.json" 2>/dev/null || die "no version in $1/package.json"; }
WEB_VERSION="$(version_of web)"
SERVER_VERSION="$(version_of server)"
ok "versions: web ${BOLD}${WEB_VERSION}${RESET}, server ${BOLD}${SERVER_VERSION}${RESET}"

if [[ -n "$(git status --porcelain -- web server docker-compose.yml 2>/dev/null)" ]]; then
  warn "uncommitted changes in web/, server/ or docker-compose.yml: they are not in the images"
fi

# The env file must define every required variable with a non-placeholder value.
if [[ -f "$ENV_FILE" ]]; then
  [[ "$(stat -c %a "$ENV_FILE" 2>/dev/null || echo 600)" =~ ^[0-7]00$ ]] \
    || warn "${ENV_FILE} is readable by other users: chmod 600 ${ENV_FILE}"
  for name in "${REQUIRED_ENV[@]}"; do
    value="$(sed -n "s/^${name}=//p" "$ENV_FILE" | tail -1)"
    [[ -n "$value" ]] || die "${ENV_FILE}: ${name} is missing or empty"
    [[ "$value" != *your-* && "$value" != *placeholder* ]] || die "${ENV_FILE}: ${name} is still a placeholder"
  done
  [[ "$(sed -n 's/^AUTH_URL=//p' "$ENV_FILE")" =~ ^https?:// ]] || die "${ENV_FILE}: AUTH_URL must start with http:// or https://"
  ok "${ENV_FILE} defines ${REQUIRED_ENV[*]}"
else
  warn "no ${ENV_FILE}: the host's .env is left as it is"
fi

# DISPLAY_KEY lets the kiosk's screen control playback without a session: it goes in its URL,
# last, so that `${KIOSK_URL%%&key=*}` shows the URL without it.
DISPLAY_KEY="$([[ -f "$ENV_FILE" ]] && sed -n 's/^DISPLAY_KEY=//p' "$ENV_FILE" | tail -1 || true)"
if [[ -n "$DISPLAY_KEY" ]]; then
  [[ "$DISPLAY_KEY" =~ ^[A-Za-z0-9_-]{32,}$ ]] \
    || die "${ENV_FILE}: DISPLAY_KEY must be 32+ letters, digits, - or _ (openssl rand -hex 32)"
  if [[ -z "$KIOSK_URL_GIVEN" ]]; then
    KIOSK_URL+="&key=${DISPLAY_KEY}"
    ok "kiosk: controls on the screen (DISPLAY_KEY)"
  fi
else
  info "no DISPLAY_KEY: the kiosk's screen shows no controls"
fi

# Each image must exist in the registry, or the host would pull nothing and keep the old stack.
# Anonymous token: works for public packages; anything else is reported, not fatal.
registry="${IMAGE_PREFIX%%/*}"
repo="${IMAGE_PREFIX#*/}"
image_exists() { # service tag -> 0 exists, 1 missing, 2 cannot tell
  local token code
  token="$(curl -fsS --max-time 10 "https://${registry}/token?scope=repository:${repo}/$1:pull" 2>/dev/null | jq -r '.token // empty')" || return 2
  [[ -n "$token" ]] || return 2
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -I \
    -H "Authorization: Bearer ${token}" \
    -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' \
    "https://${registry}/v2/${repo}/$1/manifests/$2")"
  case "$code" in 200) return 0 ;; 404) return 1 ;; *) return 2 ;; esac
}
for pair in "web:${WEB_VERSION}" "server:${SERVER_VERSION}"; do
  service="${pair%%:*}" tag="${pair#*:}"
  if image_exists "$service" "$tag"; then
    ok "${IMAGE_PREFIX}/${service}:${tag} is published"
  else
    case $? in
      1) die "${IMAGE_PREFIX}/${service}:${tag} does not exist yet: push the [version] commit and wait for CI" ;;
      *) warn "could not check ${IMAGE_PREFIX}/${service}:${tag} in the registry" ;;
    esac
  fi
done

# ── what gets sent ────────────────────────────────────────────────────────────────────────────
# The local compose file has `build:` blocks for local development. The host has no sources to
# build from, so they are dropped, and each image points at IMAGE_PREFIX, pinned to the local version.
render_compose() {
  awk '
    skipping && match($0, /^ */) && RLENGTH > indent { next }
    { skipping = 0 }
    /^ +build:/ { match($0, /^ */); indent = RLENGTH; skipping = 1; next }
    { print }
  ' docker-compose.yml | sed -E \
    -e "s|^([[:space:]]+image:[[:space:]]*)[^[:space:]\"']+/web:[^[:space:]\"']+|\1${IMAGE_PREFIX}/web:${WEB_VERSION}|" \
    -e "s|^([[:space:]]+image:[[:space:]]*)[^[:space:]\"']+/server:[^[:space:]\"']+|\1${IMAGE_PREFIX}/server:${SERVER_VERSION}|"
}

# Host tuning, run as root on the host. Idempotent: every step checks before it changes anything.
# The host is a Raspberry Pi 3 (1 GB of RAM, SD card) with a screen: the goal is that memory
# pressure slows it down instead of freezing it, and that it writes to the card as little as
# possible. A boot setting that changes leaves /run/spotosh-reboot-needed (gone at reboot).
HOST_SETUP=$(cat <<'SETUP'
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive
if [[ "${COLOR:-0}" == 1 ]]; then G=$'\e[32m' Y=$'\e[33m' D=$'\e[2m' R=$'\e[0m'; else G='' Y='' D='' R=''; fi
item()    { printf '    %s%-22s%s' "$D" "$1" "$R"; }
same()    { printf '%sunchanged%s\n' "$D" "$R"; }
done_()   { printf '%s%s%s\n' "$G" "$1" "$R"; }
note()    { printf '%s%s%s\n' "$Y" "$1" "$R"; }
reboot_needed() { touch /run/spotosh-reboot-needed; }
trap 'echo; echo "host setup failed at line $LINENO: $BASH_COMMAND" >&2' ERR

APT=(apt-get -qq -o DPkg::Lock::Timeout=900)

# Writes stdin to $1; returns 0 only when the content changed.
put() {
  local tmp; tmp="$(mktemp)"; cat > "$tmp"
  if [[ -f "$1" ]] && cmp -s "$tmp" "$1"; then rm -f "$tmp"; return 1; fi
  mkdir -p "$(dirname "$1")"; install -m 644 "$tmp" "$1"; rm -f "$tmp"
}

item docker
if command -v docker >/dev/null; then
  same
else
  curl -fsSL https://get.docker.com | sh >/dev/null && done_ "installed $(docker --version)"
fi

item packages
missing=()
for pkg in systemd-zram-generator earlyoom; do dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg"); done
if ((${#missing[@]})); then
  "${APT[@]}" update && "${APT[@]}" install -y --no-install-recommends "${missing[@]}" >/dev/null
  done_ "installed ${missing[*]}"
else
  same
fi

# Compressed swap in RAM: no SD card writes, and about 2-3x more room before memory runs out.
# lz4 rather than zstd: a bit less compression, much less CPU, so audio does not stutter.
item "zram swap"
if put /etc/systemd/zram-generator.conf <<'EOF'
[zram0]
zram-size = ram
compression-algorithm = lz4
swap-priority = 100
EOF
then
  systemctl daemon-reload
  # The setup service only formats the device; the swap unit keeps it and swaps on it.
  systemctl stop dev-zram0.swap 2>/dev/null || true
  if systemctl restart systemd-zram-setup@zram0.service && systemctl start dev-zram0.swap; then
    done_ "configured"
  else
    note "configured, active after a reboot"; reboot_needed
  fi
elif ! swapon --show=NAME --noheadings | grep -q zram; then
  systemctl start dev-zram0.swap && done_ "started" || { note "active after a reboot"; reboot_needed; }
else
  same
fi

item "swap tuning"
if put /etc/sysctl.d/90-spotosh.conf <<'EOF'
# zram is cheap: swap to it before dropping program code that would be re-read from the SD card.
vm.swappiness = 100
# zram has no seek cost: read one page at a time.
vm.page-cluster = 0
EOF
then sysctl -q --system && done_ "applied"; else same; fi

# A swap file on the SD card (DietPi makes one) only adds card writes once zram is there, and it
# hides memory pressure from earlyoom until the card is thrashing.
item "SD card swap"
if swapon --show=NAME --noheadings | grep -q zram && swapon --show=NAME --noheadings | grep -qv zram; then
  if [[ -x /boot/dietpi/func/dietpi-set_swapfile ]]; then
    /boot/dietpi/func/dietpi-set_swapfile 0 >/dev/null && done_ "turned off"
  else
    note "still on: $(swapon --show=NAME --noheadings | grep -v zram | tr '\n' ' ')"
  fi
else
  same
fi

# Kills the biggest process before the kernel freezes. yt-dlp goes first (the server retries
# it); the system daemons are spared.
item earlyoom
if put /etc/default/earlyoom <<'EOF'
EARLYOOM_ARGS="-m 5 -s 10 -r 0 --prefer (^|/)(yt-dlp|python3)$ --avoid (^|/)(systemd|sshd|sshd-session|dockerd|containerd|containerd-shim-runc-v2)$"
EOF
then systemctl restart earlyoom && done_ "configured"; else same; fi
systemctl enable --now earlyoom >/dev/null 2>&1

# No desktop, display manager or Chromium: the only thing on the screen is the cog kiosk below.
item "no desktop"
if [[ "$(cat /boot/dietpi/.dietpi-autostart_index 2>/dev/null || echo 0)" != 0 ]]; then
  /boot/dietpi/dietpi-autostart 0 >/dev/null && done_ "autostart set to console"; reboot_needed
elif [[ "$(systemctl get-default)" == graphical.target ]]; then
  systemctl set-default multi-user.target >/dev/null && done_ "boots to the console"; reboot_needed
else
  same
fi

# Services an audio box does not need, each of them holding RAM.
item "unused services"
masked=()
for unit in snapd.service snapd.socket snapd.seeded.service ModemManager.service packagekit.service \
            multipathd.service multipathd.socket lightdm.service; do
  if systemctl cat "$unit" >/dev/null 2>&1 && [[ "$(systemctl is-enabled "$unit" 2>/dev/null)" != masked ]]; then
    systemctl disable --now "$unit" >/dev/null 2>&1 || true
    systemctl mask "$unit" >/dev/null 2>&1 && masked+=("${unit%.service}")
  fi
done
if ((${#masked[@]})); then done_ "masked ${masked[*]}"; else same; fi

# Automatic updates stay on, at night, and not all at once right after a boot.
item "apt timers"
changed=false
put /etc/systemd/system/apt-daily.timer.d/spotosh.conf <<'EOF' && changed=true
[Timer]
OnCalendar=
OnCalendar=*-*-* 03:00
RandomizedDelaySec=30m
Persistent=false
EOF
put /etc/systemd/system/apt-daily-upgrade.timer.d/spotosh.conf <<'EOF' && changed=true
[Timer]
OnCalendar=
OnCalendar=*-*-* 04:00
RandomizedDelaySec=30m
Persistent=false
EOF
if $changed; then
  systemctl daemon-reload
  for timer in apt-daily.timer apt-daily-upgrade.timer; do
    # DietPi masks them and checks for updates itself: nothing to restart then.
    [[ "$(systemctl is-enabled "$timer" 2>/dev/null)" == masked ]] || systemctl restart "$timer"
  done
  done_ "moved to the night"
else
  same
fi

# The journal stays on disk (it explains a freeze after the reboot), but capped and flushed less.
item journald
if put /etc/systemd/journald.conf.d/spotosh.conf <<'EOF'
[Journal]
SystemMaxUse=64M
SyncIntervalSec=5m
EOF
then systemctl restart systemd-journald && done_ "capped"; else same; fi

# The GPU only needs memory for the firmware, 32 MB instead of the default 76: with the KMS
# driver, the screen and the kiosk draw from CMA, not from this. Not 16: that switches to the
# cut-down firmware, which has no KMS driver, hence no screen for the kiosk and no HDMI audio.
# gpu_mem_<ram size>= lines win over gpu_mem=, so they go too.
item "gpu memory"
CONFIG=/boot/firmware/config.txt
if [[ -f "$CONFIG" ]] && { ! grep -qE '^gpu_mem=32$' "$CONFIG" || grep -qE '^gpu_mem_[0-9]+=' "$CONFIG"; }; then
  sed -i -E '/^gpu_mem(_[0-9]+)?=/d' "$CONFIG"
  printf '\n[all]\ngpu_mem=32\n' >> "$CONFIG"
  note "set to 32 MB, after a reboot"; reboot_needed
else
  same
fi

# The Raspberry Pi firmware boots the kernel with cgroup_disable=memory: Docker then ignores the
# mem_limit of each service. These two flags turn the memory controller back on.
item "memory cgroup"
CMDLINE=/boot/firmware/cmdline.txt
if [[ -f "$CMDLINE" ]] && ! grep -q 'cgroup_enable=memory' "$CMDLINE"; then
  sed -i '1s/$/ cgroup_enable=memory cgroup_memory=1/' "$CMDLINE"
  note "enabled, after a reboot"; reboot_needed
else
  same
fi

# A flight recorder: every 10 s, one line of load, memory, swap, temperature, throttling and the
# biggest processes, on the SD card (DietPi keeps /var/log in RAM, so a crash or a power cut
# otherwise leaves nothing to look at). About 2 MB a day, rotated at 8 MB.
# Read it with: tail -n 60 /var/lib/spotosh-monitor/metrics.log
item recorder
if put /usr/local/bin/spotosh-recorder <<'EOF'
#!/bin/sh
dir=/var/lib/spotosh-monitor; log="$dir/metrics.log"; mkdir -p "$dir"
echo "$(date '+%F %T') boot $(uname -r) $(cat /proc/cmdline | grep -o 'cgroup_enable=memory')" >> "$log"
while :; do
  m() { awk -v k="$1" '$1==k":"{print int($2/1024)}' /proc/meminfo; }
  read -r l1 l5 _ _ _ < /proc/loadavg
  thr=$(vcgencmd get_throttled 2>/dev/null | cut -d= -f2)
  printf '%s load=%s/%s avail=%s swap=%s temp=%s thr=%s rss=%s cpu=%s\n' "$(date '+%F %T')" "$l1" "$l5" \
    "$(m MemAvailable)" "$(( $(m SwapTotal) - $(m SwapFree) ))" "$(( $(cat /sys/class/thermal/thermal_zone0/temp) / 1000 ))" \
    "${thr:-na}" \
    "$(ps -eo rss,comm --sort=-rss --no-headers | head -3 | awk '{printf "%s:%dM,", $2, $1/1024}')" \
    "$(ps -eo pcpu,comm --sort=-pcpu --no-headers | head -3 | awk '{printf "%s:%s%%,", $2, $1}')" >> "$log"
  [ "$(stat -c %s "$log")" -gt 8388608 ] && mv "$log" "$log.1"
  sleep 10
done
EOF
then chmod 755 /usr/local/bin/spotosh-recorder; rec_changed=true; else rec_changed=false; fi
if put /etc/systemd/system/spotosh-recorder.service <<'EOF'
[Unit]
Description=spotosh flight recorder (/var/lib/spotosh-monitor/metrics.log)
[Service]
ExecStart=/usr/local/bin/spotosh-recorder
Restart=always
Nice=10
OOMScoreAdjust=-500
[Install]
WantedBy=multi-user.target
EOF
then rec_changed=true; fi
if $rec_changed; then
  systemctl daemon-reload && systemctl enable spotosh-recorder.service >/dev/null 2>&1
  systemctl restart spotosh-recorder.service && done_ "every 10 s in /var/lib/spotosh-monitor"
else
  same
fi

# The screen shows the app in cog, a WPE WebKit browser made for kiosks: it draws straight to the
# screen through DRM/KMS, with no X server, compositor or desktop, in a fraction of Chromium's
# memory. It waits for the app before starting, comes back if it crashes, and is the first thing
# killed when memory runs out, before the app itself.
item kiosk
if [[ "${KIOSK:-true}" == true ]]; then
  # libgles2: WebKit's renderer dlopen()s libGLESv2 and crashes without it; no package depends on it.
  kiosk_missing=()
  for pkg in cog libgles2; do dpkg -s "$pkg" >/dev/null 2>&1 || kiosk_missing+=("$pkg"); done
  if ((${#kiosk_missing[@]})); then
    "${APT[@]}" update && "${APT[@]}" install -y --no-install-recommends "${kiosk_missing[@]}" >/dev/null
    systemctl restart --no-block spotosh-kiosk.service 2>/dev/null || true
  fi
  if put /etc/systemd/system/spotosh-kiosk.service <<EOF
[Unit]
Description=spotosh kiosk: ${KIOSK_URL%%&key=*} on the screen
After=docker.service network-online.target systemd-user-sessions.service
Wants=network-online.target
Conflicts=getty@tty1.service

[Service]
# Waits for a screen to be plugged in (cog cannot start without one), then for the app.
ExecStartPre=/bin/sh -c 'until grep -qx connected /sys/class/drm/card*-HDMI-*/status 2>/dev/null; do sleep 10; done'
ExecStartPre=/bin/sh -c 'until curl -fs -o /dev/null --max-time 5 "${KIOSK_URL}"; do sleep 5; done'
ExecStart=/usr/bin/cog --platform=drm ${KIOSK_URL}
TimeoutStartSec=infinity
# Somewhere writable for the font cache (otherwise rebuilt at every start).
CacheDirectory=spotosh-kiosk
Environment=XDG_CACHE_HOME=/var/cache/spotosh-kiosk
Restart=always
RestartSec=5
TTYPath=/dev/tty1
StandardInput=tty-force
StandardOutput=journal
StandardError=journal
OOMScoreAdjust=800
MemoryHigh=180M
MemoryMax=260M

[Install]
WantedBy=multi-user.target
EOF
  then
    systemctl daemon-reload
    systemctl enable spotosh-kiosk.service >/dev/null 2>&1
    if compgen -G '/dev/dri/card*' >/dev/null; then
      systemctl restart --no-block spotosh-kiosk.service && done_ "cog on ${KIOSK_URL%%&key=*}"
    else
      note "cog on ${KIOSK_URL%%&key=*}, after a reboot (no KMS screen yet)"; reboot_needed
    fi
  elif ! systemctl is-enabled spotosh-kiosk.service >/dev/null 2>&1; then
    systemctl enable spotosh-kiosk.service >/dev/null 2>&1 && done_ "enabled"
  else
    same
  fi
elif [[ -f /etc/systemd/system/spotosh-kiosk.service ]]; then
  systemctl disable --now spotosh-kiosk.service >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/spotosh-kiosk.service && systemctl daemon-reload
  done_ "removed"
else
  same
fi
SETUP
)

if $DRY_RUN; then
  step "Dry run: nothing is sent"
  info "target: ${HOST}:${DIR}"
  if $SETUP; then
    info "host setup (as root):"
    grep -E '^item ' <<< "$HOST_SETUP" | sed -E 's/^item "?([^"]*)"?$/      - \1/'
  fi
  if $KIOSK; then info "kiosk: cog on ${KIOSK_URL%%&key=*}"; else info "kiosk: off"; fi
  info "compose file:"
  render_compose | grep -E 'image:|mem_limit:' | sed 's/^ */      /'
  if [[ -f "$ENV_FILE" ]]; then
    info "${ENV_FILE} -> ${DIR}/.env: $(grep -cE '^[A-Z_]+=' "$ENV_FILE") variables (values hidden)"
  fi
  printf '\n%sdry run done in %ss%s\n' "$GREEN" "$((SECONDS - STARTED_AT))" "$RESET"
  exit 0
fi

# ── host ──────────────────────────────────────────────────────────────────────────────────────
step "Connecting to ${HOST}"

# One SSH connection for every command below: a single password or key prompt.
CONTROL="$(mktemp -u "${TMPDIR:-/tmp}/deploy-ssh.XXXXXX")"
SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=${CONTROL}" -o ControlPersist=120 -o ConnectTimeout=20
          -o ServerAliveInterval=15)
COMPOSE_FILE_LOCAL="$(mktemp)"
cleanup() {
  rm -f "$COMPOSE_FILE_LOCAL"
  ssh "${SSH_OPTS[@]}" -O exit "$HOST" 2>/dev/null || true
}
trap cleanup EXIT
remote() { ssh "${SSH_OPTS[@]}" "$HOST" "$@"; }
# Writes stdin to a root-owned file on the host (scp cannot go through sudo).
upload() { remote "sudo sh -c 'umask ${2:-022} && cat > $1'"; }

remote true 2>/dev/null || die "cannot reach ${HOST} over SSH (is the Pi on? try DEPLOY_HOST=root@<ip>)"
remote "sudo -n true" 2>/dev/null || die "sudo on ${HOST} asks for a password: deploy needs passwordless sudo or root"
read -r MODEL OS MEM < <(remote "printf '%s|%s|%s\n' \"\$(tr -d '\0' < /proc/device-tree/model 2>/dev/null || uname -m)\" \
  \"\$(. /etc/os-release && echo \$PRETTY_NAME)\" \"\$(free -m | awk '/^Mem:/{print \$2}') MB\"" | tr ' |' '_ ')
ok "$(tr _ ' ' <<< "$MODEL"), $(tr _ ' ' <<< "$OS"), $(tr _ ' ' <<< "$MEM") of RAM"

if $SETUP; then
  step "Host setup"
  remote "sudo COLOR=${COLOR} KIOSK=${KIOSK} KIOSK_URL='${KIOSK_URL}' bash -s" <<< "$HOST_SETUP" \
    || die "host setup failed (see above)"
fi

step "Uploading configuration"
remote "sudo mkdir -p '${DIR}'"

render_compose > "$COMPOSE_FILE_LOCAL"
REMOTE_COMPOSE="$(remote "sudo cat '${DIR}/docker-compose.yml' 2>/dev/null" || true)"
if [[ "$REMOTE_COMPOSE" == "$(cat "$COMPOSE_FILE_LOCAL")" ]]; then
  ok "docker-compose.yml unchanged"
else
  upload "${DIR}/docker-compose.yml" < "$COMPOSE_FILE_LOCAL"
  if [[ -z "$REMOTE_COMPOSE" ]]; then
    ok "docker-compose.yml uploaded (new)"
  else
    ok "docker-compose.yml updated:"
    diff <(printf '%s\n' "$REMOTE_COMPOSE") "$COMPOSE_FILE_LOCAL" | grep -E '^[<>]' \
      | sed -E "s/^</      ${RED}-/; s/^>/      ${GREEN}+/; s/$/${RESET}/" || true
  fi
fi

if [[ -f "$ENV_FILE" ]]; then
  if remote "sudo cat '${DIR}/.env' 2>/dev/null" | cmp -s - "$ENV_FILE"; then
    ok ".env unchanged"
  else
    upload "${DIR}/.env" 077 < "$ENV_FILE"
    ok ".env updated from ${ENV_FILE} (root only)"
  fi
elif remote "sudo test -f '${DIR}/.env'"; then
  ok ".env kept as it is on the host"
else
  die "no ${DIR}/.env on the host and no local ${ENV_FILE}: the stack needs ${REQUIRED_ENV[*]}"
fi

# The compose file mounts the PulseAudio socket and cookie of the SSH user: keep that user's HOME
# and XDG_RUNTIME_DIR through sudo.
COMPOSE="cd '${DIR}' && sudo env HOME=\"\$HOME\" XDG_RUNTIME_DIR=\"/run/user/\$(id -u)\" COMPOSE_PARALLEL_LIMIT=1 docker compose"

step "Pulling images"
# One image at a time, so the SD card is not hammered by parallel layer extraction.
remote "${COMPOSE} pull --quiet" || die "docker compose pull failed"
ok "web ${WEB_VERSION} and server ${SERVER_VERSION} pulled"

step "Starting the stack"
remote "${COMPOSE} up -d --remove-orphans --quiet-pull" 2>&1 | sed "s/^/    ${DIM}/; s/$/${RESET}/"

# A container created while the kernel had no memory cgroup (before the reboot that enables it)
# keeps no limit at all, and compose sees no change to apply: recreate it once the kernel can.
if remote "grep -qw memory /sys/fs/cgroup/cgroup.controllers" \
   && remote "${COMPOSE} ps -q | xargs -r sudo docker inspect -f '{{.HostConfig.Memory}}'" | grep -qx 0; then
  info "containers created without their memory limit: recreating them"
  remote "${COMPOSE} up -d --force-recreate --quiet-pull" 2>&1 | sed "s/^/    ${DIM}/; s/$/${RESET}/"
fi

# ── verification ──────────────────────────────────────────────────────────────────────────────
step "Verifying"

# Every container running the expected image, healthy when it has a health check, and the web
# app answering over HTTP from the host itself.
deadline=$((SECONDS + HEALTH_TIMEOUT))
while :; do
  # `|` separated: Health is empty for a service without a health check.
  status="$(remote "${COMPOSE} ps --all --format '{{.Service}}|{{.State}}|{{.Health}}|{{.Image}}'" 2>/dev/null || true)"
  http="$(remote "curl -s -o /dev/null -w '%{http_code}' --max-time 5 '${APP_URL}/display' || true" 2>/dev/null || true)"
  http="${http:-000}"
  bad="$(awk -F'|' '$2 != "running" || ($3 != "" && $3 != "healthy")' <<< "$status")"
  [[ -z "$bad" && -n "$status" && "$http" == 200 ]] && break
  if ((SECONDS >= deadline)); then
    warn "containers:"; tr '|' ' ' <<< "$status" | sed 's/^/      /' >&2
    warn "GET ${APP_URL}/display -> ${http}"
    warn "last logs:"
    remote "${COMPOSE} logs --tail 15 --no-color" 2>&1 | sed 's/^/      /' >&2 || true
    die "the stack did not become healthy within ${HEALTH_TIMEOUT}s"
  fi
  printf '\r    %swaiting for the stack… %ss (http %s)%s ' "$DIM" "$((deadline - SECONDS))" "$http" "$RESET"
  sleep 5
done
printf '\r\033[K'
while IFS='|' read -r service state health image; do
  expected="${IMAGE_PREFIX}/${service}:$([[ "$service" == web ]] && echo "$WEB_VERSION" || echo "$SERVER_VERSION")"
  [[ "$image" == "$expected" ]] || die "${service} runs ${image}, expected ${expected}"
  ok "${service}: ${state}${health:+, $health} (${image##*/})"
done <<< "$status"
ok "GET ${APP_URL}/display -> 200"

if $KIOSK; then
  case "$(remote "systemctl is-active spotosh-kiosk.service" 2>/dev/null || true)" in
    active) ok "kiosk: cog showing ${KIOSK_URL%%&key=*}" ;;
    activating) ok "kiosk: starting" ;;
    *) warn "kiosk not running yet (it starts after a reboot if the screen driver is not loaded)" ;;
  esac
fi

remote "sudo docker image prune -f >/dev/null" || true

step "Host state"
remote "free -m | awk '/^Mem:/{printf \"    memory   %s / %s MB used\\n\", \$3, \$2} /^Swap:/{printf \"    swap     %s / %s MB used\\n\", \$3, \$2}'
        df -h / | awk 'NR==2{printf \"    disk     %s / %s used (%s)\\n\", \$3, \$2, \$5}'
        sudo docker stats --no-stream --format '    {{.Name}}  {{.MemUsage}}  cpu {{.CPUPerc}}'"

if remote "test -f /run/spotosh-reboot-needed"; then
  if $REBOOT; then
    step "Rebooting ${HOST}"
    remote "sudo systemctl reboot" || true
    ok "reboot requested: the stack comes back on its own (restart: unless-stopped)"
  else
    printf '\n%s! a boot setting changed: reboot the host (ssh %s sudo reboot, or rerun with --reboot)%s\n' \
      "$YELLOW" "$HOST" "$RESET"
  fi
fi

printf '\n%s%s✓ deployed web %s and server %s in %ss%s\n' \
  "$GREEN" "$BOLD" "$WEB_VERSION" "$SERVER_VERSION" "$((SECONDS - STARTED_AT))" "$RESET"
