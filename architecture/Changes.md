# Changes

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: SemVer.

## [Unreleased]

### Added
- Project skeleton, architecture docs (Spec, Plan, TestCases, Changes, Conversation log).
- Process, UI contrast and CI pinning requirements.
- Functional spec draft (S-FUN-01..23) and test cases (T-FUN-01..22).
- Tech stack, MIT license, target OSes.
- Dependency security rules (S-SEC) and DependencyReview.md.
- Tauri 2 + Svelte 5 scaffold: tabbed shell, WCAG theme module with AA/AAA/Max presets.
- Configurable tab order and visibility (drag, Alt+Arrow, settings.json).
- CI workflow (frontend, cargo test on Linux/Windows/macOS, cargo audit/deny), Dependabot (actions, npm, cargo), pin tests.
- Contrast selector in tab bar: AA, AAA, Max, Custom minimum ratio; saved in settings.json (`theme`).
- npm licence check (`npm run licenses`), cargo fmt/clippy in CI; Spec examples tested from Spec.md.
- Projects: New/Open/Close, recent list, reopen last project; `ostory.toml` manifest; tree per tab with `_order`; per-project tab order; path confinement for all project file access.
- Text editor (CodeMirror 6) for all text items: autosave, Ctrl+S, conflict detection with reload/overwrite, markdown preview, New item, tree Refresh.
- Node ≥ 22.12 required (`engines`, `engine-strict`, `.nvmrc`).

### Fixed
- Windows build: placeholder icon set incl. `icon.ico` (required by tauri-build on Windows).
- Saved contrast theme applied before first paint (no AA flash); native controls forced light (`color-scheme`).
- Alt+Arrow tab move now skips hidden tabs (B-01).
- Broken settings.json is moved aside instead of being overwritten (B-02).
- Contrast checks cover panel, focus ring and disabled colours (B-03).

### Security
- Production CSP without 'unsafe-inline' for styles.
