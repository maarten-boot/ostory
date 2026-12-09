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
- [ ] Choose frontend framework, libraries (Mermaid, Graphviz WASM, draw.io embed, editor, grid, PDF engine), test framework.
- [ ] Project file format + manifest.
- [ ] Architecture outline (components, data flow).
- [ ] If CI added: workflows with SHA-pinned actions (S-CI-01..04) + Dependabot (S-CI-05).
- [ ] If UI added: theme/contrast module + config file (S-UI-01..05).

## Release procedure

1. Crosscheck (S-PROC-07); resolve or explicitly override blockers (S-PROC-08).
2. Move `[Unreleased]` in Changes.md to new version section.
3. Tag release.
