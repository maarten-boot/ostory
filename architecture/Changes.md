# Changes

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: SemVer.

## [Unreleased]

### Added
- Project skeleton, architecture docs (Spec, Plan, TestCases, Changes, Conversation log).
- Process, UI contrast and CI pinning requirements.
- Functional spec draft (S-FUN-01..23) and test cases (T-FUN-01..22).
- Tech stack, MIT license, target OSes.
- Dependency security rules (S-SEC) and DependencyReview.md.
- Tauri 2 + Svelte 5 scaffold: tabbed shell, WCAG theme module with AA/AAA/Max presets.
- Configurable tab order and visibility (drag, Alt+Arrow, settings.json).
- CI workflow (frontend, cargo test on Linux/Windows/macOS, cargo audit/deny), Dependabot (actions, npm, cargo), pin tests.
- Contrast selector in tab bar: AA, AAA, Max, Custom minimum ratio; saved in settings.json (`theme`).
- npm licence check (`npm run licenses`), cargo fmt/clippy in CI; Spec examples tested from Spec.md.
- Projects: New/Open/Close, recent list, reopen last project; `ostory.toml` manifest; tree per tab with `_order`; per-project tab order; path confinement for all project file access.
- Text editor (CodeMirror 6) for all text items: autosave, Ctrl+S, conflict detection with reload/overwrite, markdown preview, New item, tree Refresh.
- Node ≥ 22.12 required (`engines`, `engine-strict`, `.nvmrc`).
- "Browse…" folder dialog for Open/New project (tauri-plugin-dialog 2.9.0).
- Rust ≥ 1.94 required (`rust-version`).
- Preview renders `@embed` of story/text/code items: markdown inline, code as code block, `#name` marker parts; sheet still placeholder.
- Picture tab: PNG/JPG/GIF/WebP viewer, SVG editor with live preview, picture embeds in the story preview (always as isolated images).
- Mermaid diagrams (`.mmd`): live preview and story embeds, rendered in a sandboxed frame without IPC (spike).
- Graphviz diagrams (`.dot`, `.gv`): live preview and story embeds in the same sandbox; renderer output cleaned (no scripts, handlers, links) for all diagram kinds.
- Diagram preview shows "Rendering Mermaid/Graphviz diagram…" while drawing.
- Pikchr diagrams (`.pikchr`, `.pic`): live preview and story embeds in the same sandbox; HTML entities in labels supported; Pikchr's own error message with caret.
- nomnoml diagrams (`.nomnoml`): live preview and story embeds in the same sandbox; nomnoml's own parse error message.
- WaveDrom diagrams (`.wavedrom`, `.wavejson`): timing, logic and register diagrams, live preview and story embeds in the same sandbox; WaveJSON read as JSON5 data (never run as JavaScript); all wavedrom skins; size limits against hangs.
- D2 diagrams (`.d2`): live preview and story embeds in the same sandbox; root board, themes, sketch mode, dagre/ELK layout, markdown/LaTeX/code labels; D2's own error messages with line and column; renders in a Worker, stopped after 8 s and restarted (icons, images and links not shown).
- Story embeds of text pictures (SVG, diagrams) take `show=code` (source as code, `#name` markers allowed) and `show=both` (picture + source): no copy of the source in `code/` needed.
- `Makefile` with shortcuts (`make help`, `make run`, `make test`, `make release`, `make ci`).
- `npm run check:sandbox`: diagram sandbox check in a real WebKitGTK webview incl. hostile diagrams (Linux; also in CI).
- Mermaid 12.4.1 dependency (115 npm packages checked; F-01, F-15 override-ok; elkjs not shipped, F-14).
- Each tab remembers its open item; kept per project across restarts (`projectState` in settings.json), last active tab restored.
- Release builds block the webview's own right-click menu (Reload, Back, Inspect) except in text fields and the editor (S-UI-15).
- CI runs on push to `main`/`scaffold`, pull requests to `main`, and manually.

### Changed
- Minimum Rust version 1.80 → 1.94 (`rust-version`; required by tauri-plugin-dialog 2.9.0).

### Fixed
- `make test`/`make lint`/`make ci` work on a clean tree (frontend built first); D2 is not reloaded after its own limit errors; several slow diagrams in one story no longer time out while waiting for each other; `show=both` keeps the source visible when the picture fails (C9-01, C9-02, C9-04, C9-05).
- Diagrams: a fill or stroke with an external `url(…)` is drawn as `none` instead of inheriting a dark/black paint; nomnoml: huge diagrams no longer reported as empty, control characters reported with code point and line, odd classifier names give a clear error (C8-01..04).
- Pikchr: `print` no longer breaks the picture; `&#11;`-style references, very long entity names and `&Tab;`/`&NewLine;` handled; huge diagrams shown at most 20 000 px (C7-01..04, C7-07).
- `@embed code/graph.dot` shows code again (only `picture/` diagrams are drawn); Graphviz recovers after a failed load or a WebAssembly crash; Graphviz pictures at their intended size; invalid frame request answered at once (C6-01..03, C6-05, C6-06).
- Diagrams: frame restarted after a hanging render; embeds no longer wait for the slowest one; message listener removed on restart; cache bounded by size; no render of the previous item's text after switching (C5-01..04, C5-07).
- Image view: old picture cleared while loading the next; undecodable image shows a message (C5-05).
- Reading items runs off the UI thread (C5-08).
- Browse…: a parent folder picked for New no longer leaks into a later New after Open/Recent; dialog starts in the typed folder only if absolute (C4-03/04).
- Embed preview: pending reads cancelled when the preview is off or embeds are removed; no old embed content after switching items (C4-05).
- Markers `/*ost:begin x*/` and `<!--ost:begin x-->` (closer without space) recognised (C4-06).
- Remembered items: tab switch caused by hiding a tab is saved; folder rows are not remembered (C4-07/08).
- New project named like a Windows device (`CON`, `NUL`, …) gets a safe folder name (C4-02).
- Windows build: placeholder icon set incl. `icon.ico` (required by tauri-build on Windows).
- Saved contrast theme applied before first paint (no AA flash); native controls forced light (`color-scheme`).
- Alt+Arrow tab move now skips hidden tabs (B-01).
- Broken settings.json is moved aside instead of being overwritten (B-02).
- Contrast checks cover panel, focus ring and disabled colours (B-03).
- Editor: typing was lost when closing/opening a project or switching item/tab right after typing, or after a failed save; a running save could give the next item a false conflict; a file deleted outside could not be recreated (C3-01..04).
- Reserved names (`.x`, `_order`, `*.names.toml`) refused in every path segment and for new items (C3-06/07).
- `@embed` line directly after paragraph text now recognised; more than one `#` is an error (C3-08).
- Unknown keys inside `[run]`, `[vcs]`, `[tabs]` of `ostory.toml` now warned (C3-09); tree depth limit exactly 32 levels (C3-10).
- Atomic save no longer uses `<name>.tmp-ostory` (could hit a user file); temp file removed on failure (C3-18).
- `.gitattributes` of new projects marks jpeg/gif/webp/ico binary too (C3-11).

### Security
- Licence check parses SPDX expressions correctly (AND before OR, parentheses, WITH); `(MIT OR ISC) AND GPL-3.0` was accepted before (C3-05).
- New npm deps for the editor checked on secure.software; F-11 and F-12 accepted (override-ok).
- Production CSP without 'unsafe-inline' for styles.
- CSP `frame-ancestors 'none'` → `'self'` plus `frame-src 'self'` so the app can frame its own diagram sandbox; other sites still cannot frame the app. `script-src` names only the platform's own app origin (Windows origin moved to `tauri.windows.conf.json`, C5-06). `'wasm-unsafe-eval'` added for Graphviz (WebAssembly); `'unsafe-eval'` still forbidden.
- Diagram output cleaning also removes embedded images, loading stylesheets and link/handler animations; sandbox check fails on any link, image or external load in the output (C6-04, C6-07). CI sandbox step last in the job, with retries and a time limit (C6-08).
- @hpcc-js/wasm-graphviz 1.32.1 added; bundled Graphviz is EPL-2.0 (F-16, accepted).
- pikchr-js 0.1.4 added (0BSD, 0 deps, secure.software pass; bundled Pikchr = current upstream trunk).
- Diagram output cleaning also removes attributes that load something (`fill="url(https://…)"`, `style` with `@import`); sandbox check checks every attribute again, self-tests its rules, exits with a clear message on WebKitGTK < 2.40 (C7-05, C7-06).
- Sandbox check: hostile Pikchr samples; CSS load rules applied to CSS only; full result read from the page (long fail lists were cut off and shown as "timeout").
- nomnoml 1.7.0 + graphre 0.1.3 added (MIT, pure JS, secure.software pass; TH16102 explained: escaped bidi characters in an unbundled CodeMirror file).
- Sandbox check: expected nomnoml errors and `fill="none"` checks; unquoted handlers/links flagged again (C8-06).
- Sandbox check: hostile nomnoml samples (style directives with external `url(`/`@import` — first renderer that puts them into attributes); event handlers and links found by attribute name, so ` onload=` inside an escaped value is not a false alarm.
- wavedrom 3.11.1 + json5 2.2.3 added (8 packages, MIT/BSD/BlueOak; secure.software 7 pass, wavedrom warning SQ34302/TH17104 = false positive in unbundled files, F-17; sax BlueOak-1.0.0 not bundled, named override F-18). wavedrom's `eva`/`evaSource` (`new Function`) not used.
- Sandbox check: WaveDrom samples (rich-text labels with handlers, scripts, `url(`/`@import`, external images/links, `feImage`, `foreignObject`, animations; JavaScript instead of data; size limits).
- @d2lang/d2 0.3.0 added (MPL-2.0, 0 deps, secure.software pass; replaces deprecated @terrastruct/d2, same files); bundled elk-go EPL-2.0 OR GPL-3.0-or-later inside the WebAssembly (F-19, accepted). CSP `worker-src blob:` (app and frame) for D2's Worker; the worker inherits the frame policy (no network).
- Sandbox check: D2 samples (markup labels, markdown/LaTeX links and images, `link:`/tooltips, icons with https/`javascript:`/`file:`/`data:` URLs, HTML code blocks; expected D2 refusals; 8 s timeout followed by a fresh worker).
