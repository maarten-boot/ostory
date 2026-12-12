# Ost-ory — Specification

Status: draft. Implemented: tab shell, configurable tabs, contrast selector (presets + custom ratio), settings.json, CI (3 OS) with Dependabot, projects (manifest, trees, path confinement), text editor with autosave/conflicts, markdown preview with `@embed` placeholders, release context-menu guard.

IDs: `S-PROC-nn` process, `S-UI-nn` user interface, `S-CI-nn` CI/CD, `S-SEC-nn` dependency security, `S-FUN-nn` functional.

## 1. Process

- **S-PROC-01** Conversation log in `architecture/Conversation-YYYY-MM-DD.md`, one file per day, summarized exchanges.
- **S-PROC-02** `architecture/Spec.md` and `architecture/Plan.md` kept up to date; after significant changes Claude suggests a crosscheck.
- **S-PROC-03** Test cases in `architecture/TestCases.md`, each traced to a Spec ID.
- **S-PROC-04** Changes between releases in `architecture/Changes.md`, Keep-a-Changelog style.
- **S-PROC-05** Docs live in the `architecture/` folder and travel with the code on feature branches; merged to `main` on user request. Branch `architecture` kept as alias, fast-forwarded with the docs.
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
- **S-PROC-09** Claude has read-only access to github.com. Every write action (push, PR, release, tag push, settings, deleting artifacts) is done by the user: Claude lists it under "GitHub write actions needed" with exact commands, and records it in Plan.md until done.

## 2. User interface (GUI and TUI)

- **S-UI-01** Default: white background, black text.
- **S-UI-02** Every foreground/background pair (text, borders, focus indicators, disabled states, icons) reaches WCAG contrast ratio ≥ 4.5:1.
- **S-UI-03** User can raise contrast interactively (in-app control) and via config file.
- **S-UI-04** Presets: AA (4.5:1), AAA (7:1), Max (21:1, pure black/white), plus custom minimum ratio.
- **S-UI-05** Contrast never below 4.5:1; custom values < 4.5 rejected/clamped.
- **S-UI-06** User can reorder top-level tabs: drag and drop, keyboard (Alt+Left/Right on focused tab moves it past the next visible tab), and config file (`tabs.order`). Plain Left/Right switches tabs (WAI-ARIA tabs pattern).
- **S-UI-07** Tab settings stored per user in `settings.json` in the OS app-config dir (JSON, hand-editable; path shown in the "Tabs…" panel). Per-project override: `[tabs]` in `ostory.toml` (same schema, same tolerant rules); "Tabs…" panel checkbox "Only for this project" creates/removes it; while active, tab changes are saved to the project.
- **S-UI-08** Tabs can be hidden (`tabs.hidden`, "Tabs…" panel); Story tab can never be hidden.
- **S-UI-09** Default order: Story, Text, Picture, Sheet, Code.
- **S-UI-10** Invalid config: unknown/duplicate names ignored, missing tabs appended; unreadable file moved to `settings.json.broken-<unix-time>` (never overwritten) and defaults used; warnings shown to user. Reset to default available.
- **S-UI-11** Contrast test covers all theme pairs incl. panel background, focus ring and disabled text (`--fg-disabled`). Focus ring black, 2px, offset 2px. Unhideable controls use `aria-disabled` (native disabled styling is not themeable).
- **S-UI-12** Contrast control: "Contrast" select in the tab bar (AA (4.5:1), AAA (7:1), Max (21:1), Custom…); Custom shows a "Min ratio" number field (4.5–21, step 0.5, applied on change/Enter). Applied live, saved to `settings.json` as `theme: { preset, customRatio }`. Invalid config: unknown preset → AA, non-number ratio → 4.5, out-of-range ratio clamped to 4.5..21; warning shown for each.
- **S-UI-13** Custom theme generation: white background, black text and focus ring kept; panel grey lightened, and greys/accent darkened (same hue) just enough that every S-UI-02 pair meets the ratio; result rounded away from failure. At ≥ ~19:1 the result is pure black/white.
- **S-UI-14** Saved theme applied before the app's first paint (settings read in `main.ts` before mount). `color-scheme: light` so OS-drawn controls (select popup, number spinners) stay light under a dark OS theme.
- **S-UI-15** Right-click: release builds block the webview's own context menu (Reload, Back/Forward, Inspect) because it does not fit a desktop app and Reload can lose unsaved typing; in text fields, textareas and the editor (contenteditable, reached via `composedPath()` through the shadow root) the native Cut/Copy/Paste menu stays. Dev and `--debug` builds keep the full menu (Inspect). Build type from Rust `cfg!(debug_assertions)` (command `debug_build`).
- **S-UI-16** Each tab remembers its open item (user 2026-12-11): switching back to a tab reopens the item last open there (after the usual save before switching, S-FUN-39). Kept across restarts per project in `settings.json` as `projectState: { "<project root>": { active: <tab>, open: { <tab>: <item path> } } }`, saved on every tab/item change (also when hiding the active tab switches tabs), restored when the project opens. Only files are remembered: selecting a folder row keeps the tab's last file (also the active tab, if visible). Only projects in the recent list are kept. Invalid entries (unknown tab, path outside that tab's folder or with `.`/`..`/`\`/`:`) dropped with a warning; an item deleted meanwhile shows the editor's "not found" message.

Example `settings.json` (E-03; tested in `src/lib/examples.test.ts`):

```json
{
  "tabs": {
    "order": ["Story", "Code", "Text", "Picture", "Sheet"],
    "hidden": ["Sheet"]
  },
  "theme": { "preset": "Custom", "customRatio": 9 }
}
```

Example with errors (E-01):

```json
{ "tabs": { "order": ["Code", "Bogus", "Code", "Story"], "hidden": ["Story", "Sheet"] } }
```

Result: order Code, Story, Text, Picture, Sheet; hidden Sheet. Warnings:
- unknown tab in tabs.order ignored: "Bogus"
- duplicate tab in tabs.order ignored: Code
- tab missing from tabs.order, appended: Text / Picture / Sheet (one warning each)
- Story tab cannot be hidden

Example invalid theme (E-04; tested in `src/lib/examples.test.ts`):

```json
{ "theme": { "preset": "Dark", "customRatio": 3 } }
```

Result: preset AA, customRatio 4.5. Warnings:
- unknown theme.preset ignored: "Dark"; using AA
- theme.customRatio 3 out of range 4.5..21; using 4.5

## 3. CI/CD

- **S-CI-01** Third-party CI actions/reusable steps (GitHub Actions, GitLab CI components, etc.) pinned to full 40-char commit SHA.
- **S-CI-02** Version comment after SHA, e.g. `uses: actions/checkout@<40-hex-sha> # vX.Y.Z`.
- **S-CI-03** Use latest stable (non-pre-release) version compatible with runner and other steps.
- **S-CI-04** When pinning or latest version impossible: reason as inline comment in workflow and listed in §3.1 below.
- **S-CI-05** Dependabot keeps pinned SHAs updated (`.github/dependabot.yml`, ecosystem `github-actions`); also `npm` (/) and `cargo` (/src-tauri); weekly, 7-day cooldown. Dependabot PRs need the S-SEC check before merge (S-SEC-04).
- **S-CI-06** Workflow `.github/workflows/ci.yml` on push to `main`/`scaffold` (`architecture` is an alias → no duplicate run), pull requests into `main`, manual: (a) frontend on Linux: `npm ci`, vitest, svelte-check, `npm run build` (sandbox + vite), diagram sandbox check in WebKitGTK under xvfb (`scripts/webkit-sandbox-check.py`, Ubuntu packages python3-gi, gir1.2-webkit2-4.1, xvfb; T-PIC-09, T-HARD-03), `npm audit --audit-level=high`, npm licence check (`npm run licenses`, S-FUN-25); (b) `cargo test --locked` on Linux, Windows, macOS (current runner images, explicit labels), plus `cargo fmt --check` and `cargo clippy -D warnings` on Linux; (c) `cargo audit` + `cargo deny check` with tool versions pinned (S-SEC-06).
- **S-CI-07** Least privilege: `permissions: contents: read`; checkout with `persist-credentials: false`; no secrets used; only GitHub-owned actions (`actions/*`); Rust via preinstalled rustup, no third-party toolchain action.

