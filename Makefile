.PHONY: build dev release test clippy fmt e2e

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
