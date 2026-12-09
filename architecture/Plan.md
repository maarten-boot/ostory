# Ost-ory — Plan

## Done

- [x] Git repo, `main` initial commit, branch `architecture`.
- [x] Docs skeleton: Spec, Plan, TestCases, Changes, Conversation log.
- [x] Process, UI, CI rules recorded in Spec.md (S-PROC, S-UI, S-CI).

## Next

- [x] User describes scenario → functional spec draft (S-FUN-01..18).
- [x] Resolve open questions Q-01..Q-04 in Spec §4.7.
- [x] Functional test cases T-FUN-01..22.
- [x] Platform: Tauri desktop first (S-FUN-01).
- [x] Tech stack chosen (Spec §4.1a), MIT, Svelte, Linux/Windows/macOS.
- [x] Dependency security rules S-SEC-01..07, DependencyReview.md.
- [x] First S-SEC check of chosen libraries (direct npm).
- [x] Scaffold Tauri 2 + Svelte 5 on branch `scaffold`.
- [x] S-SEC check scaffold lockfiles: npm transitive done; crates licenses done; crates advisories done (cargo audit/deny).
- [x] npm ci, cargo build, tests: vitest 6/6 pass, svelte-check 0/0, cargo test 0 tests ok.
- [x] Configurable top-level tab order + hiding (S-UI-06..10), per-user settings.json.
- [ ] Per-project tab override (S-UI-07) once project format exists.
- [ ] Contrast preset selector in UI + `theme` in settings.json (S-UI-03/04).
- [ ] CI workflow (Linux/Windows/macOS) with SHA-pinned actions, Dependabot, cargo audit/deny.
- [ ] Merge `architecture` + `scaffold` → `main` (on request).
- [ ] Project file format + manifest.
- [ ] Architecture outline (components, data flow).
- [ ] If CI added: workflows with SHA-pinned actions (S-CI-01..04) + Dependabot (S-CI-05).
- [ ] If UI added: theme/contrast module + config file (S-UI-01..05).

## Release procedure

1. Crosscheck (S-PROC-07) incl. S-SEC check; resolve or explicitly override blockers (S-PROC-08, S-SEC-05).
2. Move `[Unreleased]` in Changes.md to new version section.
3. Tag release.
