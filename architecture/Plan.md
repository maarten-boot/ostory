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
- Project format + manifest + trees + per-project tab override (S-FUN-29..35, S-UI-07).
- S-FUN-36/37 clarified (Timeframe tab = project schedule; event log later).
- Text editor + markdown preview + autosave + conflicts + New item/Refresh (S-FUN-38..40); T-TXT-07 (Linux dev), T-TXT-08 (Linux release) pass.
- Release context-menu guard (S-UI-15); T-UI-20 pass (Linux release).
- Crosscheck 2026-12-10-03 and its fixes (C3-01..C3-19): editor save safety, SPDX parser, reserved names, embed lines, manifest sub-key warnings, tree limits, temp file name; Spec §4.2a Editing.
- Tests (after crosscheck 03): vitest 66/66, cargo test 22/22, svelte-check clean, fmt/clippy clean, licence checks ok.
- T-TXT-09 pass (Linux dev).
- Native folder dialog "Browse…" (tauri-plugin-dialog 2.9.0, F-13; MSRV 1.94) — 2026-12-10.
- T-PRJ-12 pass (Linux); Windows/macOS later.
- Embed rendering for text types (S-FUN-41) — 2026-12-11.
- T-EMB-03 pass (Linux); nested embed depth 1 confirmed by user.
- Per-tab remembered open item (S-UI-16) — 2026-12-11.
- T-UI-21 pass (Linux, session).
- Remembered items kept across restarts (S-UI-16, `projectState`) — 2026-12-11.
- T-UI-23 pass (Linux).
- User machine builds with Rust ≥ 1.94 (dialog build ran, T-PRJ-12).
- Crosscheck 2026-12-11-04 and its fixes (C4-01..C4-12). T-UI-24 pass (Linux).
- Pictures step 1: SVG/raster view, SVG preview, picture embeds (S-FUN-42) — 2026-12-11. T-PIC-04 pass (Linux).
- Mermaid spike S-FUN-43 (sandbox frame) — T-PIC-07 pass (Linux release).
- Crosscheck 2026-12-11-05 and its fixes (C5-01..C5-21) — 2026-12-11.
- Graphviz S-FUN-44 — T-PIC-12 pass. Crosscheck 2026-12-11-06 and its fixes (C6-01..C6-19), rendering feedback — 2026-12-11.
- Tests: vitest 96/96, cargo test 23/23, svelte-check clean, fmt/clippy clean, licence checks ok, `npm run check:sandbox` PASS (Linux).

## GitHub write actions needed (user, S-PROC-09)

- [x] Push branches main/scaffold/architecture (2026-12-10; repo recreated as SHA-1, origin via SSH).
- [x] Push CI commits (2026-12-10).
- [x] Push crosscheck-02 fixes; CI green (run 48519385105).
- [ ] Enable Dependabot version updates if not auto-enabled (Settings → Code security); check under Insights → Dependency graph → Dependabot.
- [x] macOS runner gap (run 48572433757) resolved itself; runs 48633991884 and 48636361160 green on all OS.
- [x] Push crosscheck-03 fixes.

## Next

- [ ] Manual UI rest: skip-hidden Alt+Arrow, hidden persists, broken settings.json quarantine, invalid theme warning, T-UI-17; Windows/macOS.
- [ ] Manual tests T-PRJ-06..08.

- [ ] Windows/macOS release: delete to the Recycle Bin in the app (T-DEL-04 Windows part; CI already trashes a verbatim path); mailto link opens the mail client (T-LNK-05, C12-13); right-click menu blocked; check F5/Ctrl+R do not reload (WebView2 may) — block only if they do. Windows: user, after the first alpha release; macOS: waits (user has no Mac), 2026-12-13.
- [ ] File watcher for automatic tree refresh (optional).
- [x] **Open links from preview in system browser (S-FUN-54, 2026-12-13, user: next)** — Rust-only: own command `open_link(url)` validates (http/https/mailto only, no control chars/whitespace, length cap), then `open::that_detached`; no npm package, no new webview permission.
  1. [x] Candidates (2026-12-13): tauri-plugin-opener 2.7.3 (+40 crates, zbus) not chosen; open 5.4.5 (+3 crates: open, is-wsl, is-docker; MIT) chosen; source read (Windows via PowerShell env var, no `cmd` without `insecure` feature). DependencyReview "Link opener candidates".
  2. [x] Check (2026-12-13): crates not on secure.software → cargo audit + cargo deny on scratch copy: 0 vulns, deny ok, no finding.
  3. [x] Added `open = "=5.4.5"` (user OK 2026-12-13): Cargo.lock +3 = the checked crates (format kept at v3); cargo audit/deny ok; THIRD-PARTY-NOTICES 209 crates.
  4. [x] 2026-12-13: `src-tauri/src/link.rs` (`check`) + async `open_link` (`spawn_blocking`, `that_detached`); `src/lib/link.ts` (`openLink`, `linkOf`); Editor preview click + middle click, note "Link not opened: …" 6 s; Spec S-FUN-54 (S-FUN-40), T-LNK-01/02 auto, T-LNK-03 manual, Changes, Architecture.
  5. [x] T-LNK-03 manual test: pass (user, 2026-12-13).
  6. [x] Crosscheck-2026-12-13-02 fixes C12-01..03, 05..13 (2026-12-13; C12-04 accepted): mailto fields, scheme lowercase, navigation guard + link drag block; sources script retry/names/`--`/tmp/update message; notices re-prune + root link; prune ties; test regex; Architecture/Spec. [x] T-LNK-05 manual: pass on Linux (user, 2026-12-13).
