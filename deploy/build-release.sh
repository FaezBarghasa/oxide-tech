#!/usr/bin/env bash
# ==============================================================================
# Oxide-OS Desktop Single-Binary Release Builder (Maximum Optimization)
#
# Run this on your DESKTOP workstation to compile a single, self-contained,
# fat-LTO stripped Linux binary (`oxide-os`) with:
#   - Embedded pre-compressed Brotli-11 / Gzip-9 frontend (.rodata zero-copy)
#   - Embedded SurrealKV database engine (zero external DB daemon)
#   - Native rustls TLS 1.3 + HTTP/2 server (zero Nginx required on VPS)
#   - mimalloc allocator + 2-vCore / 1 GB DDR3 RAM auto-tuning
#
# Output (`dist-release/`):
#   - oxide-os                    (single executable)
#   - oxide-os.env                (daemon config)
#   - oxide-os.service            (systemd daemon unit)
#   - deploy-vps.sh               (zero-dependency VPS installer)
#   - oxide-os-vps-bundle.tar.gz  (ready-to-upload archive)
#
# Examples (run on Desktop):
#   bash deploy/build-release.sh
#   bash deploy/build-release.sh --frontend=react --target=x86_64-unknown-linux-musl
#   bash deploy/build-release.sh --frontend=dioxus --push=root@YOUR_VPS_IP
# ==============================================================================

set -euo pipefail

FRONTEND="dioxus"
TARGET=""
TARGET_CPU="x86-64-v2"
OUT_DIR="dist-release"
PUSH_HOST=""
SKIP_TESTS=0
RUN_VENDOR=0
OFFLINE_BUILD=0

log()  { printf '\033[1;36m[oxide-build]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[oxide-build]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[oxide-build]\033[0m %s\n' "$*" >&2; }
err()  { printf '\033[1;31m[oxide-build]\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Oxide-OS Pure Rust Workspace Single-Binary Builder (Fat LTO + Embedded WASM)

Usage:
  bash deploy/build-release.sh [OPTIONS]

Options:
  --frontend=TYPE       dioxus (default, pure Rust WASM) | react (legacy Parity Oracle)
  --target=TRIPLE       Rust target triple (e.g. x86_64-unknown-linux-musl or x86_64-unknown-linux-gnu)
  --target-cpu=CPU      CPU microarch baseline (default: x86-64-v2 — ideal for DDR3 Xeon/Core CPUs)
  --out=DIR             Output bundle directory (default: dist-release)
  --push=USER@HOST      Optional: scp bundle to VPS and run deploy-vps.sh over SSH
  --vendor              Vendor all crates into ./vendor and write .cargo/config.toml (Iran offline resilience)
  --offline             Pass --offline --frozen to Cargo using committed Cargo.lock + ./vendor
  --skip-tests          Skip cargo test before packaging
  -h, --help            Show help
EOF
}

for arg in "$@"; do
  case "$arg" in
    --frontend=*)   FRONTEND="${arg#*=}" ;;
    --target=*)     TARGET="${arg#*=}" ;;
    --target-cpu=*) TARGET_CPU="${arg#*=}" ;;
    --out=*)        OUT_DIR="${arg#*=}" ;;
    --push=*)       PUSH_HOST="${arg#*=}" ;;
    --vendor)       RUN_VENDOR=1 ;;
    --offline)      OFFLINE_BUILD=1 ;;
    --skip-tests)   SKIP_TESTS=1 ;;
    -h|--help)      usage; exit 0 ;;
    *)              err "Unknown option: $arg (use --help for usage)" ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

command -v cargo >/dev/null 2>&1 || err "Rust toolchain ('cargo') is required on your desktop."

if (( RUN_VENDOR == 1 )); then
  log "Vendoring entire Rust workspace into ./vendor for offline / Iran-resilient builds..."
  mkdir -p "$ROOT_DIR/.cargo"
  cargo vendor "$ROOT_DIR/vendor"
  cp -f "$ROOT_DIR/.cargo/config.toml.vendor-template" "$ROOT_DIR/.cargo/config.toml"
  ok "Vendored dependencies ready in ./vendor and .cargo/config.toml"
fi

