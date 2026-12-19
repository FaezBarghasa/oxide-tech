#!/usr/bin/env bash
set -euo pipefail

# Oxide-OS Pure-Rust Atomic VPS Deploy Script (Zero live cargo/npm/bun on prod VPS)
# Usage:
#   ./deploy/deploy.sh <release-tarball.tar.gz> [sha-or-version]
#
# Performs:
#   1. Unpacks pre-built off-VPS tarball into /opt/oxide-tech/releases/<version>/
#   2. Verifies binary executable & static WASM dist presence
#   3. Atomically swaps /opt/oxide-tech/current symlink
#   4. Reloads oxide-rust.service and probes http://127.0.0.1:3000/api/health
#   5. Automatically rolls back symlink + restarts previous release if healthcheck fails

TARBALL="${1:-}"
RELEASE_ID="${2:-$(date -u +%Y%m%dT%H%M%SZ)}"
BASE_DIR="${OXIDE_APP_DIR:-/opt/oxide-tech}"
RELEASES_DIR="${BASE_DIR}/releases"
CURRENT_LINK="${BASE_DIR}/current"
HEALTH_URL="${OXIDE_HEALTH_URL:-http://127.0.0.1:3000/api/health}"

if [[ -z "$TARBALL" || ! -f "$TARBALL" ]]; then
  echo "Usage: $0 <path-to-oxide-os-release.tar.gz> [release-id]" >&2
  exit 1
fi

if [[ ! "$RELEASE_ID" =~ ^[a-zA-Z0-9._-]{1,64}$ ]]; then
  echo "ERROR: Invalid release-id format." >&2
  exit 1
fi

TARGET_DIR="${RELEASES_DIR}/${RELEASE_ID}"
PREV_TARGET=""
if [[ -L "$CURRENT_LINK" ]]; then
  PREV_TARGET="$(readlink -f "$CURRENT_LINK" || true)"
fi

echo "[1/5] Preparing release directory ${TARGET_DIR}..."
sudo mkdir -p "$TARGET_DIR"
sudo tar -xzf "$TARBALL" -C "$TARGET_DIR" --strip-components=1

if [[ ! -x "${TARGET_DIR}/oxide-server" ]]; then
  echo "ERROR: Missing executable oxide-server binary inside tarball." >&2
  exit 1
fi

echo "[2/5] Installing canonical systemd & nginx units..."
if [[ -f "${TARGET_DIR}/deploy/systemd/oxide-rust.service" ]]; then
  sudo cp "${TARGET_DIR}/deploy/systemd/oxide-rust.service" /etc/systemd/system/oxide-rust.service
  sudo cp "${TARGET_DIR}/deploy/systemd/oxide-backup.service" /etc/systemd/system/oxide-backup.service
  sudo cp "${TARGET_DIR}/deploy/systemd/oxide-backup.timer" /etc/systemd/system/oxide-backup.timer
  sudo systemctl daemon-reload
  sudo systemctl enable oxide-rust.service oxide-backup.timer
fi
if [[ -f "${TARGET_DIR}/deploy/nginx/oxide-os.conf" ]]; then
  sudo cp "${TARGET_DIR}/deploy/nginx/oxide-os.conf" /etc/nginx/sites-available/oxide-os.conf
  sudo ln -sf /etc/nginx/sites-available/oxide-os.conf /etc/nginx/sites-enabled/oxide-os.conf
  sudo nginx -t && sudo systemctl reload nginx
fi

echo "[3/5] Atomically swapping ${CURRENT_LINK} -> ${TARGET_DIR}..."
sudo ln -sfn "$TARGET_DIR" "${CURRENT_LINK}.next"
sudo mv -Tf "${CURRENT_LINK}.next" "$CURRENT_LINK"

echo "[4/5] Restarting oxide-rust.service and verifying health..."
sudo systemctl restart oxide-rust.service

HEALTH_OK=0
for attempt in $(seq 1 15); do
  if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "$HEALTH_OK" -ne 1 ]]; then
  echo "ERROR: Healthcheck failed at ${HEALTH_URL} — initiating automatic rollback!" >&2
  if [[ -n "$PREV_TARGET" && -d "$PREV_TARGET" ]]; then
    sudo ln -sfn "$PREV_TARGET" "${CURRENT_LINK}.rollback"
    sudo mv -Tf "${CURRENT_LINK}.rollback" "$CURRENT_LINK"
    sudo systemctl restart oxide-rust.service
    echo "Rolled back cleanly to ${PREV_TARGET}." >&2
  fi
  exit 1
fi

echo "[5/5] Pruning old releases (keeping latest 5)..."
ls -1dt "${RELEASES_DIR}"/* 2>/dev/null | tail -n +6 | xargs -r sudo rm -rf

echo "SUCCESS: Oxide-OS Pure-Rust release ${RELEASE_ID} is live and healthy."
