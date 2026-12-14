#!/usr/bin/env bash
set -euo pipefail

# Oxide-OS VPS Production Cutover Script (Pop!_OS / Ubuntu 24.04 LTS)
APP_DIR="${OXIDE_APP_DIR:-/opt/oxide-tech}"

echo "[1/5] Installing dependencies & building production Vite bundle..."
cd "$APP_DIR"
npm ci --no-audit
npm run build

echo "[2/5] Running idempotent master fixture & historical cost seeder..."
npx tsx server/seed.ts

echo "[3/5] Running automated unit & API integrity tests..."
npm test

echo "[4/5] Installing Nginx & systemd services..."
sudo cp deploy/nginx/oxide-os.conf /etc/nginx/sites-available/oxide-os.conf
sudo ln -sf /etc/nginx/sites-available/oxide-os.conf /etc/nginx/sites-enabled/oxide-os.conf
sudo nginx -t && sudo systemctl reload nginx

sudo cp deploy/systemd/oxide-os.service /etc/systemd/system/oxide-os.service
sudo cp deploy/systemd/oxide-backup.service /etc/systemd/system/oxide-backup.service
sudo cp deploy/systemd/oxide-backup.timer /etc/systemd/system/oxide-backup.timer
sudo systemctl daemon-reload
sudo systemctl enable --now oxide-os.service oxide-backup.timer

echo "[5/5] Cutover complete! Verify SSL for WebAuthn biometrics:"
echo "  sudo certbot --nginx -d oxide-tech.com -d erp.oxide-tech.com -d eshop.oxide-tech.com"
