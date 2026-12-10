# Ost-ory — Plan

## Done

- Git repo; docs skeleton (Spec, Plan, TestCases, Changes, Conversation logs, DependencyReview).
- Spec: process (S-PROC), UI (S-UI), CI (S-CI), security (S-SEC), functional (S-FUN); open questions resolved.
- Tech stack chosen (Spec §4.1a); MIT; Svelte; Linux/Windows/macOS.
- S-SEC checks: direct + transitive npm on secure.software; crates via cargo metadata, cargo audit, cargo deny. Findings F-01..F-10 decided.
- Scaffold Tauri 2 + Svelte 5 (branch `scaffold`): tab shell, theme presets AA/AAA/Max, configurable tab order/visibility, settings.json.
- Crosscheck 2026-12-10-01 and its fixes (B-01..B-03, M-01..M-09, E-01..E-02).
- Bundle identifier `io.github.maarten-boot.ostory`; GitHub repo maarten-boot/ostory (SHA-1), branches pushed.
- CI workflow (3 OS) + Dependabot (S-CI-01..07); pin tests; fmt/clippy; npm licence check. First green run 48519385105 (2026-12-10).
- Node ≥ 22.12 guard (`engines`, `engine-strict`, `.nvmrc`).
- Contrast selector: presets + custom ratio + `settings.theme` (S-UI-03/04/12..14).
- Manual UI tests on Linux: T-UI-03, T-UI-08 (UI), T-UI-13.
- Crosscheck 2026-12-10-02 and its fixes (M-01..M-09, X-01..X-02, I-01..I-06).
- Tests: vitest 56/56, cargo test 19/19, svelte-check clean, fmt/clippy clean, licence checks ok.

## GitHub write actions needed (user, S-PROC-09)

- [x] Push branches main/scaffold/architecture (2026-12-10; repo recreated as SHA-1, origin via SSH).
- [x] Push CI commits (2026-12-10).
- [x] Push crosscheck-02 fixes; CI green (run 48519385105).
- [ ] Enable Dependabot version updates if not auto-enabled (Settings → Code security); check under Insights → Dependency graph → Dependabot.
- [ ] Rerun macOS job of run 48572433757 (no runner, cancelled twice): `gh run rerun 48572433757 -R maarten-boot/ostory --failed`; if it hangs again → switch to macos-15.

## Next

- [ ] Manual UI rest: skip-hidden Alt+Arrow, hidden persists, broken settings.json quarantine, invalid theme warning, T-UI-17; Windows/macOS.
- [x] Project format + manifest + trees + per-project tab override (S-FUN-29..35, S-UI-07) — 2026-12-10.
- [ ] Manual tests T-PRJ-06..08.
- [x] S-FUN-36 clarified: Timeframe tab = project schedule (milestones, constraints, optional Gantt); S-FUN-37 event log later.
- [ ] Native folder dialog (`tauri-plugin-dialog`; S-SEC check first).
- [x] Text editor + markdown preview + autosave + conflict handling + New item/Refresh (S-FUN-38..40) — 2026-12-10.
- [x] T-TXT-07 pass (Linux dev).
- [x] T-TXT-08 pass (Linux release).
- [x] Block webview context menu in release builds (S-UI-15) — 2026-12-10.
- [x] T-UI-20 pass (Linux release).
- [ ] Windows/macOS release: right-click menu blocked; check F5/Ctrl+R do not reload (WebView2 may) — block only if they do.
- [ ] File watcher for automatic tree refresh (optional).
- [ ] Open links from preview in system browser (needs opener plugin → S-SEC).
- [ ] Code-split CodeMirror (bundle 680 kB) — low priority for a desktop app.
- [ ] Embeds rendering (S-FUN-35), then Picture/Sheet/Code viewers.
- [ ] Architecture outline (components, data flow).

## Later / before first release

- [ ] THIRD-PARTY-NOTICES generation (F-09 obligation).
- [ ] Real app icon (placeholder set generated from icons/icon.png via `tauri icon`: 32/128/256 png, .ico, .icns).
- [ ] Playwright UI e2e; WebdriverIO smoke (Linux/Windows).
- [ ] Merge `scaffold` → `main` (on request).

## Release procedure

1. Crosscheck (S-PROC-07) incl. S-SEC check; resolve or explicitly override blockers (S-PROC-08, S-SEC-05).
2. Move `[Unreleased]` in Changes.md to new version section.
3. Tag release.
