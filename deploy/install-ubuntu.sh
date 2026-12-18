#!/usr/bin/env bash
# ==============================================================================
# Oxide-OS Native Ubuntu Server Installer (Zero Docker)
# Supports Ubuntu 22.04 LTS (Jammy) & 24.04 LTS (Noble)
#
# Stacks:
#   --stack=rust-dioxus  (Default) 100% Pure Rust: Actix-Web + Embedded SurrealKV
#                        + Dioxus 0.6 WASM frontend. Zero Node.js, zero Docker.
#   --stack=rust-react   Rust Actix-Web + Embedded SurrealKV backend serving the
#                        React + Three.js Vite bundle (Brotli-11 pre-compressed).
#   --stack=bun          Bun + Express Zero-Overhead Fast-Path + React bundle.
#
# Examples:
#   sudo bash deploy/install-ubuntu.sh
#   sudo bash deploy/install-ubuntu.sh --stack=rust-dioxus --domain=oxide-tech.com --email=ops@oxide-tech.com
#   sudo bash deploy/install-ubuntu.sh --stack=rust-react --domain=oxide-tech.com --extra-domains=erp.oxide-tech.com,eshop.oxide-tech.com --email=ops@oxide-tech.com
# ==============================================================================

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# ----------------------------- Default Options --------------------------------
STACK="rust-dioxus"
PROFILE="auto"
APP_DIR="/opt/oxide-tech"
SERVICE_USER="oxide"
DOMAIN=""
EXTRA_DOMAINS=""
EMAIL=""
REPO_URL=""
GIT_BRANCH="main"
PORT=""
SKIP_FIREWALL=0
SKIP_SSL=0
SKIP_TESTS=0
SKIP_SWAP=0
LOW_MEM=0

# ----------------------------- Logging Helpers --------------------------------
log()  { printf '\033[1;36m[oxide-install]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[oxide-install]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[oxide-install]\033[0m %s\n' "$*" >&2; }
err()  { printf '\033[1;31m[oxide-install]\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Oxide-OS Native Ubuntu Server Installer (No Docker)

Usage:
  sudo bash deploy/install-ubuntu.sh [OPTIONS]

Options:
  --stack=STACK            rust-dioxus (default, ~45MB RAM) | rust-react | node | bun
  --profile=PROFILE        auto (default) | 1gb (2 vCore / 1 GB DDR3 tuned) | standard
  --app-dir=PATH           Installation directory (default: /opt/oxide-tech)
  --port=PORT              Internal loopback port (default: 8080 for rust-*, 3000 for node/bun)
  --domain=FQDN            Primary domain name for Nginx & TLS (optional)
  --extra-domains=LIST     Comma-separated extra domains, e.g. erp.example.com,eshop.example.com
  --email=EMAIL            Email for automatic Let's Encrypt HTTPS via Certbot (requires --domain)
  --repo=GIT_URL           Clone source from a Git repository if not running inside a checkout
  --branch=BRANCH          Git branch when using --repo (default: main)
  --skip-firewall          Do not configure UFW firewall rules
  --skip-ssl               Do not run Certbot even if --domain and --email are supplied
  --skip-tests             Skip running cargo test during installation
  --skip-swap              Skip automatic swapfile & zram configuration on low-RAM servers
  -h, --help               Show this help message
EOF
}

# ----------------------------- Argument Parsing -------------------------------
for arg in "$@"; do
  case "$arg" in
    --stack=*)         STACK="${arg#*=}" ;;
    --profile=*)       PROFILE="${arg#*=}" ;;
    --app-dir=*)       APP_DIR="${arg#*=}" ;;
    --port=*)          PORT="${arg#*=}" ;;
    --domain=*)        DOMAIN="${arg#*=}" ;;
    --extra-domains=*) EXTRA_DOMAINS="${arg#*=}" ;;
    --email=*)         EMAIL="${arg#*=}" ;;
    --repo=*)          REPO_URL="${arg#*=}" ;;
    --branch=*)        GIT_BRANCH="${arg#*=}" ;;
    --skip-firewall)   SKIP_FIREWALL=1 ;;
    --skip-ssl)        SKIP_SSL=1 ;;
    --skip-tests)      SKIP_TESTS=1 ;;
    --skip-swap)       SKIP_SWAP=1 ;;
    -h|--help)         usage; exit 0 ;;
    *)                 err "Unknown option: $arg (use --help for usage)" ;;
  esac
done

# ----------------------------- Validation -------------------------------------
if [[ "${EUID}" -ne 0 ]]; then
  err "Please run this installer with root privileges: sudo bash $0 $*"
fi

case "$STACK" in
  rust-dioxus|rust-react)
    PORT="${PORT:-8080}"
    ;;
  node|bun)
    PORT="${PORT:-3000}"
    ;;
  *)
    err "Invalid --stack='$STACK'. Allowed values: rust-dioxus, rust-react, node, bun"
    ;;
esac

MEM_TOTAL_KB="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo 2>/dev/null || echo 2097152)"
case "$PROFILE" in
  1gb)
    LOW_MEM=1
    ;;
  standard)
    LOW_MEM=0
    ;;
  auto)
    if (( MEM_TOTAL_KB <= 1600000 )); then
      LOW_MEM=1
    else
      LOW_MEM=0
    fi
    ;;
  *)
    err "Invalid --profile='$PROFILE'. Allowed values: auto, 1gb, standard"
    ;;
esac

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1024 || PORT > 65535 )); then
  err "Invalid --port='$PORT'. Must be an integer between 1024 and 65535."
fi

if ! [[ "$APP_DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] || [[ "$APP_DIR" == "/" ]]; then
  err "Invalid --app-dir='$APP_DIR'. Must be a clean absolute path (e.g. /opt/oxide-tech)."
fi

validate_hostname() {
  local h="$1"
  [[ "$h" =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$ ]]
}

DOMAIN_LIST=()
if [[ -n "$DOMAIN" ]]; then
  validate_hostname "$DOMAIN" || err "Invalid --domain='$DOMAIN'."
  DOMAIN_LIST+=("$DOMAIN")
fi

if [[ -n "$EXTRA_DOMAINS" ]]; then
  IFS=',' read -r -a _extras <<< "$EXTRA_DOMAINS"
  for item in "${_extras[@]}"; do
    item="${item//[[:space:]]/}"
    [[ -z "$item" ]] && continue
    validate_hostname "$item" || err "Invalid hostname in --extra-domains: '$item'."
    DOMAIN_LIST+=("$item")
  done
fi

if [[ -n "$EMAIL" ]]; then
  if ! [[ "$EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
    err "Invalid --email='$EMAIL'."
  fi
fi

# Check OS
if [[ -f /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  if [[ "${ID:-}" != "ubuntu" ]]; then
    warn "Detected OS '${PRETTY_NAME:-unknown}'. This script is tuned for Ubuntu 22.04/24.04 LTS; continuing anyway."
  else
    log "Detected ${PRETTY_NAME} ($(uname -m))"
  fi
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# ----------------------------- 1. Swap Check ----------------------------------
ensure_swap_for_compile() {
  if (( SKIP_SWAP == 1 )); then
    return 0
  fi
  local mem_kb swap_kb total_kb
  mem_kb="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
  swap_kb="$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo)"
  total_kb=$(( mem_kb + swap_kb ))

  # Rust release + fat LTO compilation can peak around 3-4 GB RAM.
  if (( total_kb < 6000000 )) && [[ ! -f /swapfile ]]; then
    log "Detected $((mem_kb / 1024)) MB RAM + $((swap_kb / 1024)) MB swap. Creating 4 GB /swapfile for safe native compilation..."
    if ! fallocate -l 4G /swapfile 2>/dev/null; then
      dd if=/dev/zero of=/swapfile bs=1M count=4096 status=none
    fi
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    if ! grep -q '^/swapfile ' /etc/fstab; then
      echo '/swapfile none swap sw 0 0' >> /etc/fstab
    fi
    sysctl -w vm.swappiness=10 >/dev/null 2>&1 || true
    ok "4 GB swapfile activated."
  fi
}

# ----------------------------- 2. APT Packages --------------------------------
install_system_packages() {
  log "Updating apt cache and installing native Ubuntu Server packages (zero Docker)..."
  apt-get update -qq

  local pkgs=(
    ca-certificates
    curl
    git
    rsync
    build-essential
    pkg-config
    libssl-dev
    nginx
    openssl
    unzip
    gzip
    brotli
    ufw
  )

  if (( SKIP_SSL == 0 )); then
    pkgs+=(certbot python3-certbot-nginx)
  fi

  apt-get install -y -qq "${pkgs[@]}"

  # Optional wasm-opt optimizer (binaryen) for even smaller Dioxus WASM binaries
  if [[ "$STACK" == "rust-dioxus" ]]; then
    apt-get install -y -qq binaryen || warn "Optional package 'binaryen' unavailable; continuing without extra wasm-opt pass."
  fi

  ok "Base Ubuntu packages installed."
}

# ----------------------------- 3. User & Source Sync --------------------------
prepare_user_and_source() {
  if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
    log "Creating unprivileged system user '$SERVICE_USER'..."
    useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"
  fi

  mkdir -p "$APP_DIR"

  if [[ -n "$REPO_URL" ]]; then
    if [[ -d "$APP_DIR/.git" ]]; then
      log "Updating existing Git repository in $APP_DIR ($GIT_BRANCH)..."
      git -C "$APP_DIR" fetch --depth=1 origin "$GIT_BRANCH"
      git -C "$APP_DIR" checkout -f FETCH_HEAD
    else
      log "Cloning $REPO_URL ($GIT_BRANCH) into $APP_DIR..."
      git clone --depth=1 --branch "$GIT_BRANCH" "$REPO_URL" "$APP_DIR"
    fi
  elif [[ "$SOURCE_ROOT" != "$APP_DIR" ]] && [[ -f "$SOURCE_ROOT/package.json" || -d "$SOURCE_ROOT/backend-rust" ]]; then
    log "Syncing project source from $SOURCE_ROOT -> $APP_DIR..."
    rsync -a --delete \
      --exclude='.git' \
      --exclude='node_modules' \
      --exclude='backend-rust/target' \
      --exclude='frontend-dioxus/target' \
      --exclude='data' \
      --exclude='backups' \
      --exclude='.env' \
      "$SOURCE_ROOT/" "$APP_DIR/"
  elif [[ ! -f "$APP_DIR/package.json" && ! -d "$APP_DIR/backend-rust" ]]; then
    err "Source code not found in $SOURCE_ROOT or $APP_DIR. Run from a cloned repository or pass --repo=<git-url>."
  fi

  mkdir -p "$APP_DIR/data" "$APP_DIR/backups" "$APP_DIR/dist"
  chmod +x "$APP_DIR/deploy/backup.sh" 2>/dev/null || true
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/data" "$APP_DIR/backups" "$APP_DIR/dist"
  ok "Application directory ready at $APP_DIR."
}

# ----------------------------- 4. Toolchains & Build --------------------------
ensure_rust_toolchain() {
  export RUSTUP_HOME="/usr/local/rustup"
  export CARGO_HOME="/usr/local/cargo"
  export PATH="$CARGO_HOME/bin:$PATH"

  if [[ ! -x "$CARGO_HOME/bin/cargo" ]]; then
    log "Installing Rust stable toolchain system-wide into /usr/local/cargo..."
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable --no-modify-path
  else
    log "Updating existing Rust stable toolchain..."
    rustup update stable
  fi

  cat >/etc/profile.d/oxide-rust.sh <<'EOF'
export RUSTUP_HOME="/usr/local/rustup"
export CARGO_HOME="/usr/local/cargo"
export PATH="$CARGO_HOME/bin:$PATH"
EOF
  chmod 644 /etc/profile.d/oxide-rust.sh
  ok "Rust toolchain ready: $(rustc --version)"
}

ensure_node_22() {
  local need_node=1
  if command -v node >/dev/null 2>&1; then
    local major
    major="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
    if [[ "$major" =~ ^[0-9]+$ ]] && (( major >= 20 )); then
      need_node=0
    fi
  fi

  if (( need_node == 1 )); then
    log "Installing Node.js 22 LTS from NodeSource..."
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y -qq nodejs
  fi
  ok "Node.js ready: $(node -v)"
}

ensure_bun() {
  export BUN_INSTALL="/usr/local/bun"
  if [[ ! -x "$BUN_INSTALL/bin/bun" ]]; then
    log "Installing Bun runtime into $BUN_INSTALL..."
    curl -fsSL https://bun.sh/install | BUN_INSTALL="$BUN_INSTALL" bash
  fi
  ln -sf "$BUN_INSTALL/bin/bun" /usr/local/bin/bun
  ln -sf "$BUN_INSTALL/bin/bunx" /usr/local/bin/bunx
  ok "Bun ready: $(bun --version)"
}

precompress_dist() {
  local dir="$1"
  log "Pre-compressing static/WASM assets in $dir (Brotli-11 + Gzip-9)..."
  find "$dir" -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' -o -name '*.wasm' \) -size +512c | while IFS= read -r file; do
    gzip -9kf "$file"
    if command -v brotli >/dev/null 2>&1; then
      brotli -Zkf "$file"
    fi
  done
}

build_rust_backend() {
  mkdir -p "$APP_DIR/bin"
  export OXIDE_EMBED_DIST_DIR="$APP_DIR/dist"
  export OXIDE_EMBED_ASSETS="1"
  if (( LOW_MEM == 1 )); then
    log "Compiling Rust Actix-Web + SurrealKV with 1 GB low-RAM profile (CARGO_BUILD_JOBS=1, thin LTO, opt-level=s)..."
    CARGO_BUILD_JOBS=1 cargo build --profile release-lowmem --manifest-path "$APP_DIR/backend-rust/Cargo.toml"
    cp -f "$APP_DIR/backend-rust/target/release-lowmem/oxide-os" "$APP_DIR/bin/oxide-os"
  else
    log "Compiling Rust Actix-Web + embedded SurrealKV backend (release + fat LTO)..."
    cargo build --release --manifest-path "$APP_DIR/backend-rust/Cargo.toml"
    cp -f "$APP_DIR/backend-rust/target/release/oxide-os" "$APP_DIR/bin/oxide-os"
  fi
  chmod 755 "$APP_DIR/bin/oxide-os"

  if (( SKIP_TESTS == 0 )); then
    log "Running Rust backend unit & crypto tests..."
    if (( LOW_MEM == 1 )); then
      CARGO_BUILD_JOBS=1 cargo test --manifest-path "$APP_DIR/backend-rust/Cargo.toml"
    else
      cargo test --manifest-path "$APP_DIR/backend-rust/Cargo.toml"
    fi
  fi

  local bin="$APP_DIR/bin/oxide-os"
  [[ -x "$bin" ]] || err "Expected compiled binary missing at $bin"
  ok "Rust backend compiled: $bin ($(du -h "$bin" | awk '{print $1}'))"
}

build_dioxus_frontend() {
  log "Adding wasm32-unknown-unknown target and installing Dioxus CLI (dx)..."
  rustup target add wasm32-unknown-unknown

  if ! command -v dx >/dev/null 2>&1; then
    if (( LOW_MEM == 1 )); then
      CARGO_BUILD_JOBS=1 cargo install dioxus-cli --version "^0.6" --locked
    else
      cargo install dioxus-cli --version "^0.6" --locked
    fi
  fi

  log "Building Dioxus 0.6 Rust WASM frontend (release)..."
  (
    cd "$APP_DIR/frontend-dioxus"
    if (( LOW_MEM == 1 )); then
      CARGO_BUILD_JOBS=1 dx build --release --platform web
    else
      dx build --release --platform web
    fi
  )

  local dx_out=""
  if [[ -d "$APP_DIR/frontend-dioxus/target/dx/oxide-dioxus-frontend/release/web/public" ]]; then
    dx_out="$APP_DIR/frontend-dioxus/target/dx/oxide-dioxus-frontend/release/web/public"
  elif [[ -d "$APP_DIR/frontend-dioxus/dist" ]]; then
    dx_out="$APP_DIR/frontend-dioxus/dist"
  else
    err "Could not locate Dioxus WASM build output directory."
  fi

  rm -rf "$APP_DIR/dist"
  mkdir -p "$APP_DIR/dist"
  cp -a "$dx_out/." "$APP_DIR/dist/"

  # Optional extra wasm-opt -Oz pass if binaryen is installed
  if command -v wasm-opt >/dev/null 2>&1; then
    find "$APP_DIR/dist" -type f -name '*.wasm' | while IFS= read -r wasm_file; do
      wasm-opt -Oz "$wasm_file" -o "${wasm_file}.opt" && mv "${wasm_file}.opt" "$wasm_file" || true
    done
  fi

  precompress_dist "$APP_DIR/dist"
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/dist"
  ok "Dioxus WASM bundle installed into $APP_DIR/dist."
}

build_react_frontend_node() {
  log "Installing npm dependencies and building optimized Vite + Brotli-11 frontend..."
  (
    cd "$APP_DIR"
    npm ci
    if (( LOW_MEM == 1 )); then
      NODE_OPTIONS="--max-old-space-size=768" npm run build
    else
      npm run build
    fi
  )
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/dist"
  ok "React frontend built into $APP_DIR/dist."
}

build_bun_fullstack() {
  log "Installing dependencies and building Oxide-OS with Bun..."
  (
    cd "$APP_DIR"
    bun install --frozen-lockfile || bun install
    bun run build
  )
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/dist"
  ok "Bun full-stack build ready."
}

# ----------------------------- 5. Secure .env ---------------------------------
write_env_file() {
  local env_file="$APP_DIR/.env"
  if [[ -f "$env_file" ]]; then
    log "Preserving existing $env_file (not overwriting production secrets)."
    chmod 600 "$env_file"
    chown "$SERVICE_USER:$SERVICE_USER" "$env_file"
    return 0
  fi

  log "Creating hardened $env_file (chmod 600, no hardcoded passwords)..."
  cat >"$env_file" <<EOF
# Oxide-OS Production Environment (Native Ubuntu Server)
NODE_ENV=production
HOST=127.0.0.1
PORT=${PORT}
DIST_DIR=${APP_DIR}/dist
RUST_LOG=info

# Embedded zero-overhead SurrealKV database (no external DB daemon required)
SURREALDB_URL=surrealkv://${APP_DIR}/data/oxide.surrealkv
SURREALDB_NS=oxide
SURREALDB_DB=erp

# Leave empty to claim the first Super Admin account interactively via the web UI.
OXIDE_ADMIN_PASSCODE=

# Optional Integrations (all changeable live inside Admin Dashboard -> System Control Center)
SMS_PROVIDER_URL=
SMS_API_KEY=
SMS_SENDER=
BALE_WEBHOOK_URL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
WHATSAPP_WEBHOOK_URL=
BACKUP_ENCRYPTION_PASSPHRASE=
BACKUP_REMOTE_TARGET=
EOF

  chmod 600 "$env_file"
  chown "$SERVICE_USER:$SERVICE_USER" "$env_file"
  ok "Created $env_file."
}

# ----------------------------- 6. Systemd Units -------------------------------
install_systemd_units() {
  log "Installing hardened systemd service (oxide-os.service) and hourly backup timer..."

  local exec_start=""
  local description=""
  case "$STACK" in
    rust-dioxus)
      description="Oxide-OS Native Rust Actix-Web + SurrealKV + Dioxus WASM Server"
      exec_start="${APP_DIR}/bin/oxide-os"
      ;;
    rust-react)
      description="Oxide-OS Native Rust Actix-Web + SurrealKV + React Bundle Server"
      exec_start="${APP_DIR}/bin/oxide-os"
      ;;
    node)
      description="Oxide-OS Node.js 22 Low-RAM Production ERP Server"
      exec_start="/usr/bin/node --max-old-space-size=256 --optimize-for-size ${APP_DIR}/server.ts"
      ;;
    bun)
      description="Oxide-OS Bun High-Throughput ERP Server"
      exec_start="/usr/local/bin/bun run ${APP_DIR}/server.ts"
      ;;
  esac

  local lowmem_unit_block=""
  if (( LOW_MEM == 1 )); then
    lowmem_unit_block=$(cat <<'LOWEOF'
# 2 vCore / 1 GB DDR3 RAM Governance (prevents OOM freeze & returns freed pages fast)
Environment=OXIDE_LOW_MEM=1
Environment=OXIDE_WORKERS=2
Environment=OXIDE_MAX_CONNECTIONS=2048
Environment=MALLOC_ARENA_MAX=2
Environment=MIMALLOC_PURGE_DELAY=500
MemoryHigh=512M
MemoryMax=720M
CPUQuota=185%
LimitNOFILE=8192
LOWEOF
)
    # Cap Ubuntu journald RAM footprint to 16 MB on 1 GB servers
    mkdir -p /etc/systemd/journald.conf.d
    cat >/etc/systemd/journald.conf.d/oxide-lowmem.conf <<'JEOF'
[Journal]
SystemMaxUse=64M
RuntimeMaxUse=16M
Compress=yes
JEOF
    systemctl restart systemd-journald 2>/dev/null || true
  else
    lowmem_unit_block="LimitNOFILE=65535"
  fi

  cat >/etc/systemd/system/oxide-os.service <<EOF
[Unit]
Description=${description}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=-${APP_DIR}/.env
Environment=HOST=127.0.0.1
Environment=PORT=${PORT}
Environment=DIST_DIR=${APP_DIR}/dist
Environment=NODE_ENV=production
Environment=RUST_LOG=info
ExecStart=${exec_start}
Restart=always
RestartSec=2
TimeoutStopSec=15
${lowmem_unit_block}

# Systemd sandboxing & privilege hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${APP_DIR}/data ${APP_DIR}/backups
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictRealtime=true
LockPersonality=true

[Install]
WantedBy=multi-user.target
EOF

  cat >/etc/systemd/system/oxide-backup.service <<EOF
[Unit]
Description=Oxide-OS Hourly SurrealDB Snapshot Backup & Optional Encrypted Offsite Sync

[Service]
Type=oneshot
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${APP_DIR}
Environment=OXIDE_APP_DIR=${APP_DIR}
EnvironmentFile=-${APP_DIR}/.env
Nice=19
IOSchedulingClass=idle
ExecStart=/bin/bash ${APP_DIR}/deploy/backup.sh
EOF

  cat >/etc/systemd/system/oxide-backup.timer <<'EOF'
[Unit]
Description=Run Oxide-OS SurrealDB Snapshot Backup Every Hour

[Timer]
OnCalendar=hourly
Persistent=true
RandomizedDelaySec=120

[Install]
WantedBy=timers.target
EOF

  # Ensure oxide user can read compiled binaries/files
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/data" "$APP_DIR/backups" "$APP_DIR/dist"

  systemctl daemon-reload
  systemctl enable oxide-os.service oxide-backup.timer
  systemctl restart oxide-os.service
  systemctl start oxide-backup.timer
  ok "Systemd services enabled and started."
}

# ----------------------------- 7. Nginx & SSL ---------------------------------
configure_nginx_and_ssl() {
  log "Configuring hardened Nginx reverse proxy -> 127.0.0.1:${PORT} (low_mem=${LOW_MEM})..."

  local server_names="_"
  if (( ${#DOMAIN_LIST[@]} > 0 )); then
    server_names="${DOMAIN_LIST[*]}"
  fi

  local upstream_keepalive=64
  local gzip_level=6
  local keepalive_t=65
  local zone_size="10m"
  local extra_buf_cfg=""
  if (( LOW_MEM == 1 )); then
    upstream_keepalive=16
    gzip_level=4
    keepalive_t=25
    zone_size="2m"
    extra_buf_cfg=$(cat <<'NEOF'
    client_body_buffer_size 16k;
    proxy_buffer_size 8k;
    proxy_buffers 4 8k;
    proxy_busy_buffers_size 16k;
NEOF
)
    # Pin Nginx global workers to 2 vCores and compact connection slots on 1 GB RAM
    sed -i -E 's/^worker_processes[[:space:]]+[^;]+;/worker_processes 2;/' /etc/nginx/nginx.conf 2>/dev/null || true
    sed -i -E 's/worker_connections[[:space:]]+[0-9]+;/worker_connections 512;/' /etc/nginx/nginx.conf 2>/dev/null || true
  fi

  cat >/etc/nginx/sites-available/oxide-os.conf <<EOF
# Oxide-OS Native Ubuntu Server Reverse Proxy (Managed by deploy/install-ubuntu.sh)
limit_req_zone \$binary_remote_addr zone=oxide_api_limit:${zone_size} rate=30r/s;
limit_req_zone \$binary_remote_addr zone=oxide_auth_limit:${zone_size} rate=10r/m;

upstream oxide_os_upstream {
    server 127.0.0.1:${PORT};
    keepalive ${upstream_keepalive};
}

server {
    listen 80;
    listen [::]:80;
    server_name ${server_names};

    server_tokens off;
    client_max_body_size 10m;
    sendfile on;
    tcp_nopush on;
    tcp_nodelay on;
    keepalive_timeout ${keepalive_t};
    keepalive_requests 5000;
    open_file_cache max=512 inactive=60s;
    open_file_cache_valid 60s;
    open_file_cache_min_uses 2;
    open_file_cache_errors on;
${extra_buf_cfg}

    # Security Headers
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;

    # Compression (prefer pre-compressed .gz/.br assets to save DDR3 CPU cycles)
    gzip on;
    gzip_static on;
    gzip_comp_level ${gzip_level};
    gzip_vary on;
    gzip_min_length 512;
    gzip_types text/plain text/css application/json application/javascript application/xml image/svg+xml application/wasm;

    # Strict rate-limit on authentication & OTP endpoints
    location ~ ^/api/auth/(login|sms|webauthn|bootstrap) {
        limit_req zone=oxide_auth_limit burst=10 nodelay;
        proxy_pass http://oxide_os_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
    }

    # Server-Sent Events (Realtime push channel — disable proxy buffering)
    location /api/realtime/ {
        proxy_pass http://oxide_os_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    # General API routes
    location /api/ {
        limit_req zone=oxide_api_limit burst=60 nodelay;
        proxy_pass http://oxide_os_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
    }

    # Static SPA / WASM assets (immutable cache for hashed assets)
    location ~* ^/assets/.*\.(js|css|wasm|webp|png|jpg|svg|woff2)$ {
        proxy_pass http://oxide_os_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        expires 30d;
        add_header Cache-Control "public, max-age=2592000, immutable" always;
    }

    location / {
        proxy_pass http://oxide_os_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
    }
}
EOF

  rm -f /etc/nginx/sites-enabled/default
  ln -sf /etc/nginx/sites-available/oxide-os.conf /etc/nginx/sites-enabled/oxide-os.conf
  nginx -t
  systemctl enable nginx
  systemctl reload nginx
  ok "Nginx reverse proxy active."

  if (( SKIP_SSL == 0 )) && (( ${#DOMAIN_LIST[@]} > 0 )) && [[ -n "$EMAIL" ]]; then
    log "Issuing Let's Encrypt TLS certificate via Certbot for: ${DOMAIN_LIST[*]}..."
    local certbot_args=(--nginx --non-interactive --agree-tos --redirect -m "$EMAIL")
    for d in "${DOMAIN_LIST[@]}"; do
      certbot_args+=(-d "$d")
    done
    if certbot "${certbot_args[@]}"; then
      ok "HTTPS enabled and auto-renewal active."
    else
      warn "Certbot failed (ensure DNS A/AAAA records point to this server and port 80 is reachable). HTTP proxy remains active."
    fi
  elif (( ${#DOMAIN_LIST[@]} > 0 )) && [[ -z "$EMAIL" ]] && (( SKIP_SSL == 0 )); then
    warn "Skipping automatic HTTPS because --email was not provided. Run later: sudo certbot --nginx -d ${DOMAIN_LIST[0]}"
  fi
}

# ----------------------------- 8. Kernel Tuning & zram ------------------------
tune_kernel_sysctl() {
  log "Applying Linux TCP BBR & memory profile (low_mem=${LOW_MEM})..."
  if (( LOW_MEM == 1 )); then
    # Configure fast zstd compressed RAM swap (zram) when kernel supports it
    if (( SKIP_SWAP == 0 )) && apt-get install -y -qq zram-tools >/dev/null 2>&1; then
      cat >/etc/default/zramswap <<'ZEOF'
ALGO=zstd
PERCENT=50
PRIORITY=100
ZEOF
      systemctl enable --now zramswap 2>/dev/null || true
      ok "zram (50% zstd compressed RAM swap) enabled."
    fi

    cat >/etc/sysctl.d/99-oxide-os.conf <<'EOF'
# Oxide-OS 2 vCore / 1 GB DDR3 Native Server Profile
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
net.core.somaxconn = 2048
net.ipv4.tcp_max_syn_backlog = 2048
net.ipv4.tcp_tw_reuse = 1
net.ipv4.tcp_fastopen = 3
fs.file-max = 65536
vm.swappiness = 20
vm.vfs_cache_pressure = 150
vm.dirty_ratio = 10
vm.dirty_background_ratio = 5
EOF
  else
    cat >/etc/sysctl.d/99-oxide-os.conf <<'EOF'
# Oxide-OS High-Throughput Native Server Network Profile
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
net.core.somaxconn = 8192
net.ipv4.tcp_max_syn_backlog = 8192
net.ipv4.tcp_tw_reuse = 1
net.ipv4.tcp_fastopen = 3
fs.file-max = 262144
EOF
  fi
  sysctl --system >/dev/null 2>&1 || true
  ok "Kernel TCP BBR & VM tuning applied."
}

# ----------------------------- 9. Firewall (UFW) ------------------------------
configure_firewall() {
  if (( SKIP_FIREWALL == 1 )); then
    log "Skipping UFW firewall setup (--skip-firewall)."
    return 0
  fi

  log "Configuring UFW firewall (allowing OpenSSH, 80/tcp, 443/tcp only)..."
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
  ok "UFW enabled (backend port ${PORT} remains private on 127.0.0.1)."
}

# ----------------------------- 10. Health Check -------------------------------
verify_health() {
  log "Verifying Oxide-OS live health on http://127.0.0.1:${PORT}/api/health ..."
  local i
  for i in $(seq 1 25); do
    if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/tmp/oxide-health.json 2>/dev/null; then
      ok "Health check passed: $(cat /tmp/oxide-health.json)"
      rm -f /tmp/oxide-health.json
      return 0
    fi
    sleep 1
  done

  warn "Health check did not return 200 within 25s. Recent logs:"
  journalctl -u oxide-os.service -n 30 --no-pager >&2 || true
  err "Oxide-OS service failed to become healthy."
}

# ----------------------------- Main Execution ---------------------------------
main() {
  log "Starting native Ubuntu Server installation (stack=${STACK}, profile=${PROFILE}, low_mem=${LOW_MEM}, app_dir=${APP_DIR}, port=${PORT})..."

  ensure_swap_for_compile
  install_system_packages
  prepare_user_and_source

  case "$STACK" in
    rust-dioxus)
      ensure_rust_toolchain
      build_dioxus_frontend
      build_rust_backend
      ;;
    rust-react)
      ensure_node_22
      ensure_rust_toolchain
      build_react_frontend_node
      build_rust_backend
      ;;
    node)
      ensure_node_22
      build_react_frontend_node
      ;;
    bun)
      ensure_bun
      build_bun_fullstack
      ;;
  esac

  write_env_file
  install_systemd_units
  configure_nginx_and_ssl
  tune_kernel_sysctl
  configure_firewall
  verify_health

  local primary_url="http://$(hostname -I | awk '{print $1}')"
  if (( ${#DOMAIN_LIST[@]} > 0 )); then
    if [[ -d "/etc/letsencrypt/live/${DOMAIN_LIST[0]}" ]]; then
      primary_url="https://${DOMAIN_LIST[0]}"
    else
      primary_url="http://${DOMAIN_LIST[0]}"
    fi
  fi

  cat <<EOF

================================================================================
  Oxide-OS Installed Successfully on Ubuntu Server (Zero Docker)
================================================================================
  Stack        : ${STACK}
  Install Dir  : ${APP_DIR}
  Database     : surrealkv://${APP_DIR}/data/oxide.surrealkv
  Service      : systemctl status oxide-os
  Live Logs    : journalctl -u oxide-os -f
  Backup Timer : systemctl status oxide-backup.timer
  URL          : ${primary_url}

  Next Step:
    Open ${primary_url} in your browser and claim your first Super Admin
    passcode in the login panel, then configure optional SMS / Telegram /
    Bale / WhatsApp / Backup keys directly in the Admin Dashboard.
================================================================================
EOF
}

main "$@"