### 3.1 Pinning exceptions

None yet.

## 3a. Dependency security

- **S-SEC-01** Every direct and transitive dependency (npm, crates, Python if any) checked on https://secure.software (Spectra Assure Community).
- **S-SEC-02** Clean = no malware, no tampering/suspicious behaviour, no critical/high CVE, license compatible with MIT. Medium/low CVEs listed informational, not blocking.
- **S-SEC-03** Items with findings verified (real vs false positive, impact on our use) and recorded in `architecture/DependencyReview.md`: package, version, finding, assessment, proposed action, status. Status `pending` until user sets `override-ok` (date + reason) or `rejected`.
- **S-SEC-04** Check runs on dependency add/bump (incl. Dependabot PRs), at every crosscheck, before every release.
- **S-SEC-05** Release blocked while any finding `pending` or `rejected`.
- **S-SEC-06** Ecosystems not covered by secure.software (possibly crates.io): fallback `cargo audit` + `cargo deny` (RustSec, licenses); coverage gap reported.
- **S-SEC-07** Check methods, in order of availability: (a) secure.software web lookup, (b) Spectra Assure CLI `rl-secure` incl. scan of built installers (if licensed), (c) Spectra Intelligence connector (if authenticated). Sending public package names/versions to ReversingLabs approved.
- **S-SEC-08** Supply-chain hygiene: npm exact versions (`save-exact`) and install scripts disabled (`ignore-scripts`) via `.npmrc`; lockfiles committed; Rust policy in `src-tauri/deny.toml` (E-02):

```toml
[advisories]
yanked = "deny"            # yanked crates fail the check
[licenses]
allow = ["MIT", "Apache-2.0", "BSD-3-Clause", "ISC", "Zlib", "Unicode-3.0", "MPL-2.0", ...]  # MPL-2.0: F-09
[sources]
unknown-registry = "deny"  # crates.io only
unknown-git = "deny"
```

## 4. Functional

Ost-ory: desktop app that combines plain/markdown text, pictures, small spreadsheets and code into a story, embedded per paragraph, in the spirit of CWEB literate programming.

### 4.1 Platform

