# Ost-ory — Test cases

Format: ID · Spec ref · description · type (auto/manual) · status (planned/implemented/passing/failing).

## UI

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-UI-01 | S-UI-01 | Default theme: background #FFFFFF, text #000000 | auto | planned |
| T-UI-02 | S-UI-02 | Every fg/bg pair in each theme ≥ 4.5:1 (computed WCAG ratio) | auto | planned |
| T-UI-03 | S-UI-03 | Interactive control raises contrast; change applied live | manual/auto | planned |
| T-UI-04 | S-UI-03 | Config file setting loads and applies contrast level | auto | planned |
| T-UI-05 | S-UI-04 | Presets AA/AAA/Max give all pairs ≥ 4.5 / 7 / 21 | auto | planned |
| T-UI-06 | S-UI-05 | Custom ratio < 4.5 rejected or clamped to 4.5 | auto | planned |

## CI

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-CI-01 | S-CI-01 | Every `uses:` in workflows references 40-hex SHA (except local `./`) | auto | planned |
| T-CI-02 | S-CI-02 | Every pinned `uses:` has `# vX.Y.Z` comment | auto | planned |
| T-CI-03 | S-CI-04 | Every unpinned/non-latest action has reason comment + Spec §3.1 entry | manual | planned |
| T-CI-04 | S-CI-05 | `.github/dependabot.yml` contains `github-actions` ecosystem | auto | planned |

## Process

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-PROC-01 | S-PROC-07.6 | Crosscheck filename matches `Crosscheck-YYYY-MM-DD-nn.md`, nn sequential per day | manual | planned |
| T-PROC-02 | S-PROC-08 | Release tag preceded by crosscheck file same/earlier day | manual | planned |