- [ ] Code-split CodeMirror (bundle 690 kB; warning limit raised to 1 MB) — low priority for a desktop app.

- [x] Pictures step 2a Mermaid spike (S-FUN-43): sandbox design works; T-PIC-07 pass on Linux release 2026-12-11.
- [ ] T-PIC-07 on Windows (WebView2, `http://tauri.localhost`) and macOS release; then remove the sandbox probe panel. (Windows after first alpha; macOS waits — no Mac, user 2026-12-13)
- [ ] T-PIC-21 (D2) on Windows and macOS release: Blob module Worker in the sandboxed frame under WebView2/WKWebView (verified on Linux only, C9-09). (same timing as T-PIC-07)
- [x] Sandbox check in CI (frontend job) — first run 48873369879 PASS (WebKit process sandbox works on runner, no workaround needed).
- [x] Pictures step 2b: Graphviz (S-FUN-44) — 2026-12-11; T-PIC-12 pass (Linux release).
- [x] **Pikchr (S-FUN-45, 2026-12-11/12)** — pictures step 2c, reuse sandbox frame (kind `pikchr`, extensions `.pikchr` + `.pic`). T-PIC-15 pass (Linux release, 2026-12-12).
  - npm candidates (looked up 2026-12-11, not yet checked):
    - `pikchr-js` 0.1.4: 0BSD, no deps, 2026-06, "ported to Javascript", ESM + CJS. Preferred.
    - `pikchr-wasm` 2.0.1: no licence field, 1 dep (function-once), 2023.
    - `pikchr` 0.0.5: native bindings, 2022. Not usable.
  - Steps:
    1. [x] `npm pack` both candidates (inspect only, do not run) — 2026-12-11: pikchr-js 0.1.4 = inline WASM, Pikchr trunk a7f1c35bc0 (current), 0BSD, 0 deps → chosen; pikchr-wasm older Pikchr (2023) → not chosen. Details in DependencyReview "Pikchr candidates".
    2. [x] secure.software lookup → DependencyReview section + check-log row — 2026-12-11: pikchr-js 0.1.4 pass, only TH30106 (low popularity, info), no finding.
    3. [x] Install with user OK — 2026-12-11: pikchr-js 0.1.4 (lockfile +1, files = inspected tarball, audit 0, licences 213 ok).
    4. [x] diagram-frame.ts `render()` case `pikchr`; `diagramKind()` + tests; output through `cleanSvg`/`sizeSvg` — 2026-12-11: `.pikchr` + `.pic` (`.pic` to confirm), lazy load, PLAINTEXT_ERRORS → `pikchrResult()` (error text, empty diagram), WASM crash drops instance; Editor label "Rendering Pikchr diagram…"; T-PIC-14 auto. Not yet run in WebKit (step 5).
    5. [x] WebKit check: normal + hostile Pikchr samples — 2026-12-12: 2 normal + 6 hostile Pikchr samples, PASS (19/19 hostile rendered, clean). Found + fixed: HTML entities from Pikchr labels broke the XML view (`htmlEntitiesToXml`); check's CSS rules scoped to real CSS; result read via `evaluate_javascript` (title truncation hid negative-control results).
    6. [x] Spec S-FUN-45, TestCases T-PIC-14/15, Changes — 2026-12-12; [x] manual test T-PIC-15 in the release build (user, pass 2026-12-12).
