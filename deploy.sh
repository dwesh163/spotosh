#!/usr/bin/env bash
# Deploys the images CI built for the versions in web/package.json and server/package.json.
#
#   ./deploy.sh               tune the host, upload docker-compose.yml pinned to the local versions, restart
#   ./deploy.sh --skip-setup  same, without the host tuning step
#   ./deploy.sh --dry-run     show what would happen, without touching the host
#
# The host runs prebuilt images from GHCR (built by .github/workflows/build.yml when a version is
# bumped on main), so push the [version] commit and wait for the pipeline before deploying.
# The remote .env (secrets) is replaced by the local .env.production when that file exists
# (it is gitignored), and left alone otherwise.
set -euo pipefail

ENV_FILE="${ENV_FILE:-.env.production}"
HOST="${DEPLOY_HOST:-root@mb827ebfe0935.dyn.epfl.ch}"
DIR="${DEPLOY_DIR:-/srv/spotosh}"
IMAGE_PREFIX="${IMAGE_PREFIX:-ghcr.io/dwesh163/spotosh}"

DRY_RUN=false
SETUP=true
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --skip-setup) SETUP=false ;;
    *) echo "usage: $0 [--dry-run] [--skip-setup]" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")"

# The screen of the host shows /display (public, no sign-in) in a Chromium kiosk.
KIOSK_URL="${KIOSK_URL:-http://localhost:3000/display}"

version_of() {
  jq -er .version "$1/package.json" || { echo "no version in $1/package.json" >&2; exit 1; }
}
WEB_VERSION="$(version_of web)"
SERVER_VERSION="$(version_of server)"
echo "web ${WEB_VERSION}, server ${SERVER_VERSION} -> ${HOST}:${DIR}"

# Points the image tag of each service at the local version, in the file given on stdin.
pin_versions() {
  sed -E \
    -e "s|(${IMAGE_PREFIX}/web:)[^[:space:]\"']+|\1${WEB_VERSION}|" \
    -e "s|(${IMAGE_PREFIX}/server:)[^[:space:]\"']+|\1${SERVER_VERSION}|"
}

# The local compose file also has `build:` blocks for local development. The host has no sources
# to build from, so drop them from the copy that gets uploaded.
without_build() {
  awk '
    skipping && match($0, /^ */) && RLENGTH > indent { next }
    { skipping = 0 }
    /^ +build:/ { match($0, /^ */); indent = RLENGTH; skipping = 1; next }
    { print }
  '
}