CARGO_OFFLINE_FLAGS=()
if (( OFFLINE_BUILD == 1 )); then
  CARGO_OFFLINE_FLAGS=(--offline --frozen)
fi

precompress_dir() {
  local dir="$1"
  log "Pre-compressing frontend assets in $dir (Brotli-11 + Gzip-9)..."
  find "$dir" -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' -o -name '*.wasm' \) -size +512c | while IFS= read -r file; do
    gzip -9kf "$file"
    if command -v brotli >/dev/null 2>&1; then
      brotli -Zkf "$file"
    fi
  done
}

EMBED_DIR=""
case "$FRONTEND" in
  dioxus)
    command -v dx >/dev/null 2>&1 || err "Dioxus CLI ('dx') not found. Install once on desktop: cargo install dioxus-cli --version '^0.6' --locked"
    if (( OFFLINE_BUILD == 0 )); then
      rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true
    fi
    log "Building Dioxus 0.6 Rust WASM frontend (release)..."
    (cd "$ROOT_DIR/frontend-dioxus" && dx build --release --platform web)

    if [[ -d "$ROOT_DIR/target/dx/oxide-dioxus-frontend/release/web/public" ]]; then
      EMBED_DIR="$ROOT_DIR/target/dx/oxide-dioxus-frontend/release/web/public"
    elif [[ -d "$ROOT_DIR/frontend-dioxus/target/dx/oxide-dioxus-frontend/release/web/public" ]]; then
      EMBED_DIR="$ROOT_DIR/frontend-dioxus/target/dx/oxide-dioxus-frontend/release/web/public"
    elif [[ -d "$ROOT_DIR/frontend-dioxus/dist" ]]; then
      EMBED_DIR="$ROOT_DIR/frontend-dioxus/dist"
    else
      err "Could not locate Dioxus build output."
    fi

    # Bundle static WebP product photography & minimal Service Worker (zero 3D JS bloat)
    mkdir -p "$EMBED_DIR/assets"
    if [[ -f "$ROOT_DIR/frontend-dioxus/assets/sw.js" ]]; then
      cp -f "$ROOT_DIR/frontend-dioxus/assets/sw.js" "$EMBED_DIR/assets/sw.js"
    fi
    if [[ -d "$ROOT_DIR/assets" ]]; then
      find "$ROOT_DIR/assets" -maxdepth 2 -type f -name '*.webp' -exec cp -f {} "$EMBED_DIR/assets/" \;
    fi

    if command -v wasm-opt >/dev/null 2>&1; then
      log "Running wasm-opt -Oz on WASM artifacts..."
      find "$EMBED_DIR" -type f -name '*.wasm' | while IFS= read -r wf; do
        wasm-opt -Oz "$wf" -o "${wf}.opt" && mv "${wf}.opt" "$wf" || true
      done
    else
      warn "wasm-opt not found (install binaryen for 20-35% smaller mobile WASM bundles)."
    fi
    precompress_dir "$EMBED_DIR"
    ;;
  react)
    log "Building legacy React Parity Oracle frontend (Vite + WebP + Brotli-11)..."
    if command -v bun >/dev/null 2>&1; then
      bun install --frozen-lockfile || bun install
      bun run build
    else
      npm ci
      npm run build
    fi
    EMBED_DIR="$ROOT_DIR/dist"
    ;;
  *)
    err "Invalid --frontend='$FRONTEND'. Allowed: dioxus, react"
    ;;
esac

log "Compiling single self-contained binary 'oxide-os' from workspace (opt-level=3, fat LTO, target-cpu=${TARGET_CPU})..."
export OXIDE_EMBED_DIST_DIR="$EMBED_DIR"
export OXIDE_EMBED_ASSETS="1"
export RUSTFLAGS="-C target-cpu=${TARGET_CPU} ${RUSTFLAGS:-}"

CARGO_ARGS=(build --release -p oxide-actix-backend "${CARGO_OFFLINE_FLAGS[@]}")
BIN_PATH="$ROOT_DIR/target/release/oxide-os"
if [[ -n "$TARGET" ]]; then
  if (( OFFLINE_BUILD == 0 )); then
    rustup target add "$TARGET" >/dev/null 2>&1 || true
  fi
  CARGO_ARGS+=(--target "$TARGET")
  BIN_PATH="$ROOT_DIR/target/${TARGET}/release/oxide-os"