- [x] **nomnoml (S-FUN-46, 2026-12-12)** — pictures step 2d, reuse sandbox frame (kind `nomnoml`, extension `.nomnoml`). Order agreed 2026-12-12: nomnoml → WaveDrom → D2, then THIRD-PARTY-NOTICES, then architecture outline.
  - Steps (same as Pikchr):
    1. [x] `npm pack` nomnoml 1.7.0 + graphre 0.1.3 (inspect only) — 2026-12-12: pure JS, MIT both, no eval/Function/Worker/fetch; text + attributes XML-escaped; `#import` only via `processImports`/`compileFile` (not called by `renderSvg`); style directives (`#fill`, `#stroke`, `#font`, `#.class: fill=…`) go into attributes → hostile `url(` samples in step 5. Details in DependencyReview "nomnoml candidates".
    2. [x] secure.software lookup → DependencyReview + check-log row — 2026-12-12: both pass (SAFE), 0 vulns/malware/tampering/secrets; nomnoml only TH16102 (bidi control chars) = `\u061c\u200e\u200f` escape in CodeMirror 5 regex of `codemirror/codemirror-compressed.js` (not bundled, no literal bidi chars) → no finding.
    3. [x] Install with user OK — 2026-12-12: nomnoml 1.7.0 (lockfile +2: nomnoml, graphre 0.1.3; files = inspected tarballs, audit 0, licences 215 ok).
    4. [x] diagram-frame.ts `render()` case `nomnoml` (`renderSvg(code, document)`), `diagramKind()` + tests; output through `cleanSvg`/`sizeSvg` — 2026-12-12: `.nomnoml`, lazy `import("nomnoml")`, `ParseError` message shown as is ("Parse error at line 1 column 2, expected \"]\" but got end of file"), empty diagram (0-wide) → `nomnomlResult()` error; Editor label "Rendering nomnoml diagram…"; T-PIC-16 auto; vitest 104/104. Not yet run in WebKit (step 5).
    5. [x] WebKit check: normal + hostile nomnoml samples — 2026-12-12: 2 normal + 8 hostile nomnoml samples + 2 EXPECT (url() fill removed, huge zoom capped), PASS (28/28 hostile rendered, clean); negative control (no sanitiser) FAIL incl. nomnoml `url(`/`@import`; snapshot ok. Check fixed: handlers/links matched by attribute name (escaped ` onload=` inside a value was a false positive).
    6. [x] Spec S-FUN-46, TestCases T-PIC-16/17, Changes — 2026-12-12; [x] manual test T-PIC-17 in the release build (user, pass 2026-12-12).
- [x] **WaveDrom (S-FUN-47, 2026-12-12)** — same 6 steps; wavedrom 3.11.1 MIT, 5 deps (onml, json5, tspan, logidrom, bit-field).
  - Steps (same as Pikchr):
    1. [x] `npm pack` wavedrom 3.11.1 + onml 2.5.0, tspan 0.4.0, logidrom 1.3.0, bit-field 1.12.0, json5 2.2.3, sax 1.6.1, estraverse 5.3.0 (inspect only) — 2026-12-12: `eva`/`evaSource` run WaveJSON as JS (`new Function`) → not used; we parse with `JSON5.parse`, render with `renderAny` + `onml.stringify`. Rich-text onml arrays reach the SVG after wavedrom's blocklist `sanitize` → `<style>`/`url(`/external href hostile samples in step 5; named entities pass → `htmlEntitiesToXml`. sax BlueOak-1.0.0 (not bundled) → licence decision needed. wavedrom/onml/logidrom/bit-field released 8–13 days ago. Details in DependencyReview "WaveDrom candidates".
    2. [x] secure.software lookup → DependencyReview + check-log row — 2026-12-12: 7 pass; wavedrom warning SQ34302 (minified `homepage…author` e-mail read as credential URL, unbundled `*.min.js`) + TH17104 (README links) → F-17 false positive, accepted by user 2026-12-12; json5 TH16102 = ZWNJ/ZWJ, no finding; sax → F-18 override-ok (named override added to `check-licenses.mjs`).
    3. [x] Install with user OK — 2026-12-12: wavedrom 3.11.1 + json5 2.2.3 (direct; lockfile +8 = checked set, files identical to inspected tarballs, audit 0, licences 223 ok).
    4. [x] diagram-frame.ts `render()` case `wavedrom`, `diagramKind()` + tests — 2026-12-12: `.wavedrom` + `.wavejson`; pipeline in `wavedrom-render.ts` (`JSON5.parse` → `wavedromSource` root check + size limits → `renderAny` + `onml.stringify` → `checkXmlText` → `wavedromResult`), frame adds `htmlEntitiesToXml`, then `cleanSvg`/`sizeSvg`; all 6 skins via `config.skin` in a prototype-free table (`constructor` crashed it); Node probe found hangs (`period: 1e5`, `phase: 1e9`, reg `bits`/`config.lanes` 1e6, one lane quadratic: 24 000 bricks 3 s) → `WAVEDROM_LIMITS` (8000 bricks per signal, 50 000 total, phase 1000, 4096 reg bits, 256 reg lanes); Editor label "Rendering WaveDrom diagram…"; bundle: no sax/estraverse, `evaSource` present but never called (CSP blocks `new Function`); T-PIC-18 auto; vitest 119/119, svelte-check 0/0, build ok. Not yet run in WebKit (step 5).
    5. [x] WebKit check: normal + hostile WaveDrom samples — 2026-12-12: 4 normal (timing, group/edge/dark skin, assign, reg) + 14 hostile WaveDrom samples (plain-text markup in all label kinds; rich-text onml: handlers, `<script>`, `url(` in style/fill, `<style>@import`, `<image>`/`<use>`/`<a>`/`feImage` links incl. `javascript:`, `foreignObject`/`iframe`, `set`/`animate`, head/foot; prototype skin names) + 4 EXPECT + 8 expected errors. First run: my payload quotes broke JSON5 (fixed); `<style>` content `</style><script>` → invalid XML → "not valid SVG" (refused, nothing runs) → moved to expected errors. PASS 42/42; snapshot ok (all 4 drawn; plain-text `&rarr;` shows literally — entities only in rich text); negative control (no sanitiser) FAIL 26 incl. WaveDrom url()/@import/image/links/feImage.
    6. [x] Spec S-FUN-47, TestCases T-PIC-18/19, Changes — 2026-12-12; [x] manual test T-PIC-19 in the release build (user, pass 2026-12-12).
