# Ost-ory

Desktop app (Tauri 2 + Svelte 5) that combines text, pictures, sheets and code into a story.

- License: MIT (`LICENSE`); third-party licences in `THIRD-PARTY-NOTICES.txt`.
- Docs: `architecture/` (Architecture outline, Spec, Plan, TestCases, Changes, DependencyReview, Crosschecks, Conversation logs).

## Requirements

- Node.js ≥ 22.12 (`.nvmrc`; `npm ci` refuses older versions). Ubuntu 24.04 apt ships 18.x → install Node 22 from nodejs.org.
- Rust ≥ 1.94 via rustup (`rust-version` in `src-tauri/Cargo.toml`); distro packages are often too old.
- Linux: `build-essential pkg-config libwebkit2gtk-4.1-dev librsvg2-dev libxdo-dev libssl-dev`.

## Develop

- `make help` lists shortcuts: `make run` (tauri dev), `make test` (vitest + cargo test), `make release`, `make ci` (all CI checks on Linux).
- `npm ci` (install scripts disabled via `.npmrc`), `npm test`, `npm run check`, `npm run licenses`.
- `THIRD-PARTY-NOTICES.txt` is generated: after any dependency change (also Dependabot PRs) or version bump run `make notices` and commit the file, else CI fails. `make release` also adds the system-library notices and the AppStream metadata to the Linux AppImage and writes `<AppImage>.sources.tar` (Debian source packages of the bundled libraries, LGPL/GPL; downloaded without root, cached in `src-tauri/target/appimage-sources/`, about 600 MiB). Debian/Ubuntu build machine, network access, `appstream` installed so the metadata is validated. Upload AppImage, its notices copy and the sources tar to the same release.
- The diagram renderer `public/sandbox/diagram.js` is generated (gitignored): `npm run dev` / `npm run build` build it first (`npm run build:sandbox`). Plain `vite` without it → "diagram renderer did not start".
- `npm run check:sandbox` (Linux, after `npm run build`): diagram sandbox check in a real WebKitGTK webview (needs python3-gi, WebKit2 4.1, xvfb).
- `npm run tauri dev` — stop with Ctrl+C in the terminal (closing the window leaves the dev watcher running).
- Rust: `cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test && cargo audit && cargo deny check`.
- CI: `.github/workflows/ci.yml` (Linux/Windows/macOS); Dependabot for actions, npm, cargo.

## Tips

- Network filesystems: set `CARGO_TARGET_DIR` to a local disk for faster builds.
- TLS-intercepting company proxy: trust the system CA bundle (user level, never in the repo):
  `npm config set cafile /etc/ssl/certs/ca-certificates.crt` and
  `export NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt`. cargo/git/curl use the system store already.
