# Ost-ory — Plan

## Done

- [x] Git repo, `main` initial commit, branch `architecture`.
- [x] Docs skeleton: Spec, Plan, TestCases, Changes, Conversation log.
- [x] Process, UI, CI rules recorded in Spec.md (S-PROC, S-UI, S-CI).

## Next

- [ ] User describes scenario → functional spec (S-FUN-*).
- [ ] Choose tech stack, test framework.
- [ ] Architecture outline (components, data flow).
- [ ] If CI added: workflows with SHA-pinned actions (S-CI-01..04) + Dependabot (S-CI-05).
- [ ] If UI added: theme/contrast module + config file (S-UI-01..05).

## Release procedure

1. Crosscheck (S-PROC-07); resolve or explicitly override blockers (S-PROC-08).
2. Move `[Unreleased]` in Changes.md to new version section.
3. Tag release.