- [x] **Picture source as code (S-FUN-48, 2026-12-12, user)** — `@embed picture/<x> show=code|both` (reuse of `show=`, chosen over `as code` / `code(…)`); markers on the source; T-EMB-04 auto pass; [ ] T-EMB-05 manual (user).
- [x] **D2 (S-FUN-49, 2026-12-12)** — same 6 steps; @d2lang/d2 0.3.0 (was @terrastruct/d2, deprecated, same files) MPL-2.0, WASM, runs in a Worker.
  - Steps (same as Pikchr):
    1. [x] `npm pack` @terrastruct/d2 0.3.0 (inspect only) — 2026-12-12: 0 deps, no install scripts, provenance attestation; D2 core 0.10.1 Go→WASM (brotli + base64 inline in `dist/browser/index.js`, 5.4 MB); always a module Worker from a Blob URL → frame CSP needs `worker-src blob:` (Blob worker inherits `connect-src 'none'`); no eval/fetch/XHR in worker JS, no net/http in WASM; imports only from caller's `fs` map; output has `<image>` (icons, `https://icons.d2lang.com`), `<foreignObject>` (markdown labels, image fit) → removed by `cleanSvg` (markdown labels vanish → decide in step 4); bundled elk-go = EPL-2.0 OR GPL-3.0-or-later → licence finding in step 2. Details in DependencyReview "D2 candidates".
    2. [x] secure.software lookup → DependencyReview + check-log row — 2026-12-12: pass (SAFE), 0 issues, MPL-2.0; behaviours = inline base64 WASM, CLI bin; 18 removal incidents in old versions (latest 0.1.18), none for 0.3.0. [x] F-19 accepted by user 2026-12-12 (EPL-2.0 elk-go inside WASM, like F-16).
    3. [x] Install with user OK — 2026-12-12: `@terrastruct/d2` deprecated ("moved to @d2lang/d2") → user chose @d2lang/d2 0.3.0 (identical files except name; secure.software pass, TH30106 only). Lockfile +1, files = inspected tarball, audit 0, licences 224 ok.
    4. [x] Render in frame — 2026-12-12: kind `d2` (`.d2`); `src/sandbox/d2-render.ts` (`D2_OPTIONS` = `noXMLTag`, `animateInterval: 0` → root board only; `d2Diagnostics` turns D2's JSON error list into "line L, column C: …" lines; `d2Result` → "empty D2 diagram" when only the background is drawn); frame: lazy `new D2()` (browser build, Blob module Worker), `checkXmlText` first, own 8 s timeout (`D2_RENDER_MS`) → worker disposed on timeout/crash, then `htmlEntitiesToXml`/`cleanSvg`/`sizeSvg`. **`worker-src blob:` needed in the frame CSP and in the app CSPs** (Tauri sends the app CSP as header on the frame HTML too; WebKit refused the Blob worker until both allowed it). Node probe: D2 0.10.1 renders markdown/LaTeX/code as plain SVG (no `foreignObject` → markdown concern gone), refuses `javascript:` links, `url(` colours, imports, too interconnected graphs ("safe limit of 8192"); 1000-node chain 0.9 s; icons/images → `<image>` (removed by cleanSvg, so not shown). Editor label "Rendering D2 diagram…". Frame bundle 10.8 MB (warning limit 12 MB). T-PIC-20 auto; T-HARD-01/02 updated; WebKit check 2 normal D2 samples PASS (snapshot ok). vitest 129/129, cargo 23/23, svelte-check 0/0.
    5. [x] WebKit check: normal + hostile D2 samples — 2026-12-12: Node probe first (D2 refuses HTML blocks in markdown, unsafe link schemes, non-colour styles incl. `theme-overrides`, imports, > 1024 objects, dense graphs, LaTeX > 4096 bytes; but passes `icon:` URLs of any scheme — `javascript:`, `file:`, `data:` — into `<image href>`, and https links into `<a href>`; slow inputs found: 3000-paragraph markdown > 30 s, 500-level nesting 11 s). Check: 10 hostile D2 samples (`QQQ` payload in single quotes; first run: double-quoted payload broke D2 strings), 3 EXPECT (markdown entities, icons dropped, viewBox/no prolog), 12 expected errors incl. timeout after 8 s, then RECOVER render (fresh worker). PASS 52/52; negative control (no sanitiser) FAIL on D2 https href + `<image>` (javascript: icon). T-PIC-09, T-HARD-03 updated.
    6. [x] Spec S-FUN-49, TestCases, Changes; manual test (user) — 2026-12-12: Spec S-FUN-49 (+ S-FUN-05/40/48 mention D2, S-FUN-26 `worker-src blob:`); Changes (Added: D2; Security: package, F-19, CSP, sandbox check); T-PIC-21 manual: pass (Linux release, 2026-12-12).
- [ ] draw.io (offline bundle) — reuse sandbox frame.
- [ ] Spike: Graphviz and nomnoml layout in a Worker inside the frame (C6-09, C8-05; needs `worker-src blob:` in frame CSP), so a huge graph cannot block the window.
- [x] **Crosscheck-2026-12-12-09** fixes C9-01..09 (2026-12-12): Makefile cargo targets build `dist/` if missing, `ci` builds first; D2 keeps its worker on source/limit errors (`d2DropsWorker`); frame reports `started`, app 10 s counts from then (queue 120 s); `show=both` shows source under a picture error; Spec S-FUN-43/47/48/49, T-PIC-09/20/22, T-EMB-04, T-HARD-03.
- [ ] Other textual picture languages (candidates, each needs S-SEC check; Pikchr done, S-FUN-45; nomnoml/WaveDrom/D2 above): svgbob (ASCII art → SVG, Rust, backend), Vega-Lite (charts, with sheets). Not suitable: ditaa (Java), Kroki (server), TikZ/gnuplot (external programs).
- [ ] PlantUML (future option, user 2026-12-12; user has PlantUML experience): Java, so not in the frame; render via local Docker image (e.g. `plantuml/plantuml-server` or CLI `plantuml/plantuml -tsvg -pipe`), output SVG through `cleanSvg`/`sizeSvg`. Open: Docker optional dependency (detect, clear message when absent), image pinning by digest + S-SEC check of image, no network for the container (`--network none`), `!include`/`!includeurl` and file access disabled (`PLANTUML_SECURITY_PROFILE=SANDBOX`), timeout/memory limit.
- [ ] Sheet viewer (then its embeds), code execution for `show=output`.
- [x] **Zim-style item tree (S-FUN-56, 2026-12-13, user)**: `X.ext` + `X/` = one item in all tabs; "New item…" (same level) and "New sub-item…" (below); decisions (user): pair only when exactly one file matches (else warning), full file names as labels, two buttons. Rust `pair_items` + `Node.file/folder`; Tree selects every row, triangle toggles, ancestors of the selection opened; T-TREE-01/02 auto. [x] T-TREE-03 pass Linux (user 2026-12-13).
- [x] **Delete items + tree context menu (S-FUN-57, 2026-12-13, user)**: OS trash (user); `trash` crate unmaintained → own `trash.rs` via gio / windows-sys / objc2-foundation already in the tree (user); `project_delete` with tree pairing; inline confirmation; HTML context menu (row: New item here, New sub-item, Delete; empty area: New item at top level; Menu key / Shift+F10); trash test opt-in locally, run by CI on all 3 OS. T-DEL-01/02 auto. [x] T-DEL-03 manual passed (user 2026-12-13). Later: Rename, Move in the menu.
- [x] **Crosscheck 2026-12-13-03** (archive, Zim tree, delete): C13-01..23 applied (user approved all). [x] T-DEL-04 pass Linux (user 2026-12-13; Windows part after first alpha).
- Note for S-FUN-12/17/20 (C13-09): settings from an imported `ostory.toml` (run timeout, network) and any git config must be treated as untrusted before code runs or git is called; import already drops `.git`.
- [ ] **Version control inside the app (S-FUN-17/18, like Zim's version-control plugin; user asked 2026-12-13 — in Spec since 2026-12-09, Plan item was missing)**: git via git2/libgit2 (Spec tech table; S-SEC check of crates, libgit2 C code + licence GPL-2.0 with linking exception); repo per project; autocommit every `[vcs] autocommit_min` minutes and on close; history per item, diff, restore/rollback; remotes (GitHub etc.) pull/push for group work (S-FUN-18; credentials: SSH agent / credential helper, never stored by the app). Open: git2 vs calling the `git` CLI; merge-conflict UI.
- [ ] **Export story as PDF (S-FUN-14 weave, user 2026-12-13)**: **whole book**: PDF of the selected item includes its sub-items recursively in tree order (`_order`), e.g. Book → chapters → paragraphs (user 2026-12-13; the preview shows only the item itself for now); Typst as embedded Rust library (Spec tech table) — S-SEC check; markdown → Typst, embeds per `show=` (S-FUN-13), diagrams as SVG from the sandbox, code output from cache (S-FUN-21). Alternative checked: webview print-to-PDF (0 crates, but print dialog, no TOC, differs per OS) — user 2026-12-13: Typst.
  1. [x] Spec draft S-FUN-14 (2026-12-13): pipeline (frontend markdown → Typst with all user text as string literals; Rust `World` with in-memory files only, embedded fonts, no packages), mapping, limits, temp + rename. Open (user): A4 / margins, page break per chapter, title page, table of contents, target inside project.
  2. [x] Crates inspected (2026-12-13): typst, typst-pdf, typst-assets[fonts] 0.15.1 → +193 crates (423 → 616); build scripts/proc-macros read; cargo audit: quick-xml 0.38.4 RUSTSEC-2026-0194/0195 (F-21, user accepted 2026-12-13), unmaintained (F-23); font licences (F-22). DependencyReview "PDF export crates".
  3. [x] Crates added (user OK 2026-12-13; F-22 accepted; layout defaults A4/2.5 cm/page break per chapter/no title page/no TOC/target outside project confirmed): Cargo.lock = inspected scratch lockfile; ignores in `deny.toml` + `src-tauri/.cargo/audit.toml` (F-21); notices 403 crates (typst-assets NOTICE, F-22 font entry keyed by version; templates Apache-2.0, 0BSD). Release binary size before/after: measured in step 4 (unused crates are not linked yet; before = 19.7 MB, 2026-12-13 build).
  4. [x] `src-tauri/src/pdf.rs` (2026-12-14): own `World` (only `main.typ` = fixed preamble A4/2.5 cm/fonts + `#include "body.typ"` = frontend markup, and pictures `<n>.<ext>`; no files, no packages, embedded fonts), compile on a 256 MiB-stack thread, `typst-pdf`, temp + rename via `archive::export_target` (shared with S-FUN-55); `pdf_export` command with raw binary body (u32 header length + JSON header + picture bytes); `typst-layout` direct dep (1 lockfile edge, no new crate); cargo tests T-PDF-02 (7). Release binary 19.7 → 81.6 MB unstripped (stripped 63.4 MB, xz 22.5 MB): `.rodata` 25 MB (fonts 9.6 MB, syntect/CSL/ICU data), `.text` 28 MB. `[profile.release] strip = true` (user 2026-12-14): 63.3 MB; `lto` not chosen.
  5. [ ] `src/lib/typst.ts`: markdown-it tokens → Typst, escaping; book collection in tree order with embeds; vitest (T-PDF-01).
  6. [ ] UI: Export PDF… button + context menu entry, dialog, status, errors.
  7. [ ] Spec final, TestCases T-PDF-01..03, Changes, Architecture; T-PDF-03 manual (user).
- [ ] **Typst as a document type (user 2026-12-13: "for better layout control like centered or indented text")**: `.typ` items (Text/Story tab) edited as source, preview rendered by the same Typst library to SVG (typst-svg, already in the tree with typst), embeddable in stories (`@embed text/x.typ`), taken as-is into the PDF (S-FUN-14). Unlike the generated PDF source, this is **user-written code**: own `World` limited to the project's files (read/image/json/csv/yaml/xml), no packages unless vendored, `plugin()` (WebAssembly via wasmi) off or limited; Typst cannot be cancelled → compile in a separate process with timeout and memory limit (like code execution, S-FUN-20) or at least a watchdog; error positions mapped to the editor. Lighter alternative for simple cases: a fenced ```` ```typst ```` block inside markdown with the same rules. Needs S-FUN item; after PDF export.
- [x] **Export / backup as archive + import (S-FUN-55, user 2026-12-13: start)**: whole project as `.zip` or `.tar.gz`; import into a new folder with own checks, then open.
  1. [x] Spec draft S-FUN-55 (2026-12-13): layout, exclusions (`.git`, symlinks), import rules (one top folder with `ostory.toml`, path checks, case/normalisation collisions, only files/folders, limits 100 000 entries / 512 MiB per file / 4 GiB total, temp folder + rename).
  2. [x] Crates (2026-12-13): zip 9.9.0 (`deflate-flate2` only), tar 0.4.46 (no xattr), flate2 1.1.11; +9 crates; cargo audit/deny clean; DependencyReview "Archive export/import crates".
  3. [x] Crates added (user OK 2026-12-13; `.git` never exported, limits confirmed): Cargo.lock = checked scratch lockfile; notices 217 crates.
  4. [x] `src-tauri/src/archive.rs` + commands `project_export`/`project_import` (2026-12-13): 9 unit tests incl. hostile zip/tar, bomb, entry limit; interop with GNU tar / Info-ZIP both ways; zip times: written UTC, not read; `dialog:allow-save`.
  5. [x] UI (2026-12-13): Export… / Import… in the project bar, save/open/folder dialogs with filters, busy/result status, warnings, open after import.
  6. [x] Spec S-FUN-55 final, T-ARC-01..06, Changes, Architecture (2026-12-13). [x] T-ARC-06 pass Linux (user 2026-12-13; Windows/macOS after first alpha).
- [x] Architecture outline (components, data flow) — 2026-12-13: `architecture/Architecture.md` (overview, components, data at rest, flows: start/open, edit/save, story preview with embeds, diagram sandbox; trust boundaries; build/release; planned parts).
- [x] Top-level Makefile (`make help`, `run`, `test`, `ci`, …; targets mirror CI) — 2026-12-12.

## Later / before first release

- [x] THIRD-PARTY-NOTICES generation (done 2026-12-12, S-FUN-50; F-09 MPL crates; F-16 Graphviz EPL-2.0 + expat, zlib, Emscripten/LLVM — take the package's own THIRD-PARTY-NOTICES.txt; F-19 D2 THIRD_PARTY_NOTICES.txt).
  1. [x] Inventory (2026-12-12): **npm, shipped = bundled**: 96 packages (vite `chunk.modules`; main 27: CodeMirror/Lezer, markdown-it, svelte, Tauri API; sandbox 69: mermaid + d3/cytoscape/katex…, Graphviz, Pikchr, nomnoml, WaveDrom, D2); not elkjs (F-14), not sax (F-18). All have a licence file; NOTICE: es-toolkit; bundled-notices files: @d2lang/d2, @hpcc-js/wasm-graphviz, mermaid. **Crates, shipped = normal deps without proc-macros** for linux-x64, windows-x64, macOS arm64/x64: 256 (217/192/190/190); MPL-2.0: cssparser, dtoa-short, option-ext, selectors (F-09); 15 without licence file in the crate (objc2-*, block2, dispatch2, dlopen2, alloc-stdlib, selectors, webview2-com*) → standard text + authors from Cargo.toml.
  2. [x] Proposal (user OK 2026-12-12): own script `scripts/third-party-notices.mjs` (no new tool; cargo-about would need an S-SEC check): bundled npm list written at build by a vite plugin (both configs, beside the existing F-14 guard); crates by `cargo tree -e normal` per release target (union); per package name, version, licence expression, repository URL; licence texts from the package's own files (+ NOTICE for Apache-2.0), grouped by identical text; for `A OR B` the MIT-family choice listed; bundled-notice files (D2, Graphviz, mermaid) appended whole; standard texts in `scripts/licenses/` for crates without files. Output `THIRD-PARTY-NOTICES.txt` at repo root (committed), shipped in the app bundle (Tauri `bundle.resources`); CI regenerates and fails if it differs.
  3. [x] Built (2026-12-12, S-FUN-50): `scripts/third-party-notices.mjs`, `scripts/bundled-packages.mjs` (vite plugin, both configs), `spdxChoose` in `scripts/spdx.mjs`, templates `scripts/licenses/` (MIT, BSD-3-Clause); `THIRD-PARTY-NOTICES.txt` (101 npm entries incl. duplicate versions, 206 crates, 481 KiB); `bundle.resources`; `make notices` / `notices-check` (in `make ci`); CI step in Rust job (Linux). Crate count lower than step 1 (256 → 206): `-e no-proc-macro` also drops crates used only by proc-macros (syn, quote, cssparser/selectors/dtoa-short via tauri-utils' build-time HTML handling) → shipped MPL-2.0 crate: option-ext only (F-09 note).
  4. [x] T-LIC-03 Linux pass 2026-12-12 (.deb, AppImage); Windows after first alpha release, macOS waits (no Mac; user 2026-12-13).
  5. [x] Crosscheck-10 fixes C10-01..09 (2026-12-13): licence detection by content, URLs, COPYRIGHT map, workspace members, token hints, code-unit order, lockfile hash, versioned EMBEDDED, docs.
  6. [x] AppImage system-library notices (S-FUN-51, F-20): `scripts/appimage-notices.mjs` in `make release` (2026-12-13; checked on Ubuntu 26.04 VM). T-LIC-07 pass by user on the real build machine 2026-12-13.
  7. [x] F-20 decision (user 2026-12-13): LGPL requires source → source package `<AppImage>.sources.tar` on the same GitHub release (S-FUN-53, `scripts/appimage-sources.mjs`, C11-16).
  8. [x] Crosscheck-2026-12-13-01 fixes C11-01..11, 13..16 (2026-12-13): current-version AppImage, path resolve, RUNPATH wording, flat-copy ties, notices copy restore, atomic replace, typelib/schema pruning, licence label, ID_LIKE, multiarch, symlink walk, metainfo content, comment, T-APP-01 Cargo.toml/dates, licence dedupe. T-LIC-10 VM pass (sources.tar 593 MiB, 98 source packages; 132 packages listed, was 208); [ ] user: `make release` on the build machine, open/save dialogs work.
- [ ] AppStream metadata (S-FUN-52, user 2026-12-13: first): metainfo file + `bundle.category`; .deb/.rpm/pacman via Tauri `files`; AppImage via `scripts/appimage-notices.mjs` (appimagetool needs `<desktop name>.appdata.xml` = component id, fails on warnings, Tauri cannot rename the desktop file). T-APP-01/02/03 pass (2026-12-13, VM); user check on the build machine with the next `make release`. Screenshots later (GUI stable).
- [ ] AppImage glibc baseline: an AppImage runs only on distros with glibc ≥ the build machine's (Ubuntu 24.04 build → 2.39). Decide oldest supported distro; build release AppImage there (container or CI runner) if older distros matter.
- [ ] Distribution: binaries as GitHub Release assets (not GitHub Pages: no versions, size limits). Open (user): Pages landing page linking to Releases; listing in the AppImage catalogue (appimage.github.io, PR pointing at Releases; its CI runs the AppImage on an older distro and wants AppStream → needs the two items above); AppImage update info (`gh-releases-zsync`). User 2026-12-13: catalogue later.
- [ ] Code signing: macOS signing + notarization, Windows signing (else Gatekeeper / SmartScreen warnings). User 2026-12-13: not for now.
- [x] Real app icon (S-UI-17, 2026-12-13): user logo `tmp/ostory.svg` → `src-tauri/icons/icon.svg`; `tauri icon` → the six bundle files. [ ] T-UI-25 (user, after install).
- [ ] Playwright UI e2e; WebdriverIO smoke (Linux/Windows).
- [ ] Merge `scaffold` → `main` (on request).

## Release procedure

1. Crosscheck (S-PROC-07) incl. S-SEC check; resolve or explicitly override blockers (S-PROC-08, S-SEC-05).
2. Move `[Unreleased]` in Changes.md to new version section.
3. Version in `package.json`, `src-tauri/Cargo.toml`, `tauri.conf.json`; new `<release version=… date=…>` at the top of `src-tauri/linux/io.github.maarten_boot.ostory.metainfo.xml` (T-APP-01 fails otherwise); `make notices`.
4. `make release` on the build machine (notices + AppStream into the AppImage, source package; S-FUN-51..53).
5. Tag release; upload to the GitHub release: .deb, .rpm, AppImage, `<AppImage>.THIRD-PARTY-NOTICES-APPIMAGE.txt`, `<AppImage>.sources.tar` (same release as the AppImage: LGPL/GPL source offer).
