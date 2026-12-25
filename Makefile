.PHONY: build dev test clippy fmt e2e release

# Compile single monolithic binary (Dioxus 0.7 WASM + Actix-Web 4.25 + SurrealDB 4.1.5)
release:
	bash deploy/build-release.sh --frontend=dioxus

build:
	cargo build --workspace

dev:
	cargo run -p oxide-actix-backend

test:
	cargo test -p oxide-shared -p oxide-actix-backend

clippy:
	cargo clippy --workspace --all-targets -- -D warnings

fmt:
	cargo fmt --check

e2e:
	OXIDE_BASE_URL=$${OXIDE_BASE_URL:-http://127.0.0.1:8080} npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs
