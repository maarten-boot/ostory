# Ost-ory — Specification

Status: draft. Functional scenario not yet described.

IDs: `S-PROC-nn` process, `S-UI-nn` user interface, `S-CI-nn` CI/CD, `S-FUN-nn` functional (scenario, TBD).

## 1. Process

- **S-PROC-01** Conversation log in `architecture/Conversation-YYYY-MM-DD.md`, one file per day, summarized exchanges.
- **S-PROC-02** `architecture/Spec.md` and `architecture/Plan.md` kept up to date; after significant changes Claude suggests a crosscheck.
- **S-PROC-03** Test cases in `architecture/TestCases.md`, each traced to a Spec ID.
- **S-PROC-04** Changes between releases in `architecture/Changes.md`, Keep-a-Changelog style.
- **S-PROC-05** Docs live on git branch `architecture`.
- **S-PROC-06** Input review: user sentences with errors/uncertainties get proposed corrections; Claude waits for confirmation.
- **S-PROC-07** Crosscheck, triggered by "crosscheck" / "do a crosscheck":
  1. Inspect all code, match against Spec.md and Plan.md.
  2. Inspect Spec.md and Plan.md, check against code.
  3. Verify all examples (doc snippets, configs, `examples/`) match code, Spec, Plan.
  4. Check TestCases.md against code and actual tests.
  5. Run test suite; report pass/fail per test.
  6. Save to `architecture/Crosscheck-YYYY-MM-DD-nn.md`, `nn` two-digit, restarts at `01` daily.
  7. Propose missing examples; add only after user OK.
  8. Suggest other improvements.
  9. Mismatches code ↔ docs: propose fix, wait for user OK before changing either side.
  10. Post short summary in chat.
- **S-PROC-08** Crosscheck mandatory before each release. Failing tests or open mismatches block release unless user explicitly overrides.

## 2. User interface (GUI and TUI)

- **S-UI-01** Default: white background, black text.
- **S-UI-02** Every foreground/background pair (text, borders, focus indicators, disabled states, icons) reaches WCAG contrast ratio ≥ 4.5:1.
- **S-UI-03** User can raise contrast interactively (in-app control) and via config file.
- **S-UI-04** Presets: AA (4.5:1), AAA (7:1), Max (21:1, pure black/white), plus custom minimum ratio.
- **S-UI-05** Contrast never below 4.5:1; custom values < 4.5 rejected/clamped.

## 3. CI/CD

- **S-CI-01** Third-party CI actions/reusable steps (GitHub Actions, GitLab CI components, etc.) pinned to full 40-char commit SHA.
- **S-CI-02** Version comment after SHA, e.g. `uses: actions/checkout@<sha> # v4.2.2`.
- **S-CI-03** Use latest stable (non-pre-release) version compatible with runner and other steps.
- **S-CI-04** When pinning or latest version impossible: reason as inline comment in workflow and listed in §3.1 below.
- **S-CI-05** Dependabot keeps pinned SHAs updated (`.github/dependabot.yml`, ecosystem `github-actions`).

### 3.1 Pinning exceptions

None yet.

## 4. Functional

TBD — awaiting scenario.
