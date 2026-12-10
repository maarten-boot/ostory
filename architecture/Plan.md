# Ost-ory — Plan

## Done

- Git repo; docs skeleton (Spec, Plan, TestCases, Changes, Conversation logs, DependencyReview).
- Spec: process (S-PROC), UI (S-UI), CI (S-CI), security (S-SEC), functional (S-FUN); open questions resolved.
- Tech stack chosen (Spec §4.1a); MIT; Svelte; Linux/Windows/macOS.
- S-SEC checks: direct + transitive npm on secure.software; crates via cargo metadata, cargo audit, cargo deny. Findings F-01..F-10 decided.
- Scaffold Tauri 2 + Svelte 5 (branch `scaffold`): tab shell, theme presets AA/AAA/Max, configurable tab order/visibility, settings.json.
- Crosscheck 2026-12-10-01 and its fixes (B-01..B-03, M-01..M-09, E-01..E-02).
- Tests: vitest 19/19, cargo test 6/6, svelte-check clean.

## GitHub write actions needed (user, S-PROC-09)

- [x] Push branches main/scaffold/architecture (2026-12-10; repo recreated as SHA-1, origin via SSH).
- [ ] Push new local commits on `scaffold`/`architecture`: `git push origin scaffold architecture`

## Next

- [x] Bundle identifier `io.github.maarten-boot.ostory`; GitHub remote maarten-boot/ostory.
- [ ] Manual UI test: tab drag, Alt+Arrow, hide, persistence across restart (T-UI-08 UI, T-UI-13).
- [ ] Contrast preset selector in UI + custom ratio + `theme` in settings.json (S-UI-03/04).
- [ ] CI (Linux/Windows/macOS): vitest, svelte-check, cargo test, cargo audit/deny; SHA-pinned actions (S-CI-01..04); Dependabot for github-actions, npm, cargo (S-CI-05).
- [ ] Project file format + manifest (S-FUN-16); then per-project tab override (S-UI-07).
- [ ] Architecture outline (components, data flow).

## Later / before first release

- [ ] THIRD-PARTY-NOTICES generation (F-09 obligation).
- [ ] Real app icon.
- [ ] Playwright UI e2e; WebdriverIO smoke (Linux/Windows).
- [ ] Merge `scaffold` → `main` (on request).

## Release procedure

1. Crosscheck (S-PROC-07) incl. S-SEC check; resolve or explicitly override blockers (S-PROC-08, S-SEC-05).
2. Move `[Unreleased]` in Changes.md to new version section.
3. Tag release.
