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
- Node ≥ 22.12 required (`engines`, `engine-strict`, `.nvmrc`).

### Fixed
- Alt+Arrow tab move now skips hidden tabs (B-01).
- Broken settings.json is moved aside instead of being overwritten (B-02).
- Contrast checks cover panel, focus ring and disabled colours (B-03).

### Security
- Production CSP without 'unsafe-inline' for styles.
