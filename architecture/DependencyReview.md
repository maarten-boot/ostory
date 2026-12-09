# Dependency review (S-SEC)

Source: https://secure.software (Spectra Assure Community); fallback `cargo audit` / `cargo deny` for uncovered ecosystems.

Status values: `clean`, `info` (non-blocking notes only), `pending`, `override-ok`, `rejected`.

## Direct dependencies — pre-check 2026-12-09 (latest versions)

| Package | Version | Verdict | License | Notes | Status |
|---|---|---|---|---|---|
| svelte | 5.60.2 | pass | MIT | 1 removal incident (3.0.0-beta.24, old); hunting TH16132, TH16102 (Unicode chars) | info |
| @tauri-apps/api | 2.13.0 | pass | **unknown** (header) | TH30106 low popularity | pending (F-03) |
| @tauri-apps/cli | 2.13.0 | pass | **unknown** (header) | TH30106 | pending (F-03) |
| @sveltejs/vite-plugin-svelte | 7.3.3 | pass | MIT | — | clean |
| vite | 8.4.2 | pass | MIT | published 1 day ago, "still in review"; TH16129, TH16102 | info (recheck at scaffold) |
| typescript | 7.0.2 | pass | Apache-2.0 | 3 removal incidents (latest on 1.9.0) | info |
| svelte-check | 4.7.9 | pass | MIT | TH16129, TH30106, TH17119 | info |
| codemirror | 6.0.2 | pass | MIT | — | clean |
| @codemirror/view | 6.44.2 | pass | MIT | — | clean |
| @codemirror/state | 6.7.6 | pass | MIT | — | clean |
| @codemirror/lang-markdown | 6.5.3 | pass | MIT | TH30106 | info |
| @codemirror/lang-python | 6.2.1 | pass | MIT | TH30106 | info |
| @codemirror/lang-cpp | 6.0.3 | pass | MIT | TH30106 | info |
| @codemirror/lang-rust | 6.0.2 | pass | MIT | TH30106 | info |
| @codemirror/lang-go | 6.0.1 | pass | MIT | — | clean |
| markdown-it | 15.0.3 | pass | MIT | — | clean |
| mermaid | 12.4.1 | **warning** | MIT | 2 medium CVEs in bundled DOMPurify | override-ok (F-01) |
| @hpcc-js/wasm | 2.38.1 | **warning** | Apache-2.0 | 4 plaintext URL credentials (SQ34302) | rejected (F-02) |
| @hpcc-js/wasm-graphviz | 1.32.1 | pass | Apache-2.0 | 0 deps; published 1 day ago, "still in review" | info (recheck at scaffold) |
| @formulajs/formulajs | 4.6.1 | pass | MIT | TH30106 | info |
| vitest | 5.1.2 | pass | MIT | TH16129, TH17119, TH17115 | info |
| @playwright/test | 1.65.2 | pass | Apache-2.0 | — | clean |
| webdriverio | 10.2.0 | pass | MIT | 3 removal incidents (latest on 4.2.6); TH16129 | info (F-04) |

Hunting issues (TH…) = informational heuristics, non-blocking.

## Findings

| ID | Package | Version | Finding | Assessment | Proposed action | Status | Date / reason (override) |
|---|---|---|---|---|---|---|---|
| F-01 | mermaid | 12.4.1 | CVE-2025-15599, CVE-2026-65901 (DOMPurify XSS, CVSS 5.1, medium, no fix yet) | Real issue. Shared projects (git) may contain hostile diagrams → XSS in Tauri webview, which can reach the IPC. Medium = non-blocking by S-SEC-02. | Accept with mitigations: mermaid `securityLevel: 'strict'`, strict CSP, minimal Tauri capabilities, render in sandboxed iframe; bump when DOMPurify fix lands | pending | |
| F-02 | @hpcc-js/wasm | 2.38.1 | 4 URLs with basic-auth credentials | Probably placeholder/test strings, not verified. | Do not use; use @hpcc-js/wasm-graphviz (clean, 0 deps, only Graphviz needed) | rejected | 2026-12-09, user: replaced by @hpcc-js/wasm-graphviz |
| F-03 | @tauri-apps/api, @tauri-apps/cli | 2.13.0 | License shown "unknown" | Upstream is "Apache-2.0 OR MIT" (dual); likely metadata parse issue. Verify LICENSE files in package at scaffold. | Override-ok after verification | pending (user approved conditional on LICENSE check) | 2026-12-09 |
| F-04 | webdriverio | 10.2.0 | 3 removal incidents (unpublishes, old versions) | Common for big projects; not a risk for current version. Needed only for real-app e2e via tauri-driver (Linux/Windows; no macOS WebDriver). | Adopted for smoke e2e Linux/Windows only | info | 2026-12-09 |

## Coverage gaps

| Ecosystem / package | Gap | Fallback used |
|---|---|---|
| crates.io (tauri, git2, typst, …) | not covered by secure.software | `cargo audit` + `cargo deny` at scaffold |
| diagrams.net offline bundle | not an npm package | GitHub release, SHA-256 pinned, license check manual; scan with secure.software not possible |
| Transitive npm deps | pre-check covered direct deps only | full lockfile check at scaffold (step 2) |

## Check log

| Date | Trigger | Method | Scope | Result |
|---|---|---|---|---|
| 2026-12-09 | pre-check before scaffold | web lookup secure.software | 23 direct npm packages | 21 pass, 2 warning (F-01, F-02), 1 license unknown (F-03) |
