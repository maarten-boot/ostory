# Ost-ory — shortcuts. Targets mirror the CI workflow (.github/workflows).
# Needs: Node >= 22.12 (see .nvmrc), Rust >= 1.94; for check-sandbox: xvfb-run + python3-gi + WebKitGTK 4.1.

CARGO_DIR := src-tauri

.PHONY: help install run dev build release test test-js test-rust check lint fmt \
        audit licenses notices notices-check check-sandbox ci clean

help: ## List targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

install: ## npm ci (exact lockfile)
	npm ci

run: ## Run the app in dev mode (tauri dev, hot reload)
	npm run tauri dev

dev: run ## Alias for run

build: ## Frontend build only (sandbox frame + vite)
	npm run build

# tauri::generate_context! embeds ../dist, so cargo needs a frontend build (C9-01); built once if missing.
dist/index.html:
	npm run build

release: ## Release build (tauri build) + AppImage notices, AppStream, source package (S-FUN-51..53)
	rm -rf src-tauri/target/release/bundle/appimage_deb src-tauri/target/release/bundle/appimage/*.AppDir # Tauri reuses these: removed files would stay
	rm -f src-tauri/target/release/bundle/appimage/*.AppImage src-tauri/target/release/bundle/appimage/*.THIRD-PARTY-NOTICES-APPIMAGE.txt src-tauri/target/release/bundle/appimage/*.sources.tar # C11-01: no AppImage of an older version
	npm run tauri build
	node scripts/appimage-notices.mjs
	node scripts/appimage-sources.mjs

test: test-js test-rust ## All unit tests (vitest + cargo test)

test-js: ## vitest
	npm test

test-rust: dist/index.html ## cargo test
	cd $(CARGO_DIR) && cargo test --locked

check: ## svelte-check (types)
	npm run check

lint: dist/index.html ## cargo fmt --check + clippy
	cd $(CARGO_DIR) && cargo fmt --check
	cd $(CARGO_DIR) && cargo clippy --locked --all-targets -- -D warnings

fmt: ## cargo fmt (writes)
	cd $(CARGO_DIR) && cargo fmt

audit: ## npm audit + cargo audit + cargo deny
	npm audit --audit-level=high
	cd $(CARGO_DIR) && cargo audit
	cd $(CARGO_DIR) && cargo deny check

licenses: ## npm licence check (S-FUN-25)
	npm run licenses

notices: build ## Regenerate THIRD-PARTY-NOTICES.txt (S-FUN-50; needs cargo)
	node scripts/third-party-notices.mjs

notices-check: build ## Fail if THIRD-PARTY-NOTICES.txt is out of date
	node scripts/third-party-notices.mjs --check

check-sandbox: build ## WebKit sandbox check (Linux, headless via xvfb)
	xvfb-run -a /usr/bin/python3 scripts/webkit-sandbox-check.py

ci: build test check lint audit licenses notices-check check-sandbox ## Everything CI runs (Linux)

clean: ## Remove build output (dist, cargo target)
	rm -rf dist
	cd $(CARGO_DIR) && cargo clean
