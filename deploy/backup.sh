#!/usr/bin/env bash
set -euo pipefail

# Oxide-OS SurrealDB Snapshot Backup & Optional Encrypted Offsite Sync
# Replaces legacy SQLite WAL and Redis snapshot scripts.
# Optional: configure BACKUP_ENCRYPTION_PASSPHRASE and BACKUP_REMOTE_TARGET in Admin Dashboard (System Control Center -> Backups) or .env for encrypted offsite sync.

APP_DIR="${OXIDE_APP_DIR:-/opt/oxide-tech}"
SURREAL_URL="${SURREALDB_URL:-surrealkv://$APP_DIR/data/oxide.surrealkv}"
SURREAL_NS="${SURREALDB_NS:-oxide}"
SURREAL_DB="${SURREALDB_DB:-erp}"
BACKUP_DIR="$APP_DIR/backups"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"

if [[ "$SURREAL_URL" =~ ^(ws|wss|http|https):// ]]; then
  # Remote SurrealDB cluster logical export via surreal CLI
  SNAPSHOT="$BACKUP_DIR/oxide-surreal-$STAMP.surql"
  if ! command -v surreal >/dev/null 2>&1; then
    echo "[oxide-backup] 'surreal' CLI is required to export remote SurrealDB cluster ($SURREAL_URL)" >&2
    exit 1
  fi
  surreal export \
    --conn "$SURREAL_URL" \
    --user "${SURREALDB_USER:?SURREALDB_USER required for remote export}" \
    --pass "${SURREALDB_PASS:?SURREALDB_PASS required for remote export}" \
    --ns "$SURREAL_NS" \
    --db "$SURREAL_DB" \
    "$SNAPSHOT"
  gzip -f "$SNAPSHOT"
  ARCHIVE="${SNAPSHOT}.gz"
else
  # Embedded SurrealKV directory snapshot
  KV_DIR="${SURREAL_URL#surrealkv://}"
  if [[ "$KV_DIR" != /* ]]; then
    KV_DIR="$APP_DIR/$KV_DIR"
  fi
  if [[ ! -d "$KV_DIR" ]]; then
    echo "[oxide-backup] Embedded SurrealKV directory not found at $KV_DIR" >&2
    exit 1
  fi
  ARCHIVE="$BACKUP_DIR/oxide-surrealkv-$STAMP.tar.gz"
  tar -czf "$ARCHIVE" -C "$(dirname "$KV_DIR")" "$(basename "$KV_DIR")"
fi

VERIFY_RESTORE=0
for arg in "$@"; do
  case "$arg" in
    --verify-restore) VERIFY_RESTORE=1 ;;
  esac
done

# Optional AES-256-CBC encrypted copy for offsite storage (only when passphrase is set in env)
RAW_ARCHIVE="$ARCHIVE"
if [[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "$ARCHIVE" -out "${ARCHIVE}.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
  rm -f "$ARCHIVE"
  ARCHIVE="${ARCHIVE}.enc"
fi

# Emit SHA-256 integrity manifest alongside every snapshot
sha256sum "$ARCHIVE" > "${ARCHIVE}.sha256"

# Mandatory restore-drill verification when `--verify-restore` is passed
if (( VERIFY_RESTORE == 1 )); then
  sha256sum -c "${ARCHIVE}.sha256"
  DRILL_DIR="$(mktemp -d)"
  trap 'rm -rf "$DRILL_DIR"' EXIT
  TEST_ARCHIVE="$ARCHIVE"
  if [[ "$ARCHIVE" == *.enc ]]; then
    TEST_ARCHIVE="$DRILL_DIR/decrypted.archive"
    openssl enc -d -aes-256-cbc -pbkdf2 -in "$ARCHIVE" -out "$TEST_ARCHIVE" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
  fi
  if [[ "$RAW_ARCHIVE" == *.surql.gz ]]; then
    gzip -t "$TEST_ARCHIVE"
    gzip -dc "$TEST_ARCHIVE" | head -n 20 | grep -qE 'DEFINE|INSERT|OPTION|CREATE' || {
      echo "[oxide-backup] Restore verification FAILED: logical export contains no SurrealQL statements" >&2
      exit 1
    }
  else
    tar -tzf "$TEST_ARCHIVE" >/dev/null
    tar -xzf "$TEST_ARCHIVE" -C "$DRILL_DIR"
  fi
  echo "[oxide-backup] Restore verification drill PASSED for $ARCHIVE"
fi

# Optional offsite rsync / rclone push (validated against shell metacharacters)
if [[ -n "${BACKUP_REMOTE_TARGET:-}" ]]; then
  if ! [[ "$BACKUP_REMOTE_TARGET" =~ ^[A-Za-z0-9._:@/+-]{1,256}$ ]]; then
    echo "[oxide-backup] Refusing unsafe BACKUP_REMOTE_TARGET value" >&2
    exit 1
  fi
  if command -v rclone >/dev/null 2>&1; then
    rclone copy "$ARCHIVE" "$BACKUP_REMOTE_TARGET"
  elif command -v rsync >/dev/null 2>&1; then
    rsync -az "$ARCHIVE" "$BACKUP_REMOTE_TARGET"
  fi
fi

# Retain last 72 hourly snapshots (and matching .sha256 manifests) locally
find "$BACKUP_DIR" -maxdepth 1 \( -name 'oxide-surreal-*.gz*' -o -name 'oxide-surrealkv-*.tar.gz*' \) -mtime +3 -delete
echo "[oxide-backup] SurrealDB snapshot complete: $ARCHIVE"
