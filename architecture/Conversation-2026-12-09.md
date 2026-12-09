# Conversation 2026-12-09

1. **User**: setup rules — conversation log, Plan/Spec, test cases, crosscheck suggestions, input review, `architecture/` folder, git repo, Changes.md.
   **Claude**: dir empty, no git. Proposed: Tests file name, docs branch, name check, Keep-a-Changelog, summarized log.
2. **User**: GUI/TUI — white bg, black text, contrast ≥ 4.5:1, user can raise contrast interactively/config.
   **Claude**: proposed "contrast ratio" wording, fg/bg pairs, presets AA/AAA/Max + custom, floor 4.5:1.
3. **User**: pin CI actions to commit SHA, latest workable version, explain exceptions.
   **Claude**: proposed full SHA + version comment, latest stable, inline reason + Spec entry, Dependabot/Renovate.
4. **User**: crosscheck procedure (code ↔ Spec/Plan, examples, TestCases.md, run tests, `Crosscheck-YYYY-MM-DD-nn.md`, chat summary, before each release).
   **Claude**: fixed typo Planmd; proposed TestCases.md name, examples need OK, release gate, numbering.
5. **User**: "all yes".
   **Claude**: git init (`main` + branch `architecture`), created Spec.md, Plan.md, TestCases.md, Changes.md, this log. Dependabot chosen (first option).
