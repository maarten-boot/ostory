# Ost-ory — Plan

## Done

- Git repo; docs skeleton (Spec, Plan, TestCases, Changes, Conversation logs, DependencyReview).
- Spec: process (S-PROC), UI (S-UI), CI (S-CI), security (S-SEC), functional (S-FUN); open questions resolved.
- Tech stack chosen (Spec §4.1a); MIT; Svelte; Linux/Windows/macOS.
- S-SEC checks: direct + transitive npm on secure.software; crates via cargo metadata, cargo audit, cargo deny. Findings F-01..F-10 decided.
- Scaffold Tauri 2 + Svelte 5 (branch `scaffold`): tab shell, theme presets AA/AAA/Max, configurable tab order/visibility, settings.json.
- Crosscheck 2026-12-10-01 and its fixes (B-01..B-03, M-01..M-09, E-01..E-02).
- Tests: vitest 44/44, cargo test 6/6, svelte-check clean.

## GitHub write actions needed (user, S-PROC-09)

- [x] Push branches main/scaffold/architecture (2026-12-10; repo recreated as SHA-1, origin via SSH).
- [ ] Push new local commits incl. CI (token/SSH key needs workflow scope for `.github/workflows`): `git push origin scaffold architecture`
- [ ] Check Actions tab: CI run green; enable Dependabot version updates if not auto-enabled (Settings → Code security).

## Next

- [x] Bundle identifier `io.github.maarten-boot.ostory`; GitHub remote maarten-boot/ostory.
- [x] Manual UI test Linux: drag, Alt+Arrow, order persists (T-UI-08 UI, T-UI-13) — 2026-12-10.
- [ ] Manual UI rest: skip-hidden Alt+Arrow, hidden persists, broken settings.json quarantine; Windows/macOS.
- [x] Contrast preset selector + custom ratio + `theme` in settings.json (S-UI-03/04/12/13) — 2026-12-10.
- [x] Manual test T-UI-03 (contrast control live + persists) — 2026-12-10 Linux.
- [x] CI workflow + Dependabot written (S-CI-01..07), pin tests T-CI-01/02/04 automated.
- [ ] First CI run green (T-CI-05) — after user push.
- [x] Node ≥ 22.12 on user's Ubuntu 24.04 host.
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
