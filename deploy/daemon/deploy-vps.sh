#!/usr/bin/env bash
# ==============================================================================
# Oxide-OS Zero-Dependency VPS Daemon Installer
# Installs ONLY:
#   1. /usr/local/bin/oxide-os             (single self-contained binary)
#   2. /etc/oxide-os/oxide-os.env          (daemon config, chmod 600)
#   3. /etc/systemd/system/oxide-os.service (hardened systemd unit)
#
# Installs ZERO extra packages: no Docker, no Nginx, no Node, no Rust, no DB daemon.
# Usage (on VPS): sudo bash deploy-vps.sh
# ==============================================================================

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[oxide-deploy] Please run as root: sudo bash $0" >&2
  exit 1
fi

BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$BUNDLE_DIR/oxide-os" ]] || { echo "[oxide-deploy] Missing binary: $BUNDLE_DIR/oxide-os" >&2; exit 1; }
[[ -f "$BUNDLE_DIR/oxide-os.env" ]] || { echo "[oxide-deploy] Missing config: $BUNDLE_DIR/oxide-os.env" >&2; exit 1; }
[[ -f "$BUNDLE_DIR/oxide-os.service" ]] || { echo "[oxide-deploy] Missing unit: $BUNDLE_DIR/oxide-os.service" >&2; exit 1; }

# 1. Create unprivileged system user & data dir
if ! id -u oxide >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/oxide-os --shell /usr/sbin/nologin oxide
fi
install -d -m 750 -o oxide -g oxide /var/lib/oxide-os /var/lib/oxide-os/data
install -d -m 750 -o root -g oxide /etc/oxide-os

# 2. Install single binary atomically (safe for live upgrades)
install -m 755 -o root -g root "$BUNDLE_DIR/oxide-os" /usr/local/bin/oxide-os.new
mv -f /usr/local/bin/oxide-os.new /usr/local/bin/oxide-os

# 3. Install daemon config (preserve existing production config on upgrade)
if [[ ! -f /etc/oxide-os/oxide-os.env ]]; then
  install -m 600 -o oxide -g oxide "$BUNDLE_DIR/oxide-os.env" /etc/oxide-os/oxide-os.env
  echo "[oxide-deploy] Installed new config at /etc/oxide-os/oxide-os.env"
else
  chmod 600 /etc/oxide-os/oxide-os.env
  chown oxide:oxide /etc/oxide-os/oxide-os.env
  echo "[oxide-deploy] Preserved existing /etc/oxide-os/oxide-os.env"
fi

# 4. Install hardened systemd daemon unit & cap journald RAM for 1 GB VPS
install -m 644 -o root -g root "$BUNDLE_DIR/oxide-os.service" /etc/systemd/system/oxide-os.service
mkdir -p /etc/systemd/journald.conf.d
cat >/etc/systemd/journald.conf.d/oxide-lowmem.conf <<'EOF'
[Journal]
SystemMaxUse=64M
RuntimeMaxUse=16M
Compress=yes
EOF
systemctl restart systemd-journald 2>/dev/null || true

# 5. Apply minimal DDR3 / TCP BBR sysctl profile (no extra packages)
cat >/etc/sysctl.d/99-oxide-os.conf <<'EOF'
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
net.core.somaxconn = 2048
net.ipv4.tcp_tw_reuse = 1
net.ipv4.tcp_fastopen = 3
vm.swappiness = 20
vm.vfs_cache_pressure = 150
EOF
sysctl --system >/dev/null 2>&1 || true

# 6. Enable & start single-binary daemon
systemctl daemon-reload
systemctl enable oxide-os.service
systemctl restart oxide-os.service

# 7. Verify live health
PORT="$(grep -E '^PORT=' /etc/oxide-os/oxide-os.env | tail -n1 | cut -d= -f2 | tr -d '[:space:]')"
PORT="${PORT:-80}"
for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/tmp/oxide-health.json 2>/dev/null; then
    echo "[oxide-deploy] Oxide-OS single-binary daemon is LIVE on port ${PORT}:"
    cat /tmp/oxide-health.json
    echo ""
    rm -f /tmp/oxide-health.json
    echo "[oxide-deploy] Config : /etc/oxide-os/oxide-os.env"
    echo "[oxide-deploy] Status : systemctl status oxide-os"
    echo "[oxide-deploy] Logs   : journalctl -u oxide-os -f"
    exit 0
  fi
  sleep 1
done

echo "[oxide-deploy] Service did not respond on http://127.0.0.1:${PORT}/api/health" >&2
journalctl -u oxide-os.service -n 30 --no-pager >&2 || true
exit 1