- **S-FUN-01** Desktop first, Tauri shell, web-tech UI. Core kept separable so a web/server version can reuse it later.
- **S-FUN-24** Targets: Linux, Windows, macOS.
- **S-FUN-25** App license MIT; all dependencies MIT-compatible (no GPL/AGPL). Allowlist in `src-tauri/deny.toml` (crates) and `scripts/check-licenses.mjs` (npm), kept identical; unused allowances not reported. SPDX expressions evaluated with precedence (AND before OR, parentheses, `WITH`); malformed → fail. Per-package exceptions only after an S-SEC decision, listed with their F-ID in the script's `OVERRIDES` (currently argparse F-12; elkjs F-14 — installed with Mermaid but not shipped, the sandbox build fails if it gets bundled; khroma F-15). Licences inside a package that the npm metadata does not show (bundled native code) are recorded as findings too: @hpcc-js/wasm-graphviz contains Graphviz under EPL-2.0 (F-16, accepted; notice + source pointer in THIRD-PARTY-NOTICES, S-FUN-50).
- **S-FUN-26** Untrusted-content hardening (F-01): mermaid `securityLevel: 'strict'`; all diagram output cleaned in the frame before use (S-FUN-44); strict CSP (production: no `'unsafe-inline'`; `devCsp` allows it for Vite dev server only); minimal Tauri capabilities; diagram rendering in sandboxed iframe without IPC access (S-FUN-43). App CSP: `frame-src 'self'`, `frame-ancestors 'self'` (only the app may frame its own pages). WebKit gives a sandboxed frame no `'self'`, so `script-src` also names the app's own origin, per platform: `tauri://localhost` (Linux/macOS, `tauri.conf.json`), `http://tauri.localhost` (Windows, `tauri.windows.conf.json`); no other http(s) origins in production. `script-src` also has `'wasm-unsafe-eval'` (compiling WebAssembly, for Graphviz S-FUN-44 and Pikchr S-FUN-45; JavaScript `eval` stays forbidden — never `'unsafe-eval'`), in the app and frame policy (user decision 2026-12-11; the alternative, a separate frame origin with its own policy, was not taken). `worker-src blob:` in the app and frame policy (D2, S-FUN-49, runs in a module Worker from a Blob URL; Tauri sends the app policy as header on the frame page too, so both must allow it); no other worker sources.
- **S-FUN-27** OS file drag-drop handler disabled (`dragDropEnabled: false`) so HTML5 drag-and-drop works on Windows; revisit for picture import by file drop.
- **S-FUN-28** App identifier `io.github.maarten-boot.ostory` (repo https://github.com/maarten-boot/ostory). Must not change after first release (settings dir, macOS bundle id, installer upgrades). Flatpak manifest, if any, uses `io.github.maarten_boot.ostory` (Flathub hyphen→underscore rule).

### 4.1a Tech stack

| Area | Choice |
|---|---|
| Shell / backend | Tauri 2, Rust ≥ 1.94 (MSRV, `rust-version`; set by tauri-plugin-dialog 2.9.0) |
| Frontend | Svelte 5 + TypeScript |
| Editor | CodeMirror 6 |
| Markdown | markdown-it |
| Diagrams | mermaid.js, @hpcc-js/wasm-graphviz, diagrams.net embed (offline bundle) |
| Sheet | formula.js + own evaluator/grid |
| Python execution | system `python3` subprocess from Rust |
| Version control | git2 (libgit2) |
| PDF | Typst (embedded Rust library) |
| Runtime (dev/build) | Node.js ≥ 22.12 (Vite 8/rolldown need ^20.19 or ≥22.12); enforced by `engines` + `engine-strict`; `.nvmrc` = 22 |
| Tests | Vitest, cargo test, Playwright (UI e2e, mocked IPC, all OS), WebdriverIO + tauri-driver (smoke e2e, Linux/Windows) |

All entries subject to S-SEC check before adoption.

### 4.2 Content types and workspace

- **S-FUN-02** Five types, one notebook tab each: Story, Text, Picture, Sheet, Code (default order, S-UI-09).
- **S-FUN-03** Each tab: tree widget left (hierarchy of items for that type), content pane center (editor/viewer of the selected tree path). Story tree = chapters/sections.
- **S-FUN-04** Text: plain text and markdown.
- **S-FUN-05** Picture: Mermaid, Graphviz, draw.io, SVG, PNG. Diagram types stored as source, rendered on demand. Implemented: SVG/raster (S-FUN-42), Mermaid (S-FUN-43), Graphviz (S-FUN-44), Pikchr (S-FUN-45), nomnoml (S-FUN-46), WaveDrom (S-FUN-47), D2 (S-FUN-49); draw.io planned.
- **S-FUN-06** Sheet: small spreadsheet for configuration and what-if, live formula evaluation.
- **S-FUN-07** Code: Python, C/C++, Go, Rust, others (syntax highlighting per language).

### 4.2a Editing

- **S-FUN-38** Text items: open any UTF-8 file under a tab folder (≤ 5 MiB; binary/non-UTF-8 → message), edit, save. Save checks the file did not change on disk since it was opened (content fingerprint); on conflict nothing is written and the user is told. Reserved names in any path segment (dot-names, `_order`, `*.names.toml`, same as the tree filter S-FUN-33) and paths outside tab folders refused. File deleted outside → "not found"; "Overwrite with my version" recreates it. New item: name typed ("New item…" above the tree; `.md` added if no extension; created in the selected folder, else the tab folder), file must not exist. "Refresh" reloads the tree.
- **S-FUN-39** Editor: CodeMirror 6 for every text item of every tab; markdown mode for `.md`/`.markdown`, plain otherwise. Autosave 1.5 s after the last edit, on Ctrl/Cmd+S, and before switching item or tab, opening another project or closing the project (Zim-style, no unsaved buffers); saves run one at a time. If that save fails (conflict/error) the switch/close is refused with a warning and the buffer stays. Conflict (S-FUN-38) stops autosave and offers "Reload from disk" or "Overwrite with my version". Mounted in a shadow root so CodeMirror's runtime styles use constructable stylesheets, allowed by the production CSP without `'unsafe-inline'`. Colours only from theme variables; native text selection uses `--fg-selected`/`--bg-selected`.
- **S-FUN-40** Markdown preview (`.md`, toggle, side by side): markdown-it with raw HTML disabled; `javascript:`/`vbscript:`/`file:` links dropped; clicking a link never navigates the app window (opening in the system browser: later). `@embed` lines (S-FUN-35): story/text/code targets rendered (S-FUN-41); picture targets as images (SVG/raster S-FUN-42, Mermaid S-FUN-43, Graphviz S-FUN-44, Pikchr S-FUN-45, nomnoml S-FUN-46, WaveDrom S-FUN-47, D2 S-FUN-49), other picture formats and sheet targets as placeholder blocks; invalid ones as warning blocks.
- **S-FUN-41** Embed rendering in the preview (first step: text types). Only targets under `picture/` are drawn as pictures/diagrams; `code/graph.dot` or `story/x.mmd` are text (C6-01). Targets in `story/`, `text/`, `code/` are read fresh 300 ms after each edit and on load (live, S-FUN-09); missing → "loading…". `.md`/`.markdown` without `show=` → rendered as markdown (same safe renderer, raw HTML escaped); its own `@embed` lines are not expanded (depth 1, no cycles). Other files, or `show=code` → escaped code block with caption. `show=output|both` → note "output not available yet" until code execution (S-FUN-12). `#name` → part between `<comment> ost:begin name` and matching `<comment> ost:end` (comment starts `#`, `//`, `--`, `;`, `%`, `/*`, `<!--`, closers `*/`/`-->` may follow the name directly; marker lines excluded; nested markers allowed and dropped; unknown/duplicate/unclosed → error box). Read errors shown in an error box. `picture/` embeds: see S-FUN-42/43, source as code with `show=code|both`: S-FUN-48; `sheet/` embeds stay placeholders until the sheet viewer exists. Each embed appears as soon as its content is ready (a slow diagram does not delay the others).
- **S-FUN-42** Pictures, step 1 (2026-12-11): SVG and raster images (`png jpg jpeg gif webp`). Raster items open in a read-only image view (bytes via binary IPC, ≤ 20 MiB, same path rules as text items, S-FUN-31). SVG items open in the text editor with a live preview beside it (300 ms after the last edit). Both always shown through `<img>` with a `data:`/`blob:` URL: the picture is an isolated image document, so scripts in SVG never run and external resources are not loaded; no IPC reachable from it (meets S-FUN-26 without an iframe). Picture embeds (`@embed picture/<file>.svg|png|…`) render as images in the story preview; `#name` on a picture → error; raster embeds read once per opened item and cached. Only `blob:` and base64 `data:image/svg+xml` URLs are put into the preview. Mermaid, Graphviz and draw.io: step 2 (S-SEC check of their packages and sandboxed rendering first); until then placeholder "`.<ext>` pictures not rendered yet".
- **S-FUN-43** Pictures, step 2a — Mermaid (2026-12-11, spike): `.mmd` items open in the text editor with a live diagram preview (300 ms after the last edit; on a syntax error the last good picture stays and the error is shown). `@embed picture/<file>.mmd` renders the diagram in the story preview. Rendering runs in one hidden `<iframe sandbox="allow-scripts">` (opaque origin, no `allow-same-origin`) loaded from `/sandbox/diagram.html`, whose own CSP forbids network and IPC (`connect-src 'none'`); it talks to the app only by `postMessage` (`{id,kind,text}` → `{id,svg}|{id,error}`, kind `mermaid`|`graphviz`; invalid request → immediate error reply; messages accepted only from that frame's window; output must start with `<svg`, ≤ 10 MiB; 10 s timeout; the frame sends `{id, started}` when it takes up a job and the 10 s count from then, a job still queued gives up after 120 s, C9-04). Mermaid: `securityLevel: 'strict'`, `htmlLabels: false` (plain SVG text, no HTML inside the picture), `layout: dagre` (Mermaid 12 defaults to ELK, not shipped). WebKit gives a sandboxed frame no `'self'`, so app CSP and frame CSP name the app origins explicitly in `script-src` (`tauri://localhost`, `http(s)://tauri.localhost`; dev `http://localhost:1420`); inline styles stay blocked in the frame (output still correct, styles live inside the SVG image). The SVG gets a fixed size from its viewBox and is shown through `<img>` (data: URL) like other SVG (S-FUN-42), so even the output is inert. The renderer is one classic script (no ES modules: an opaque-origin frame would need CORS) built separately (`npm run build:sandbox`; the frame starts when the first diagram is shown, Graphviz WebAssembly loads on its first use). elkjs is not shipped (F-14): `layout: elk` fails with a clear message; the build fails if elkjs gets bundled. Frame start timeout 20 s; a render that takes over 10 s from its start restarts the frame (one hanging diagram cannot block later ones); time spent waiting behind other renders in the frame does not count (C9-04). One frame and one cache (by diagram text, ≤ 50 entries and ≤ 20 M characters) shared by item previews and embeds. Spike also reports what the frame can reach (probe shown under the preview; the probe delays the first render by up to a few seconds) — to be removed after verification on Linux/Windows/macOS. Automated check in a real WebKitGTK webview: `npm run check:sandbox` (T-PIC-09, T-HARD-03).
- **S-FUN-44** Pictures, step 2b — Graphviz (2026-12-11): `.dot` and `.gv` items open in the text editor with a live diagram preview, and `@embed picture/<file>.dot|.gv` renders in the story preview — same behaviour, frame, cache, timeouts and `<img>` display as Mermaid (S-FUN-43). Renderer: @hpcc-js/wasm-graphviz (Graphviz as WebAssembly, layout engine `dot`, loaded on first use inside the frame; needs `'wasm-unsafe-eval'`, S-FUN-26). Messages carry the kind: `{id, kind: "mermaid"|"graphviz", text}`. All renderer output is cleaned in the frame before it is sent (both kinds): parsed as SVG (not well-formed → error), `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>` removed, `on…` attributes removed, `href`/`xlink:href` removed unless a same-document reference (`#id`) — Graphviz turns `URL`/`href` attributes into links, which are dropped (links in diagrams: not supported). Cleaning also removes embedded `<image>` elements, `<style>` blocks that `@import` or load an external `url(…)` (only `#id` and `data:` allowed), and animations (`animate`, `set`, …) that target `href` or `on…`, and any attribute (incl. `style`, `fill`, `filter`, `marker-*`) whose value has `@import` or a `url(…)` other than `#id`/`data:` (C7-05); `fill`/`stroke` are set to `none` instead of removed, so the shape does not inherit a parent's paint (C8-01). Graphviz `image=` gets no host files (its WebAssembly file system is empty) and any `<image>` is removed (checked in T-HARD-03). Graphviz sizes (pt) shown at pt × 4/3 px. Displayed size of any diagram: longest side at most 20 000 px, ratio kept (C7-07). After a WebAssembly crash (abort, out of memory) or a failed load, the Graphviz instance is dropped and loaded again on the next render. Known limit (C6-09): Graphviz layout runs without pausing; a pathological graph can block the window until it finishes (the 10 s timeout cannot interrupt it) — Worker spike in Plan. While a diagram that is not cached yet is drawn, the preview shows "Rendering Mermaid|Graphviz diagram…", painted before the work starts. Frame files renamed to `diagram.html`/`diagram.js`.
- **S-FUN-45** Pictures, step 2c — Pikchr (2026-12-11/12): `.pikchr` and `.pic` items (legacy troff pic is mostly compatible; user 2026-12-12) open in the text editor with a live diagram preview, and `@embed picture/<file>.pikchr|.pic` renders in the story preview — same frame, cache, timeouts, cleaning (`cleanSvg`) and `<img>` display as S-FUN-43/44; message kind `"pikchr"`. Renderer: pikchr-js 0.1.4 (0BSD; Pikchr check-in 20260403102956 as WebAssembly inline in the script; loaded on first use inside the frame; `'wasm-unsafe-eval'`, S-FUN-26). Called with the plain-text error flag: a syntax error is shown as Pikchr's own message with the source line and a caret (monospace); an empty source gives "empty Pikchr diagram". Output of Pikchr `print` statements (written before the picture) is not shown (C7-01). Pikchr escapes `<`/`>` in labels but passes HTML entities through; because the SVG is shown as XML (`<img>`), named entities (`&rarr;`, `&nbsp;`, `&Tab;` …) are turned into numeric references in the frame; an unknown name (any length) and a numeric reference to a character XML does not allow (e.g. `&#11;`, `&#55296;`, `&#65535;`) are shown literally (`&amp;…;`) instead of breaking the picture (C7-02..04). Size from the viewBox (Pikchr gives no width/height). After a WebAssembly crash the Pikchr instance is dropped and loaded again. Preview feedback "Rendering Pikchr diagram…". Pikchr has no links, images or scripting (`sh` removed upstream), so no extra rules beyond S-FUN-44 cleaning.
- **S-FUN-46** Pictures, step 2d — nomnoml (2026-12-12): `.nomnoml` items open in the text editor with a live diagram preview, and `@embed picture/<file>.nomnoml` renders in the story preview — same frame, cache, timeouts, cleaning (`cleanSvg`) and `<img>` display as S-FUN-43/44/45; message kind `"nomnoml"`. Renderer: nomnoml 1.7.0 (MIT, pure JavaScript, layout by graphre 0.1.3, MIT; loaded on first use inside the frame; no WebAssembly). `renderSvg(text, document)` is used (the frame's `document` only gives a `<canvas>` to measure text); `#import` directives are not resolved (no file access: the line stays as text, the imported part is missing). A syntax error is shown as nomnoml's message ("Parse error at line L column C, expected … but got …"); a source without nodes gives "empty nomnoml diagram"; a character XML does not allow (control characters, lone surrogates) anywhere in the source gives "invalid character in diagram (U+XXXX, line L)" (C8-03); classifier/style names that nomnoml mishandles (`<constructor>`, `<toString>`) give "nomnoml error (unknown classifier or style name?): …" (C8-04); the viewBox is read as numbers incl. exponents (`4e+300`, C8-02). nomnoml escapes text and attribute values, but style directives (`#fill`, `#stroke`, `#background`, `#font`, custom styles `#.name: fill=… stroke=…`) go into SVG attributes as written: a value with an external `url(…)` or `@import` is neutralised by `cleanSvg` (C7-05): `fill`/`stroke` become `none` (shape transparent / outline hidden, text stays readable, C8-01), other attributes are removed. The diagram source is copied into the SVG `<desc>` (escaped text, not shown). Huge `#spacing`/`#fontSize`/`#padding` are capped by the 20 000 px rule (S-FUN-44); `#zoom` has no effect on the picture (nomnoml applies it only to its canvas output, C8-07). Rendering is synchronous JavaScript: a very large diagram (hundreds of nested or thousands of connected nodes) blocks the frame for seconds, and the 10 s timeout cannot interrupt it — same limit as Graphviz (C6-09), see the Worker spike in Plan (C8-05). Preview feedback "Rendering nomnoml diagram…".
- **S-FUN-47** Pictures, step 2e — WaveDrom (2026-12-12): `.wavedrom` and `.wavejson` items open in the text editor with a live diagram preview, and `@embed picture/<file>.wavedrom|.wavejson` renders in the story preview — same frame, cache, timeouts, cleaning (`cleanSvg`) and `<img>` display as S-FUN-43..46; message kind `"wavedrom"`. Renderer: wavedrom 3.11.1 (MIT, pure JavaScript, with onml, tspan, logidrom, bit-field; loaded on first use inside the frame, no WebAssembly); timing diagrams (`signal`), logic circuits (`assign`) and register diagrams (`reg`). The item is WaveJSON read as **data** with json5 2.2.3 (comments, unquoted keys, single quotes, trailing commas allowed); it is never run as JavaScript: wavedrom's own loader (`eva`/`evaSource`, `new Function`) is not used, so WaveJSON written as a program (IIFE, function calls) gives the JSON5 syntax error ("JSON5: invalid character … at line:column"); the frame CSP forbids `eval` as well (S-FUN-26). Root check with wavedrom's wording: an object with `signal`, `assign` or `reg` as array, else an error. Skins via `config.skin`: `default`, `narrow`, `narrower`, `narrowerer`, `lowkey`, `dark`; unknown names (incl. `constructor`, `__proto__`) use `default`. Labels: plain text is escaped and supports wavedrom's tags `<b> <i> <sub> <sup> <o> <ins> <s> <tt>`; HTML entities in plain text show literally (`&rarr;` stays `&rarr;`; type the character instead). Rich-text labels (onml arrays such as `["tspan", {"fill": "red"}, "x"]`) become SVG elements: wavedrom removes scripts, `foreignObject`, `iframe`, animations, `on…` attributes and `javascript:`/`data:` links; `cleanSvg` removes the rest (external links, images, `@import`/external `url(…)` — fill/stroke become `none`); entities in rich text are converted like Pikchr (S-FUN-45); a `<style>` element whose text holds markup (`</style><script>`) makes the output invalid → "renderer output is not valid SVG". Errors: "empty WaveDrom diagram" (nothing to draw, e.g. `signal: []`), "WaveDrom produced no picture" (output without `<svg`), "WaveDrom error (unexpected value in the diagram?): …" (wrong value types the renderer trips over), "invalid character in diagram (U+XXXX[, line L])" (control characters in the source or produced by a `\u0001` escape). Size limits, checked before rendering because rendering is synchronous and cannot be interrupted by the 10 s timeout (like C6-09/C8-05; one signal grows quadratically): per signal wave length × period × hscale (hscale capped at 100 as by wavedrom) < 8 000 bricks, all signals together ≤ 50 000, `phase` ≤ 1 000, groups nested ≤ 100 deep, register bits (sum and `config.bits`) ≤ 4 096, `config.lanes` ≤ 256 → "WaveDrom diagram too large: … (limit N)"; displayed size capped at 20 000 px (S-FUN-44). Preview feedback "Rendering WaveDrom diagram…".
- **S-FUN-48** Picture source as code (2026-12-12, user): a text picture under `picture/` (SVG and every diagram kind, S-FUN-42..47, S-FUN-49) can be embedded as its source, so the file is not kept twice (no copy in `code/`). Same `show=` option as code embeds (S-FUN-35): none or `show=output` → picture (as before); `show=code` → source as escaped code block with caption, picture not drawn; `show=both` → picture, then source below it, in one embed box; if the picture fails (render error, not rendered), the error is shown with the source still below it (C9-05). Markers (`#name`, S-FUN-10/41) work on the source: `@embed picture/x.wavedrom#part show=code`; with a picture shown (`show=both`/`output`/none) `#name` → error box "markers (#name) on pictures only with show=code". Raster pictures with `show=code|both` → error box "raster pictures have no source to show". Source read fresh like text embeds (live, S-FUN-41); the picture and its source are fetched separately (preview `sources` keys `<path>` and `src:<path>`; a path cannot contain `:`).
- **S-FUN-49** Pictures, step 2f — D2 (2026-12-12): `.d2` items open in the text editor with a live diagram preview, and `@embed picture/<file>.d2` renders in the story preview — same frame, cache, cleaning (`cleanSvg`) and `<img>` display as S-FUN-43..47; message kind `"d2"`. Renderer: @d2lang/d2 0.3.0 (MPL-2.0; formerly @terrastruct/d2, same files; D2 core 0.10.1 compiled from Go to WebAssembly, inline in the script; bundled elk-go EPL-2.0 OR GPL-3.0-or-later, F-19). Loaded on first use inside the frame; D2 runs in its own module Worker from a Blob URL (CSP `worker-src blob:` and `'wasm-unsafe-eval'`, S-FUN-26; the worker inherits the frame policy, so no network). Frame bundle about 11 MB. Rendered: the root board only, no animation (`animateInterval: 0`; layers, scenarios and steps in the source are not drawn); themes (`theme-id`, `dark-theme-id`), sketch mode, layout engines `dagre` (default) and `elk` (TALA is not bundled: `layout-engine: tala` draws with a bundled engine, no error); markdown, LaTeX and code labels are drawn as plain SVG text. D2 escapes labels. Not shown: icons and `shape: image` (D2 makes `<image>` from any `icon:` URL, incl. `javascript:`/`file:`/`data:`, removed by `cleanSvg` — the label stays), links (`link:`, markdown links → `href` removed by `cleanSvg`; tooltips not shown in `<img>`). `@import`/`...@file` imports are not resolved (no file access: error). D2 refuses itself: raw HTML in markdown, `javascript:`/`file:`/`data:` link schemes, style or theme values that are not colours (e.g. `url(…)`), more than 1024 objects ("exceeds safe limit of 1024"), too interconnected graphs (limit 8192), LaTeX over 4096 bytes. Errors: D2's source errors as "line L, column C: …", one per line; D2's limit messages as D2 words them; a source with nothing to draw on the root board (empty, comments only, only `layers`/`scenarios`/`steps`) → "empty D2 diagram"; output without `<svg` → "D2 gave no SVG"; a character XML does not allow → "invalid character in diagram (U+XXXX, line L)" (checked before rendering, C8-03); a render longer than 8 s → "D2 diagram took too long" (frame-side limit, below the app's 10 s; layout runs in the worker, so the frame stays responsive). After a timeout, a worker crash or an unknown error the D2 instance and its worker are dropped and a fresh one is started on the next render; source errors, "empty"/"invalid character" and D2's limit messages keep it, so editing such a diagram does not reload D2 (C9-02). The 8 s include D2's start-up; D2 0.3.0 ends a dropped worker only after its start-up, so a worker whose start-up hangs lives on until the frame is restarted (C9-03, accepted). Entities from markdown (`&nbsp;`, `&rarr;`, `&#8364;`) are converted like Pikchr (S-FUN-45); unknown names stay literal. Size from the viewBox, capped at 20 000 px (S-FUN-44). Preview feedback "Rendering D2 diagram…". Platforms: the Blob module Worker in the sandboxed frame is verified on Linux (WebKitGTK, T-PIC-09/21); Windows (WebView2) and macOS (WKWebView) unverified until their first release build (C9-09).
- **S-FUN-50** THIRD-PARTY-NOTICES (2026-12-12, user): `THIRD-PARTY-NOTICES.txt` at the repo root (committed) and in every app bundle (Tauri `bundle.resources`, next to the app's resources). Generated by `scripts/third-party-notices.mjs` (`make notices`; no new tool). Shipped = **npm packages bundled by vite** (both builds record their package list from `chunk.modules` via `scripts/bundled-packages.mjs` into `node_modules/.cache/ostory-notices/`; installed-only packages such as elkjs F-14 and sax F-18 are not listed) + **crates compiled into the app**: `cargo tree -e normal,no-proc-macro` for x86_64 Linux, x86_64 Windows, macOS arm64 and x86_64 (union; build-dependencies, proc-macros and crates only they use are not shipped; crates on some targets only are marked). Per package: name, version, licence expression, the licence used under when there is a choice (allow-list order MIT, Apache-2.0, …, preferring an alternative the package ships a text for), repository URL. Licence texts: the package's own files in its root (`LICENSE*`, `COPYING*`, `NOTICE*`, Cargo `license-file`; files named for an alternative not used are left out), identical texts printed once with all their users; packages without a licence file get the standard text from `scripts/licenses/<id>.txt` with their authors as copyright (objc2-*, block2, dispatch2, dlopen2, webview2-com*, alloc-stdlib). MPL-2.0 / EPL-2.0 components get a source pointer (crates.io / npm + repository), incl. the EPL code inside @hpcc-js/wasm-graphviz (Graphviz, F-16) and @d2lang/d2 (elk-go, F-19). Third-party notices files inside packages (`THIRD[-_]PARTY[-_]NOTICES*`: @d2lang/d2, @hpcc-js/wasm-graphviz, mermaid) are reproduced whole. The generator fails on a licence outside the allow list, a missing licence field, or a package with no text. CI (Linux Rust job) regenerates after the build and fails if the committed file differs (`--check`).

### 4.3 Story and embedding

- **S-FUN-08** Story paragraphs either hold own text or embed an item from another type, addressed by (type, path).
- **S-FUN-09** Embeds are live links: editing the source item updates every story that uses it.
- **S-FUN-10** Embeds may address part of an item via named markers: in code `# ost:begin <name>` … `# ost:end` (comment syntax per language); in sheets named ranges. No line/cell-number addressing.
- **S-FUN-11** Sheet values used in a story update live while the user edits the sheet (what-if).

### 4.4 Code execution (optional feature)

- **S-FUN-12** Code that draws a graph can be embedded with a "view" button that runs it and shows the output.
- **S-FUN-13** Per embed display option: code, output, or both. Final render (PDF) follows that option.
- **S-FUN-19** Python first; other languages later.
- **S-FUN-20** Execution in separate process, timeout, no network by default.
- **S-FUN-21** Output cached in the project; PDF export uses cache, no rerun needed. Stale cache (source changed) flagged.

### 4.5 Output

- **S-FUN-14** Weave: export story to PDF for sharing/printing.
- **S-FUN-15** Tangle: Code tab is source of truth; tangle exports its files into a compilable source tree. Story only references code. (noweb-style chunks in story: possible later.)

### 4.6 Storage and versioning

- **S-FUN-16** Project = folder of plain-text source files plus manifest; all diagram/sheet content in text form (git friendly).
- **S-FUN-17** Built-in version control (git, like Zim's version-control plugin): history, diff, rollback from inside the app.
- **S-FUN-18** Group collaboration v1 via git remotes; live multi-user server later.
- **S-FUN-22** Auto-commit on save, batched every N minutes (configurable); manual snapshot with message.
- **S-FUN-23** Rollback per item or whole project.
- **S-FUN-29** Project folder layout: `ostory.toml`, `story/`, `text/`, `picture/`, `sheet/`, `code/` (tab → folder), `.ostory/cache/` (run output, committed to git, S-FUN-21), `.gitattributes` (`* text=auto eol=lf`; `png jpg jpeg gif webp ico` binary, svg stays text). Missing tab folders = empty tree.
- **S-FUN-30** Manifest `ostory.toml` (TOML): `format` (int, current 1), `name`, optional `[tabs]` (S-UI-07), `[run] timeout_s` (1..3600, default 30), `network` (default false), `[vcs] autocommit_min` (0..1440, 0 = off, default 10). Invalid TOML, `format` not a positive integer, or `format` newer than supported → project not opened, clear message. Missing `format` → assumed 1 + warning. Other invalid values, unknown keys (top level and inside `[tabs]`, `[run]`, `[vcs]`) and non-table sections → default + warning. App edits keep the user's comments and layout (`toml_edit`). Empty name → folder name.
- **S-FUN-31** Path confinement: every project file access goes through the Rust backend with a project-relative `/` path; segments must be plain names (no empty, `.`, `..`, `\`, `:`, NUL); the resolved path (symlinks followed) must stay inside the project root; dangling symlinks rejected.
- **S-FUN-32** Text files UTF-8 with LF; writes are atomic (temp file `.<name>.tmp-ostory` in the same folder + rename; removed on failure), CRLF converted to LF.
- **S-FUN-33** Tree per tab = folder hierarchy of that tab's folder. Order per folder from optional `_order` file (one name per line, `#` comments; unknown/duplicate entries → warning), unlisted items alphabetically after. Not shown: dot-files, `_order`, `*.names.toml`, symlinks (warning). Limits: 32 folder levels below the tab folder (deeper contents not listed), 20 000 items (warning). Tree reloaded on tab or project switch. Keyboard per WAI-ARIA tree pattern.
- **S-FUN-34** Open/New project: folder typed as absolute path or `~/…`, or chosen with "Browse…" (native dialog, `tauri-plugin-dialog`, only permission `dialog:allow-open`; F-13). Open: picked folder is opened at once. New: picked folder is the parent; project folder = parent + name (unsafe characters and whitespace runs → `-`, leading/trailing `.`/`-` removed, empty → `new-story`, Windows device names like `CON`, `NUL`, `COM1` get a trailing `-`), follows the Name field until the folder is edited by hand or the panel mode changes. Dialog start folder (best effort): the parent picked before, else the typed path if absolute (for New its parent part); `~` and relative paths → system default. The chosen path goes through the same checks as a typed one. New: folder must not exist or be empty; creates layout, manifest from commented template, `story/start.md`. Recent projects (max 8) and last project in `settings.json` (`recentProjects`, `lastProject`); last project reopened at start (failure → warning).
- **S-FUN-35** Content formats (defined now, implemented with the editors): story embed = line on its own (also ends a running paragraph; at most one `#`; embedded file names cannot contain spaces for now) `@embed <tab-folder>/<path>[#<marker or range name>] [show=code|output|both]`; sheets = CSV, cells may hold `=formula`, named ranges in `<name>.names.toml` next to it; run cache key = sha256(source + language + runner version).

### 4.7 Backlog (ideas, not scheduled)

- **S-FUN-36** Timeframe tab (project schedule, user 2026-12-10): what still has to be done and by when — milestones and constraints (deadlines, dependencies between tasks, people's availability, budget); Gantt view optional (candidate: mermaid `gantt`, already in stack). Stored as text in its own tab folder (S-FUN-29/33). Format to be designed when scheduled.
- **S-FUN-37** Event log (later): record of what already happened (dated entries), as evidence/history; separate from S-FUN-36.

### 4.8 Open questions

None. Q-01..Q-04 resolved 2026-12-09 → S-FUN-15, S-FUN-10, S-FUN-22/23, S-FUN-19..21.
