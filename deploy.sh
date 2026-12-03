#!/usr/bin/env bash
# Deploys the images CI built for the versions in web/package.json and server/package.json.
#
#   ./deploy.sh             pin the remote docker-compose.yml to the local versions and restart
#   ./deploy.sh --dry-run   show what would happen, without touching the host
#
# The host runs prebuilt images from GHCR (built by .github/workflows/build.yml when a version is
# bumped on main), so push the [version] commit and wait for the pipeline before deploying.
# The remote .env (secrets) is never touched by this script.
set -euo pipefail

HOST="${DEPLOY_HOST:-spotish@128.178.116.76}"
DIR="${DEPLOY_DIR:-/srv/spotosh}"
IMAGE_PREFIX="${IMAGE_PREFIX:-ghcr.io/dwesh163/spotosh}"

DRY_RUN=false
case "${1:-}" in
  "") ;;
  --dry-run) DRY_RUN=true ;;
  *) echo "usage: $0 [--dry-run]" >&2; exit 2 ;;
esac

cd "$(dirname "$0")"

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

if $DRY_RUN; then
  echo "--- compose that would be uploaded if the host has none:"
  without_build < docker-compose.yml | pin_versions
  exit 0
fi

# One SSH connection for every command below: a single password or key prompt.
CONTROL="$(mktemp -u "${TMPDIR:-/tmp}/deploy-ssh.XXXXXX")"
SSH_OPTS=(-o ControlMaster=auto -o "ControlPath=${CONTROL}" -o ControlPersist=60)
trap 'ssh "${SSH_OPTS[@]}" -O exit "$HOST" 2>/dev/null || true' EXIT
remote() { ssh "${SSH_OPTS[@]}" "$HOST" "$@"; }

remote "mkdir -p '${DIR}'"

if remote "test -f '${DIR}/docker-compose.yml'"; then
  echo "docker-compose.yml already on the host: updating the image versions"
  TMP="$(mktemp)"
  remote "cat '${DIR}/docker-compose.yml'" > "$TMP"
  pin_versions < "$TMP" > "${TMP}.pinned"
  if cmp -s "$TMP" "${TMP}.pinned"; then
    echo "versions already up to date"
  else
    scp "${SSH_OPTS[@]}" -q "${TMP}.pinned" "${HOST}:${DIR}/docker-compose.yml"
  fi
  rm -f "$TMP" "${TMP}.pinned"
else
  echo "no docker-compose.yml on the host: copying it"
  TMP="$(mktemp)"
  without_build < docker-compose.yml | pin_versions > "$TMP"
  scp "${SSH_OPTS[@]}" -q "$TMP" "${HOST}:${DIR}/docker-compose.yml"
  rm -f "$TMP"
fi

# A compose file that does not reference our images would "deploy" nothing: stop instead.
for service in web server; do
  if ! remote "grep -qF '${IMAGE_PREFIX}/${service}:' '${DIR}/docker-compose.yml'"; then
    echo "error: ${DIR}/docker-compose.yml has no '${IMAGE_PREFIX}/${service}:<tag>' image line" >&2
    echo "       add one (or delete the file and run this script again to copy a fresh one)" >&2
    exit 1
  fi
done

if ! remote "test -f '${DIR}/.env'"; then
  echo "warning: no ${DIR}/.env on the host. The stack needs AUTH_URL, AUTH_SECRET," >&2
  echo "         AUTH_GITHUB_ID, AUTH_GITHUB_SECRET and LASTFM_API_KEY (see README.md)" >&2
fi

echo "--- images in ${DIR}/docker-compose.yml:"
remote "grep -nE 'image:' '${DIR}/docker-compose.yml'"

remote "cd '${DIR}' && docker compose pull && docker compose up -d --remove-orphans && docker compose ps"
echo "deployed web ${WEB_VERSION} and server ${SERVER_VERSION}"
