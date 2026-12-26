.PHONY: build dev release test clippy fmt e2e e2e-release

# Build single monolithic binary (Dioxus 0.7 fullstack + embedded SurrealDB 4.1.5)
build:
	dx build --fullstack --platform web --force-sequential

release:
	dx build --fullstack --platform web --release --force-sequential

dev:
	dx serve --platform web

test:
	cargo test --workspace

clippy:
	cargo clippy --workspace --all-targets -- -D warnings

fmt:
	cargo fmt --check

e2e:
	OXIDE_BASE_URL=$${OXIDE_BASE_URL:-http://127.0.0.1:8080} npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs

e2e-release: release
	@bash -c 'set -e; SURREALDB_URL=mem:// IP=127.0.0.1 PORT=18090 ./target/dx/oxide-os/release/web/server > /tmp/oxide_e2e_release.log 2>&1 & PID=$$!; trap "kill $$PID 2>/dev/null || true; wait $$PID 2>/dev/null || true" EXIT; for i in $$(seq 1 40); do curl -fsS http://127.0.0.1:18090/ >/dev/null 2>&1 && break; sleep 0.5; done; OXIDE_BASE_URL=http://127.0.0.1:18090 npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs'