fi

cargo "${CARGO_ARGS[@]}"

if (( SKIP_TESTS == 0 )) && [[ -z "$TARGET" ]]; then
  log "Running Rust workspace unit, money, Jalali, RBAC & crypto tests..."
  cargo test -p oxide-shared -p oxide-actix-backend "${CARGO_OFFLINE_FLAGS[@]}"
fi

[[ -x "$BIN_PATH" ]] || err "Compiled binary not found at $BIN_PATH"

mkdir -p "$ROOT_DIR/$OUT_DIR"
rm -rf "${ROOT_DIR:?}/${OUT_DIR:?}/"*
cp -f "$BIN_PATH" "$ROOT_DIR/$OUT_DIR/oxide-os"
chmod 755 "$ROOT_DIR/$OUT_DIR/oxide-os"
cp -f "$ROOT_DIR/deploy/daemon/oxide-os.env" "$ROOT_DIR/$OUT_DIR/oxide-os.env"
cp -f "$ROOT_DIR/deploy/daemon/oxide-os.service" "$ROOT_DIR/$OUT_DIR/oxide-os.service"
cp -f "$ROOT_DIR/deploy/daemon/deploy-vps.sh" "$ROOT_DIR/$OUT_DIR/deploy-vps.sh"
chmod 755 "$ROOT_DIR/$OUT_DIR/deploy-vps.sh"

TARBALL="$ROOT_DIR/$OUT_DIR/oxide-os-vps-bundle.tar.gz"
tar -czf "$TARBALL" -C "$ROOT_DIR/$OUT_DIR" oxide-os oxide-os.env oxide-os.service deploy-vps.sh

BIN_SIZE="$(du -h "$ROOT_DIR/$OUT_DIR/oxide-os" | awk '{print $1}')"
TAR_SIZE="$(du -h "$TARBALL" | awk '{print $1}')"

ok "Single-binary release ready!"
cat <<EOF

================================================================================
  Oxide-OS Pure Rust Single-Binary VPS Bundle Ready (${OUT_DIR}/)
================================================================================
  Binary   : ${OUT_DIR}/oxide-os (${BIN_SIZE} — API + SurrealKV + embedded ${FRONTEND} UI + TLS 1.3)
  Config   : ${OUT_DIR}/oxide-os.env
  Daemon   : ${OUT_DIR}/oxide-os.service
  Bundle   : ${OUT_DIR}/oxide-os-vps-bundle.tar.gz (${TAR_SIZE})

  Deploy to Staging (192.168.100.121) or Iranian NVMe VPS (Zero Nginx / Zero Docker / Zero Compiler):
    scp ${OUT_DIR}/oxide-os-vps-bundle.tar.gz root@YOUR_VPS_IP:/tmp/
    ssh root@YOUR_VPS_IP 'mkdir -p /tmp/oxide && tar -xzf /tmp/oxide-os-vps-bundle.tar.gz -C /tmp/oxide && sudo bash /tmp/oxide/deploy-vps.sh && rm -rf /tmp/oxide /tmp/oxide-os-vps-bundle.tar.gz'
================================================================================
EOF

if [[ -n "$PUSH_HOST" ]]; then
  if ! [[ "$PUSH_HOST" =~ ^[A-Za-z0-9._-]+@[A-Za-z0-9._:-]+$ ]]; then
    err "Invalid --push target '$PUSH_HOST'. Expected format: user@host"
  fi
  log "Uploading bundle to ${PUSH_HOST} and activating oxide-os daemon..."
  scp "$TARBALL" "${PUSH_HOST}:/tmp/oxide-os-vps-bundle.tar.gz"
  ssh "$PUSH_HOST" 'mkdir -p /tmp/oxide && tar -xzf /tmp/oxide-os-vps-bundle.tar.gz -C /tmp/oxide && sudo bash /tmp/oxide/deploy-vps.sh && rm -rf /tmp/oxide /tmp/oxide-os-vps-bundle.tar.gz'
  ok "Deployed and verified on ${PUSH_HOST}!"
fi
