#!/usr/bin/env bash
set -euo pipefail

# Oxide-OS Online SQLite WAL Backup & Optional Encrypted Offsite Sync
# Configure BACKUP_ENCRYPTION_PASSPHRASE and BACKUP_REMOTE_TARGET in .env for offsite sync.

APP_DIR="${OXIDE_APP_DIR:-/opt/oxide-tech}"
DB_PATH="${SQLITE_DB_PATH:-$APP_DIR/data/oxide.db}"
BACKUP_DIR="$APP_DIR/backups"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SNAPSHOT="$BACKUP_DIR/oxide-$STAMP.db"

mkdir -p "$BACKUP_DIR"

if [[ ! -f "$DB_PATH" ]]; then
  echo "[oxide-backup] Database not found at $DB_PATH" >&2
  exit 1
fi

# Atomic online snapshot safe under active WAL traffic
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_PATH" ".timeout 5000" ".backup '$SNAPSHOT'"
else
  node -e "
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec(\"VACUUM INTO '\" + process.argv[2].replace(/'/g, \"''\") + \"'\");
  " "$DB_PATH" "$SNAPSHOT"
fi

gzip -f "$SNAPSHOT"
ARCHIVE="${SNAPSHOT}.gz"

# Optional AES-256-CBC encrypted copy for offsite storage (only when passphrase is set in env)
if [[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "$ARCHIVE" -out "${ARCHIVE}.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
  rm -f "$ARCHIVE"
  ARCHIVE="${ARCHIVE}.enc"
fi

# Optional offsite rsync / rclone push
if [[ -n "${BACKUP_REMOTE_TARGET:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    rclone copy "$ARCHIVE" "$BACKUP_REMOTE_TARGET"
  elif command -v rsync >/dev/null 2>&1; then
    rsync -az "$ARCHIVE" "$BACKUP_REMOTE_TARGET"
  fi
fi

# Retain last 72 hourly snapshots locally
find "$BACKUP_DIR" -maxdepth 1 -name 'oxide-*.db.gz*' -mtime +3 -delete
echo "[oxide-backup] Snapshot complete: $ARCHIVE"
