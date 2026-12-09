# Ost-ory

Desktop app (Tauri 2 + Svelte 5) that combines text, pictures, sheets and code into a story.

- Docs: `architecture/` (Spec, Plan, TestCases, Changes, DependencyReview, Crosschecks, Conversation logs).
- Dev: `npm ci` (install scripts disabled via `.npmrc`), `npm test`, `npm run check`, `npm run tauri dev`.
- Rust: `cd src-tauri && cargo test && cargo audit && cargo deny check`.
- Tip: on network filesystems set `CARGO_TARGET_DIR` to a local disk for faster builds.