# Host tuning, run as root on the host. Idempotent: every step checks before it changes anything.
# The host is a Raspberry Pi 3 (1 GB of RAM, SD card): the goal is that memory pressure slows it
# down instead of freezing it, and that it writes to the SD card as little as possible.
HOST_SETUP=$(cat <<'SETUP'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
APT=(apt-get -qq -o DPkg::Lock::Timeout=900)
REBOOT_NEEDED=false

# Writes stdin to $1 and returns 0 only when the content changed.
put() {
  local tmp; tmp="$(mktemp)"; cat > "$tmp"
  if [[ -f "$1" ]] && cmp -s "$tmp" "$1"; then rm -f "$tmp"; return 1; fi
  mkdir -p "$(dirname "$1")"; install -m 644 "$tmp" "$1"; rm -f "$tmp"; echo "  updated $1"
}

echo "- docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi

echo "- packages (zram, earlyoom)"
missing=()
for pkg in systemd-zram-generator earlyoom; do
  dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg")
done
if ((${#missing[@]})); then
  "${APT[@]}" update
  "${APT[@]}" install -y --no-install-recommends "${missing[@]}"
fi

# Compressed swap in RAM: no SD card writes, and about 2-3x more room before memory runs out.
# lz4 rather than zstd: a bit less compression, much less CPU, so audio does not stutter.
echo "- zram swap"
if put /etc/systemd/zram-generator.conf <<'EOF'
[zram0]
zram-size = ram
compression-algorithm = lz4
swap-priority = 100
EOF
then
  systemctl daemon-reload
  # The device is set up by the setup service but only kept, and swapped on, by the swap unit:
  # restarting the service alone formats it and tears it down again.
  systemctl stop dev-zram0.swap 2>/dev/null || true
  systemctl restart systemd-zram-setup@zram0.service && systemctl start dev-zram0.swap \
    || echo "  zram changes apply at the next boot"
elif ! swapon --show=NAME --noheadings | grep -q zram; then
  systemctl start dev-zram0.swap || echo "  zram starts at the next boot"
fi
if put /etc/sysctl.d/90-spotosh.conf <<'EOF'
# zram is cheap: swap to it before dropping program code that would be re-read from the SD card.
vm.swappiness = 100
# zram has no seek cost, so read one page at a time.
vm.page-cluster = 0
EOF
then
  sysctl -q --system
fi

# Kills the biggest process before the kernel freezes. yt-dlp is preferred (the server retries it);
# the system daemons are spared.
echo "- earlyoom"
if put /etc/default/earlyoom <<'EOF'
EARLYOOM_ARGS="-m 5 -s 10 -r 0 --prefer (^|/)(yt-dlp|python3)$ --avoid (^|/)(systemd|sshd|sshd-session|dockerd|containerd|containerd-shim-runc-v2)$"
EOF
then
  systemctl restart earlyoom
fi
systemctl enable --now earlyoom >/dev/null 2>&1

# Services an audio box does not need, each of them holding RAM.
echo "- unused services"
for unit in snapd.service snapd.socket snapd.seeded.service ModemManager.service packagekit.service \
            multipathd.service multipathd.socket; do
  if systemctl cat "$unit" >/dev/null 2>&1 && [[ "$(systemctl is-enabled "$unit" 2>/dev/null)" != masked ]]; then
    systemctl disable --now "$unit" >/dev/null 2>&1 || true
    systemctl mask "$unit" >/dev/null 2>&1 && echo "  masked $unit"
  fi
done

# Automatic updates stay on, but at night, and not all at once right after a boot.
echo "- apt timers at night"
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
fi

# DietPi puts a swap file on the SD card. With zram in place it only adds SD writes, and it
# hides memory pressure from earlyoom until the card is thrashing.
if [[ -x /boot/dietpi/func/dietpi-set_swapfile ]] \
   && swapon --show=NAME --noheadings | grep -q zram \
   && swapon --show=NAME --noheadings | grep -qv zram; then
  echo "- SD card swap file off"
  /boot/dietpi/func/dietpi-set_swapfile 0 >/dev/null
fi

# The journal stays on disk (it is what explains a freeze after the reboot), but capped, and
# flushed less often.
echo "- journald"
if put /etc/systemd/journald.conf.d/spotosh.conf <<'EOF'
[Journal]
SystemMaxUse=64M
SyncIntervalSec=5m
EOF
then
  systemctl restart systemd-journald
fi

# The GPU only needs enough memory for the firmware: 32 MB instead of the default 76. With the
# KMS driver, the display and Chromium draw from CMA, not from this. (Not 16: that switches to
# the cut-down firmware, which can break the KMS display and HDMI audio.)
# gpu_mem_<ram size>= lines win over gpu_mem=, so they go too.
echo "- gpu memory"
CONFIG=/boot/firmware/config.txt
if [[ -f "$CONFIG" ]] && { ! grep -qE '^gpu_mem=32$' "$CONFIG" || grep -qE '^gpu_mem_[0-9]+=' "$CONFIG"; }; then
  sed -i -E '/^gpu_mem(_[0-9]+)?=/d' "$CONFIG"
  printf '\n[all]\ngpu_mem=32\n' >> "$CONFIG"
  echo "  set gpu_mem=32 in $CONFIG"
  REBOOT_NEEDED=true
fi

# The Raspberry Pi firmware boots the kernel with cgroup_disable=memory: Docker then ignores the
# mem_limit of each service. These two flags turn the memory controller back on.
echo "- memory cgroup"
CMDLINE=/boot/firmware/cmdline.txt
if [[ -f "$CMDLINE" ]] && ! grep -q 'cgroup_enable=memory' "$CMDLINE"; then
  sed -i '1s/$/ cgroup_enable=memory cgroup_memory=1/' "$CMDLINE"
  echo "  enabled it in $CMDLINE"
  REBOOT_NEEDED=true
fi

# Chromium in kiosk mode on the screen, through DietPi's own autostart (index 11: Chromium
# without a desktop, started by root on tty1). The flags keep it to one renderer, no disk cache.
if [[ -x /boot/dietpi/dietpi-autostart ]] && command -v chromium >/dev/null; then
  echo "- chromium kiosk on ${KIOSK_URL}"
  if ! grep -qxF "SOFTWARE_CHROMIUM_AUTOSTART_URL=${KIOSK_URL}" /boot/dietpi.txt; then
    sed -i "s|^SOFTWARE_CHROMIUM_AUTOSTART_URL=.*|SOFTWARE_CHROMIUM_AUTOSTART_URL=${KIOSK_URL}|" /boot/dietpi.txt
    echo "  set the kiosk URL in /boot/dietpi.txt"
    REBOOT_NEEDED=true
  fi
  put /etc/chromium.d/spotosh <<'EOF' || true
# Low-memory kiosk on a 1 GB Raspberry Pi (written by spotosh's deploy.sh).
export CHROMIUM_FLAGS="$CHROMIUM_FLAGS --renderer-process-limit=1 --disk-cache-size=1 --no-first-run --noerrdialogs --disable-session-crashed-bubble --disable-features=Translate,MediaRouter,OptimizationHints --check-for-update-interval=31536000"
EOF
  if [[ "$(cat /boot/dietpi/.dietpi-autostart_index 2>/dev/null)" != 11 ]]; then
    /boot/dietpi/dietpi-autostart 11 >/dev/null
    echo "  kiosk enabled at boot"
    REBOOT_NEEDED=true
  fi
fi

if $REBOOT_NEEDED; then
  echo "NOTE: reboot the host to apply the boot changes above (sudo reboot)"
fi
SETUP
)

if $DRY_RUN; then
  if $SETUP; then
    echo "--- host setup that would run as root (KIOSK_URL=${KIOSK_URL}):"
    echo "$HOST_SETUP"
  fi
  echo "--- compose that would be uploaded:"
  without_build < docker-compose.yml | pin_versions
  if [[ -f "$ENV_FILE" ]]; then
    echo "--- ${ENV_FILE} would replace ${DIR}/.env (values hidden):"
    sed -E 's/=.+/=<set>/' "$ENV_FILE"
  else
    echo "--- no ${ENV_FILE}: ${DIR}/.env would be left alone"
  fi
  exit 0
fi

# One SSH connection for every command below: a single password or key prompt.
CONTROL="$(mktemp -u "${TMPDIR:-/tmp}/deploy-ssh.XXXXXX")"
SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=${CONTROL}" -o ControlPersist=60)
trap 'ssh "${SSH_OPTS[@]}" -O exit "$HOST" 2>/dev/null || true' EXIT
remote() { ssh "${SSH_OPTS[@]}" "$HOST" "$@"; }
# Writes stdin to a root-owned file on the host (scp cannot go through sudo).
upload() { remote "sudo sh -c 'umask ${2:-022} && cat > $1'"; }

if $SETUP; then
  echo "--- host setup"
  remote "sudo KIOSK_URL='${KIOSK_URL}' bash -s" <<< "$HOST_SETUP"
fi

remote "sudo mkdir -p '${DIR}'"

COMPOSE="$(mktemp)"
trap 'rm -f "$COMPOSE"; ssh "${SSH_OPTS[@]}" -O exit "$HOST" 2>/dev/null || true' EXIT
without_build < docker-compose.yml | pin_versions > "$COMPOSE"
if remote "cat '${DIR}/docker-compose.yml' 2>/dev/null" | cmp -s - "$COMPOSE"; then
  echo "docker-compose.yml already up to date on the host"
else
  echo "uploading docker-compose.yml"
  upload "${DIR}/docker-compose.yml" < "$COMPOSE"
fi

if [[ -f "$ENV_FILE" ]]; then
  echo "copying ${ENV_FILE} to ${DIR}/.env"
  upload "${DIR}/.env" 077 < "$ENV_FILE"
elif ! remote "sudo test -f '${DIR}/.env'"; then
  echo "warning: no ${DIR}/.env on the host. The stack needs AUTH_URL, AUTH_SECRET," >&2
  echo "         AUTH_GITHUB_ID and AUTH_GITHUB_SECRET (see README.md): put them in ${ENV_FILE}" >&2
fi

echo "--- images in ${DIR}/docker-compose.yml:"
remote "grep -nE 'image:' '${DIR}/docker-compose.yml'"

# The compose file mounts the PulseAudio socket and cookie of the SSH user: keep that user's HOME
# and XDG_RUNTIME_DIR through sudo. One image at a time, so the SD card is not hammered by parallel
# layer extraction; old images are removed afterwards to keep the card from filling up.
remote "cd '${DIR}' && sudo env HOME=\"\$HOME\" XDG_RUNTIME_DIR=\"/run/user/\$(id -u)\" COMPOSE_PARALLEL_LIMIT=1 \
  sh -c 'docker compose pull && docker compose up -d --remove-orphans && docker image prune -f >/dev/null && docker compose ps'"
echo "deployed web ${WEB_VERSION} and server ${SERVER_VERSION}"
