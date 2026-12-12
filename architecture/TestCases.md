# Ost-ory — Test cases

Format: ID · Spec ref · description · type (auto/manual) · status (planned/implemented/passing/failing).

## UI

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-UI-01 | S-UI-01 | Default theme: background #FFFFFF, text #000000 | auto | passing (src/lib/theme.test.ts) |
| T-UI-02 | S-UI-02 | Every fg/bg pair in each theme ≥ 4.5:1 (computed WCAG ratio) | auto | passing (src/lib/theme.test.ts) |
| T-UI-03 | S-UI-03/12 | Contrast select + Min ratio field change colours live and persist across restart | manual | pass 2026-12-10 (Ubuntu 24.04) |
| T-UI-04 | S-UI-03/12 | `theme` from settings.json parsed; invalid preset/ratio → default/clamp + warnings | auto | passing (src/lib/theme.test.ts) |
| T-UI-05 | S-UI-04 | Presets AA/AAA/Max give all pairs ≥ 4.5 / 7 / 21 | auto | passing (src/lib/theme.test.ts) |
| T-UI-06 | S-UI-05 | Custom ratio < 4.5 rejected or clamped to 4.5 | auto | passing (src/lib/theme.test.ts) |
| T-UI-07 | S-UI-06 | `tabs.order` from config applied | auto | passing (src/lib/tabs.test.ts) |
| T-UI-08 | S-UI-06 | Drag move and Alt+Arrow shift reorder tabs; shift skips hidden tabs (B-01) | auto (logic) + manual (UI) | logic passing; UI drag + Alt+Arrow pass 2026-12-10 (Ubuntu 24.04); skip-hidden in UI not yet confirmed |
| T-UI-09 | S-UI-08 | Hidden tabs not shown; Story cannot be hidden | auto | passing |
| T-UI-10 | S-UI-07/10 | settings.json missing → defaults; roundtrip; invalid JSON / non-object → error; broken file quarantined, never overwritten (B-02) | auto (Rust) | passing (src-tauri/src/settings.rs, 6 tests) |
| T-UI-11 | S-UI-09 | Default order Story, Text, Picture, Sheet, Code | auto | passing |
| T-UI-12 | S-UI-10 | Unknown/duplicate ignored, missing appended, non-list → default, warnings emitted | auto | passing |
| T-UI-13 | S-UI-07 | Reorder in UI persists across app restart | manual | pass 2026-12-10 (order, Ubuntu 24.04); hidden-tab persistence not yet confirmed |
| T-UI-14 | S-UI-02 | Contrast formula correct (black/white 21, equal 1, #767676/white 4.54) | auto | passing |
| T-UI-15 | S-UI-11 | Every preset defines all PAIRS colours; extra pairs (panel, focus, disabled) meet minRatio | auto | passing |
| T-UI-16 | S-UI-04/13 | Custom theme for ratios 4.5..21: all pairs ≥ ratio, white bg, black fg; 21 → pure black/white | auto | passing (src/lib/theme.test.ts) |
| T-UI-17 | S-UI-14 | Start with saved non-AA theme: no AA flash; with dark OS/GTK theme, select popup and spinners are light and readable | manual | planned |
| T-UI-18 | S-UI-10/12 | Spec examples E-01, E-03, E-04 (read from Spec.md) give documented results | auto | passing (src/lib/examples.test.ts) |
| T-UI-19 | S-UI-15 | Guard: blocks on plain elements, buttons, checkboxes, select, read-only fields; allows in text inputs, textarea, contenteditable | auto | passing (src/lib/contextmenu.test.ts) |
| T-UI-20 | S-UI-15 | Release build (`npx tauri build --no-bundle`): right-click on tab bar/tree/preview → no menu; in editor and text fields → Cut/Copy/Paste menu. `--debug` build → full menu with Inspect | manual | pass (Linux release, 2026-12-10); F5/Ctrl+R: no effect on Linux release; Windows/macOS open |
| T-UI-21 | S-UI-16 | Open a file in Text, switch to Code and open another, back to Text → Text file open again; back to Code → Code file; open other project → its own remembered items (none for a new project) | manual | pass (Linux 2026-12-11, session part) |
| T-UI-22 | S-UI-16 | projectState read/write: valid entry, invalid parts dropped with warnings, itemOfTab rules, pruning to recent projects | auto | passing (src/lib/session.test.ts) |
| T-UI-23 | S-UI-16 | Restart: app reopens last project on the last active tab with each tab's last item; remembered item deleted outside → editor shows "not found" | manual | pass (Linux 2026-12-11) |
| T-UI-24 | S-UI-16, S-FUN-34 | Crosscheck-04 UI fixes: New→Browse, then Open/Recent, then New + Name → Folder not replaced by old parent; hide active tab, restart → new active tab restored; open a file in Text, then click a folder row in the Text tree, restart → Text shows that file again | manual | pass (Linux 2026-12-11) |

## CI

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-CI-01 | S-CI-01 | Every `uses:` in workflows references 40-hex SHA (except local `./`) — `src/ci.test.ts` | auto | pass |
| T-CI-02 | S-CI-02 | Every pinned `uses:` has `# vX.Y.Z` comment — `src/ci.test.ts` | auto | pass |
| T-CI-03 | S-CI-04 | Every unpinned/non-latest action has reason comment + Spec §3.1 entry (none: all pinned, latest 2026-12-10) | manual | pass |
| T-CI-04 | S-CI-05 | `.github/dependabot.yml` contains `github-actions`, `npm`, `cargo` ecosystems — `src/ci.test.ts` | auto | pass |
| T-CI-05 | S-CI-06 | CI run green on push: frontend, rust ×3 OS, rust-audit | auto (CI) | pass: run 48519385105 @ 58118f3, all 5 jobs green (earlier run 48447679027 failed on Windows: missing icon.ico) |
| T-CI-06 | S-CI-07 | Workflow has `permissions: contents: read`, every checkout `persist-credentials: false`, only `actions/*` | manual | pass |
| T-CI-07 | §4.1a | `npm ci` with Node < 22.12 fails with EBADENGINE | manual | planned |
| T-CI-08 | S-CI-06 | `cargo fmt --check` and `cargo clippy --all-targets -D warnings` clean | auto | passing locally; CI job `rust` (Linux) |

## Functional

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-FUN-01 | S-FUN-02/03 | Five tabs present; each has tree left + content pane center; selecting tree node loads item | auto (e2e) | planned |
| T-FUN-02 | S-FUN-03 | Story tree supports nested chapters/sections, reorder | auto (e2e) | planned |
| T-FUN-03 | S-FUN-04 | Markdown item renders; plain text item shown verbatim | auto | planned |
| T-FUN-04 | S-FUN-05 | Mermaid, Graphviz, draw.io sources render to SVG; SVG/PNG display | auto | partly: SVG/PNG, Mermaid, Graphviz via T-PIC-01..12; draw.io planned |
| T-FUN-05 | S-FUN-05/16 | Diagram items saved as source text, no rendered binary in project | auto | planned |
| T-FUN-06 | S-FUN-06 | Sheet formula recalculates on cell change | auto | planned |
| T-FUN-07 | S-FUN-07 | Code item highlighted per language (py, c, cpp, go, rs) | auto | planned |
| T-FUN-08 | S-FUN-08 | Story paragraph embeds item by (type, path); own-text paragraph works | auto | planned |
| T-FUN-09 | S-FUN-09 | Edit source item → all stories embedding it show change | auto | planned |
| T-FUN-10 | S-FUN-10 | Embed `ost:begin/end` marker region; source edits outside region keep embed correct | auto | planned |
| T-FUN-11 | S-FUN-10 | Missing/renamed marker → broken-embed warning, no crash | auto | planned |
| T-FUN-12 | S-FUN-10 | Sheet named range embed | auto | planned |
| T-FUN-13 | S-FUN-11 | Sheet value change updates story view live (no save needed) | auto (e2e) | planned |
| T-FUN-14 | S-FUN-12 | View button runs Python graph code, output shown | auto | planned |
| T-FUN-15 | S-FUN-13 | Display option code/output/both respected in view and PDF | auto | planned |
| T-FUN-16 | S-FUN-20 | Execution killed after timeout; network access blocked by default | auto | planned |
| T-FUN-17 | S-FUN-21 | PDF export uses cached output without rerun; stale cache flagged | auto | planned |
| T-FUN-18 | S-FUN-14 | Story exports to PDF containing text, pictures, sheet values, code | auto | planned |
| T-FUN-19 | S-FUN-15 | Tangle exports Code tab files; exported tree compiles (sample C/Go/Rust/Python) | auto | planned |
| T-FUN-20 | S-FUN-17/22 | Save creates commit (batched per interval); manual snapshot with message | auto | planned |
| T-FUN-21 | S-FUN-23 | Rollback single item; rollback whole project | auto | planned |
| T-FUN-22 | S-FUN-18 | Push/pull project to git remote | manual | planned |

## Project

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-PRJ-01 | S-FUN-31 | Relative-path check rejects empty, `.`, `..`, absolute, `\\`, `:`, `//`; symlink escape and dangling symlink rejected | auto (Rust) | passing (project.rs: check_rel_rejects_escapes, safe_join_confines_and_rejects_symlink_escape) |
| T-PRJ-02 | S-FUN-30 | Manifest defaults; invalid values → default + warning; unknown key warning (top level and inside `[tabs]`/`[run]`/`[vcs]`, C3-09); non-table section warning; format missing → warning; format 0/"1"/newer/invalid TOML → error | auto (Rust) | passing (manifest_defaults_and_warnings, manifest_format_errors) |
| T-PRJ-03 | S-FUN-30, S-UI-07 | `[tabs]` read as JSON; set/remove `[tabs]` keeps comments; name with quotes escaped | auto (Rust) | passing (manifest_tabs_as_json, set_tabs_keeps_comments, new_manifest_escapes_name) |
| T-PRJ-04 | S-FUN-29/34 | Create builds layout + manifest + .gitattributes; create in non-empty folder / blank name fails; open non-project fails | auto (Rust) | passing (create_and_open, open_rejects_non_project) |
| T-PRJ-05 | S-FUN-33 | Tree: `_order` first, rest alphabetical; dot-files, `_order`, `*.names.toml` hidden; unknown/duplicate `_order` entries warn; symlinks skipped; unknown tab error; depth limit (levels below tab folder) and node limit warn (C3-10) | auto (Rust) | passing (tree_order_and_filters, tree_skips_symlinks, tree_limits) |
| T-PRJ-06 | S-UI-07 | "Only for this project": tab changes go to ostory.toml (comments kept); unchecking removes `[tabs]`; user settings unchanged | manual | planned |
| T-PRJ-07 | S-FUN-34 | New/Open via typed path and `~`; recent list; last project reopened at start; Close forgets it | manual | partial 2026-12-10 Linux: New + Story tree (start.md) ok; open/recent/reopen/close not yet reported |
| T-PRJ-08 | S-FUN-33 | Tree keyboard: Up/Down/Home/End, Right expand/child, Left collapse/parent, Enter select; selected item shown in content pane | manual | planned |
| T-PRJ-09 | S-FUN-34 | Recent list: most recent first, no duplicates, max 8, junk dropped | auto | passing (src/lib/project.test.ts) |
| T-PRJ-10 | S-FUN-33 | Visible tree rows follow expansion; parent navigation stops at tab folder | auto | passing (src/lib/project.test.ts) |
| T-PRJ-11 | S-FUN-34 | New project folder from parent + name: separator of parent kept, unsafe characters → `-`, empty/dots → `new-story`, Windows device names + `-` (C4-02); dialog start folder only for absolute paths, parent for New (C4-04) | auto | passing (src/lib/project.test.ts) |
| T-PRJ-12 | S-FUN-34 | Browse…: Open picks folder and opens it; New picks parent, folder follows Name; Cancel changes nothing; dialog is native and readable | manual | pass (Linux 2026-12-10) |

## Text items and editor

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-TXT-01 | S-FUN-40 | Markdown renders headings, emphasis, code | auto | passing (src/lib/markdown.test.ts) |
| T-TXT-02 | S-FUN-40, S-FUN-26 | Raw HTML/script escaped; javascript:/vbscript:/file: links dropped | auto | passing |
| T-TXT-03 | S-FUN-35 | `@embed` parse: valid forms; bad paths/options and more than one `#` rejected | auto | passing |
| T-TXT-04 | S-FUN-35/40 | `@embed` rendered as escaped placeholder; invalid → warning block; embed line directly after a paragraph line ends it (C3-08) | auto | passing |
| T-TXT-05 | S-FUN-38 | New item name: `.md` added, extension kept, bad names rejected (incl. `*.names.toml`, C3-07) | auto | passing (src/lib/project.test.ts) |
| T-TXT-06 | S-FUN-38 | Read/write: CRLF→LF, create must not exist, rev conflict leaves file untouched, reserved names in any segment / outside paths and non-UTF-8 rejected (C3-06); missing file → "not found" (C3-04); temp file `.<name>.tmp-ostory` never touches a user file (C3-18) | auto (Rust) | passing (text_read_write_conflict, text_rejects_bad_targets, read_missing_says_not_found, atomic_write_temp_name) |
| T-TXT-07 | S-FUN-38/39/40 | In app: open, edit, autosave, Ctrl+S, preview toggle; edit file outside → Conflict + Reload/Overwrite; New item; Refresh | manual | pass (Linux dev, 2026-12-10) |
| T-TXT-08 | S-FUN-39, S-FUN-26 | Production build (`npx tauri build --debug --no-bundle`): editor styled (CSP ok), selection readable in AA and Max | manual | pass (Linux release, 2026-12-10) |
| T-TXT-09 | S-FUN-39 | Save safety (C3-01..04): type then Close project at once → text saved; type, change file outside, then click other item / tab / Close → refused with warning, buffer kept; delete file outside, type → Conflict, "Overwrite with my version" recreates it | manual | pass (Linux dev, 2026-12-10) |
| T-EMB-01 | S-FUN-10/41 | Markers: named part with `#`, `//`, `--`, `;`, `%`, `/* */`, `<!--` comments, closer glued to the name (C4-06); nested markers dropped; missing/unclosed/duplicate/partial-name → error | auto | passing (src/lib/embed.test.ts) |
| T-EMB-02 | S-FUN-41 | Rendering: code embed escaped with caption; markdown embed rendered, HTML escaped, nested embed not expanded; show=code/output/both; loading, read error, marker error, picture placeholder; embedTargets unique text-type targets | auto | passing (src/lib/embed.test.ts) |
| T-EMB-03 | S-FUN-41, S-FUN-09 | In app: story embeds code file part (`#name`) and a text `.md`; edit the source item, return to the story → preview shows new content; delete source → error box; readable in AA and Max | manual | pass (Linux 2026-12-11) |
| T-EMB-04 | S-FUN-48 | `embedTargets`: picture with `show=code` → only `src:<path>` (not drawn), `show=both` → `<path>` + `src:<path>`, `show=output`/none → `<path>`, raster `show=code` → nothing; render: `show=code` → escaped code block, no `<img>`; `#part show=code` → marker part only; `show=both` → `<img>` before `<pre>`, loading until both are there; `show=output` → picture; SVG source `<svg onload=…>` escaped; read error shown; raster + `show=code` → "raster pictures have no source to show"; `#name` with `show=both` → error; unknown marker → error box | auto (vitest) | pass (2026-12-12) |
| T-EMB-05 | S-FUN-48 | In app (release): story with `@embed picture/t.wavedrom show=code` → WaveDrom source as code, no picture; `show=both` → picture with source below; no option → picture only; add `// ost:begin x` … `// ost:end` around one signal (JSON5 comments) → `@embed picture/t.wavedrom#x show=code` shows that part, picture still renders; edit the picture file in its tab → story preview updates (live); `@embed picture/i.png show=code` → error box | manual | open |
| T-PIC-01 | S-FUN-42 | Picture helpers: types by extension; SVG data URL is base64 UTF-8 and round-trips | auto | passing (src/lib/picture.test.ts) |
| T-PIC-02 | S-FUN-42 | Picture embeds: SVG → `<img>` data URL (script inert, no inline `<svg>`); raster → blob URL, other schemes refused; `#name` → error; read error shown | auto | passing (src/lib/embed.test.ts) |
| T-PIC-03 | S-FUN-42 | Rust read_bytes: content, not found, reserved/outside paths refused, exactly 20 MiB ok / 20 MiB + 1 refused | auto (Rust) | passing (project.rs: bytes_read_rules) |
| T-PIC-04 | S-FUN-42 | In app: open PNG/JPG in Picture tab → image + size; open SVG → editor + live preview; SVG with `<script>` does nothing; story `@embed picture/x.svg` and `.png` show the images; release build (CSP) same | manual | pass (Linux dev + release, 2026-12-11) |
| T-PIC-05 | S-FUN-43, C7-07 | Rendered diagram SVG gets width/height from viewBox; `width="100%"`/`style` removed from root tag only; no viewBox → unchanged; longest side capped at 20 000 px, ratio kept | auto | passing (src/sandbox/svgsize.test.ts) |
| T-PIC-06 | S-FUN-43 | Mermaid embed: rendered data: URL shown as `<img>`; source text never used as SVG ("diagram not rendered"); render error shown | auto | passing (src/lib/embed.test.ts) |
| T-PIC-07 | S-FUN-43, S-FUN-26 | In app (dev + **release**): new `picture/flow.mmd` → live diagram; syntax error → message, last picture stays; story `@embed picture/flow.mmd` shows it; `layout: elk` → clear error; **Sandbox probe** under preview: `origin` = null, `tauriInternals`/`webkitHandlers`/`webview2`/`ipcGlobal` = undefined, `parentDocument` = blocked, `invoke` = absent or refused, both IPC URLs = blocked (any REACHED/REACHABLE = fail); C5-21: node labels of several words are not clipped | manual | pass (Linux release, 2026-12-11; again after C5 fixes); Windows/macOS open |
| T-PIC-10 | S-FUN-42, C5-05 | In app: switching between two images clears the old one while the next loads; a non-image file named `picture/x.png` shows "cannot display this image…" | manual | pass (Linux release, 2026-12-11) |
| T-PIC-11 | S-FUN-44, C6-01, C6-05 | Diagram kind by extension (`.mmd` Mermaid, `.dot`/`.gv` Graphviz); Graphviz embeds like Mermaid (only rendered data: URL, never source as SVG); only `picture/` targets drawn (`code/graph.dot` stays code); Graphviz pt size × 4/3. `cleanSvg` itself has no unit test (needs a DOM; jsdom would be a new dependency) — covered by T-HARD-03 | auto | passing (src/sandbox/svgsize.test.ts, src/lib/embed.test.ts) |
| T-PIC-12 | S-FUN-44 | In app (release): new `picture/g.dot` → live Graphviz preview; syntax error → message, last picture stays; story `@embed picture/g.dot` shows it; probe still all blocked | manual | pass (Linux release, 2026-12-11) |
| T-PIC-13 | S-FUN-44 | In app: editing a `.dot` item shows "Rendering Graphviz diagram…" while drawing (not for unchanged/cached text); same for Mermaid; message gone when the picture or error appears | manual | pass (Linux release, 2026-12-11) |
| T-PIC-14 | S-FUN-45 | `diagramKind()`: `.pikchr`/`.pic` (any case) → pikchr, `.pict` and bare `pikchr` → null; `pikchrResult()`: SVG passes, error text (width < 0) and non-SVG output throw with the text, empty diagram → "empty Pikchr diagram"; `embedFetch("picture/k.pikchr")` = diagram, `code/k.pic` = text; `pikchrResult()` drops `print` output before `<svg>` (C7-01); `htmlEntitiesToXml()`: named HTML entities → numeric refs, XML entities and valid numeric refs (decimal/hex) kept, unknown names of any length (C7-03) and numeric refs to characters XML forbids (`&#0;`, `&#11;`, surrogates, `&#65534;`/`&#65535;`, > 0x10FFFF; C7-02) → literal `&amp;…;` | auto (vitest svgsize.test.ts, embed.test.ts) | pass |
| T-PIC-15 | S-FUN-45 | In app (release): new `picture/p.pikchr` with `box "Hello &rarr; you" fit; arrow; circle "OK"` → live preview ("Rendering Pikchr diagram…" briefly), arrow character shown; typo (`boxx`) → Pikchr error with source line and caret, last good picture stays; fix → picture updates; empty file → "empty Pikchr diagram"; `@embed picture/p.pikchr` in a story → picture in preview; new item `picture/q.pic` with the same text → same; `code/x.pic` embed shows source as code | manual | pass (Linux release, 2026-12-12) |
| T-PIC-16 | S-FUN-46 | `diagramKind()`: `.nomnoml` (any case) → nomnoml, `.noml` and bare `nomnoml` → null; `nomnomlResult()`: SVG with positive viewBox passes unchanged, 0-wide or missing viewBox → "empty nomnoml diagram"; exponents/decimals (`4e+300`, `1e+21`, `1.5`) pass, `Infinity` → "too large", `NaN` → empty (C8-02); `checkXmlText()`: tab/CR/LF, accents, emoji pass, U+0001 (with line number), lone U+D800, U+FFFF rejected (C8-03); `embedFetch("picture/u.nomnoml")` and `picture/U.NOMNOML` = diagram, `code/u.nomnoml` = text | auto (vitest) | pass (2026-12-12) |
| T-PIC-17 | S-FUN-46 | In app (release): new `picture/u.nomnoml` with `[Pirate|eyeCount: Int|raid()]->[<database>Rum]` → live preview ("Rendering nomnoml diagram…" briefly), class box and database drawn; typo (remove last `]`) → "Parse error at line 1 column …", last good picture stays; fix → picture updates; empty file → "empty nomnoml diagram"; `#fill: url(https://example.com/x.png)` line → picture still shown, box transparent (not dark), text readable, nothing loaded (C8-01); `#direction: right` + `#.box: fill=#8f8 dashed` + `[<box>Styled]` → green dashed box; `@embed picture/u.nomnoml` in a story → picture in preview; `code/u.nomnoml` embed shows source as code | manual | pass (Linux release, 2026-12-12; re-run after C8-01 pass) |
| T-PIC-18 | S-FUN-47 | `diagramKind()`: `.wavedrom`/`.wavejson` (any case) → wavedrom, `.json`, `.wave`, bare `wavedrom` → null; `wavedromSource()`: signal/assign/reg roots pass, non-object root, missing key, non-array `signal`/`assign`/`reg` → wavedrom's messages; limits: one signal wave × period × hscale (hscale capped at 100) ≥ 8000 → "too large … of one signal", sum over all signals (incl. groups) > 50 000, `phase` > 1000, groups nested > 100, reg bits > 4096 (incl. NaN), `config.bits` > 4096, `config.lanes` > 256; `wavedromResult()`: 0-high → "empty WaveDrom diagram", `<div>` → "WaveDrom produced no picture", Infinity → too large; `checkXmlText(…, false)` without line. Real wavedrom 3.11.1 + json5 (`wavedromSvg`): signal/assign/reg render, `config.skin` dark used, `constructor`/`__proto__` fall back to default, IIFE and `String(1)` rejected by JSON5 (no JS run), JSON5 syntax error text, TypeError wrapped, control char from source (with line) and from `\u0001` escape (without), plain-text `<script>` escaped, rich-text `script`/`onload` dropped by wavedrom, external `url(` and `&nbsp;` left for cleanSvg/htmlEntitiesToXml; `embedFetch("picture/u.wavedrom"/".wavejson")` = diagram | auto (vitest) | pass (2026-12-12) |
| T-PIC-19 | S-FUN-47 | In app (release): new `picture/t.wavedrom` with `{signal: [{name: 'clk', wave: 'p.....'}, {name: 'dat', wave: 'x.=.x.', data: ['head']}], config: {hscale: 2}}` → live preview ("Rendering WaveDrom diagram…" briefly), clock and data lane drawn; typo (remove last `}`) → "JSON5: invalid end of input …", last good picture stays; fix → picture updates; `config: {skin: 'dark'}` → dark background; `{signal: []}` → "empty WaveDrom diagram"; `{reg: [{bits: 8, name: 'lo'}, {bits: 8, name: 'hi'}]}` → register drawn; `{assign: [['out', ['&', 'a', 'b']]]}` → AND gate drawn; `period: 1e5` on a signal → "WaveDrom diagram too large"; rich-text label `name: ['tspan', {fill: 'url(https://example.com/x.png)'}, 'A']` → picture shown, nothing loaded; same content as `picture/t.wavejson` → same picture; `@embed picture/t.wavedrom` in a story → picture in preview; `code/t.wavedrom` embed shows source as code | manual | pass (Linux release, 2026-12-12) |
| T-PIC-20 | S-FUN-49 | `diagramKind()`: `.d2` (any case) → d2, `.d2.txt`, bare `d2` → null. Real @d2lang/d2 0.3.0 (Node build, `d2-render.test.ts`): shapes + markdown + code render as plain SVG (`<svg`, viewBox, no `foreignObject`, no XML prolog); layers in source + `animate-interval` → only root board drawn (`animateInterval: 0`); source errors → "line L, column C: …" lines (missing destination + unterminated map; `@other` import → "failed to import"; `javascript:` link → "unsafe URL scheme"; `url(…)` fill → "valid named color"); empty / comment-only → "empty D2 diagram"; labels `&nbsp; <script>` escaped; 40-node full graph → "too interconnected" (D2 limit); `d2Diagnostics` non-list → null; `d2Result`: no `<svg` → "D2 gave no SVG", background only → empty, XML prolog cut | auto (vitest) | pass (2026-12-12) |
| T-PIC-08 | S-FUN-43, F-14 | Sandbox build fails if an elkjs module is bundled (alias removed → "elkjs must not be bundled") | auto (every `npm run build`, CI) | passing (guard verified 2026-12-11) |
| T-PIC-09 | S-FUN-43, S-FUN-44, S-FUN-45, S-FUN-46, S-FUN-47, S-FUN-26, C5-21 | `npm run check:sandbox` (scripts/webkit-sandbox-check.py; Linux, python3-gi WebKit2 4.1 + xvfb, after `npm run build`): dist served via `tauri://` with the production CSP header (incl. `'wasm-unsafe-eval'`); frame starts; probe all absent/blocked; 4 Mermaid (incl. long labels), 2 Graphviz, 2 Pikchr diagrams (one with HTML entities `&rarr;` `&nbsp;` `&copy;`) 2 nomnoml diagrams (classes, nesting; custom style, database, actor) and 4 WaveDrom diagrams (timing with data/gaps/head; group + edge + dark skin; logic `assign`; register `reg`) and 2 D2 diagrams (S-FUN-49, Blob Worker in the frame: container + person/hexagon/cylinder shapes; ELK + sketch + dark theme 200 with markdown, Go code and LaTeX) render, output clean (same rules as T-HARD-03); exact Pikchr output: `&Tab;`/`&NewLine;` decoded (C7-04), invalid numeric refs and a 40-character unknown name shown literally, `print` text absent (C7-01); nomnoml `#fill: url(…)` / `#background: url(…)` → `fill="none"`, no `fill="url(` (C8-01), huge `#spacing`/`#fontSize` → height capped at 20000 (C7-07), `#padding: 1e300` (viewBox `4e+300`) → width 20000 (C8-02); expected errors: comment-only source → "empty nomnoml diagram", U+0001 → "invalid character … line 2", `<constructor>` → "unknown classifier or style name" (C8-02..04); WaveDrom (S-FUN-47): rich-text `&nbsp;`/`&rarr;` → characters, `&#1;` literal, `fill="url(…)"` → `fill="none"`, dark skin `#1f1f1f`, `hscale: 100` × 70 bricks → width capped at 20000; expected WaveDrom errors: IIFE and `String(…)` → "JSON5: invalid character" (nothing runs), `period: 1e5` and reg `config.lanes: 1e6` → "too large", `signal: []` → empty, missing key, `\u0001` escape → "invalid character in diagram (U+0001)", `<style>` content `</style><script>` → "not valid SVG"; self-test of the output rules (attribute `url(` flagged, escaped label text not, C7-05; handlers/links found by attribute name, ` onload=` inside an escaped value not, S-FUN-46; unquoted `onload=x` / `href=https://…` flagged, unquoted `href=#id` not, C8-06); `--snapshot` for visual check; result read via `evaluate_javascript` (title only signals done) | auto (CI Linux + local) | passing (2026-12-12, after C8) |

## Dependency security

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-SEC-01 | S-SEC-01 | Lockfiles (package-lock, Cargo.lock) fully covered in DependencyReview check log | manual | planned |
| T-SEC-02 | S-SEC-03 | Every non-clean item has assessment + status in DependencyReview.md | manual | planned |
| T-SEC-03 | S-SEC-05 | Release blocked when any status `pending`/`rejected` | manual | planned |
| T-SEC-04 | S-SEC-06 | `cargo audit` and `cargo deny check` pass | auto | passing locally; CI job `rust-audit` |
| T-SEC-05a | S-FUN-25 | Crate licences within allowlist (`cargo deny check licenses`) | auto | passing locally; CI job `rust-audit` |
| T-SEC-05b | S-FUN-25 | npm licences within allowlist (`npm run licenses`); SPDX parser: OR/AND precedence, parentheses, `WITH`, malformed fails (C3-05) | auto | passing (scripts/spdx.test.mjs; licence run in CI job `frontend`) |

## Process

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-PROC-01 | S-PROC-07.6 | Crosscheck filename matches `Crosscheck-YYYY-MM-DD-nn.md`, nn sequential per day | manual | planned |
| T-PROC-02 | S-PROC-08 | Release tag preceded by crosscheck file same/earlier day | manual | planned |

## Hardening

| ID | Spec | Description | Type | Status |
|----|------|-------------|------|--------|
| T-HARD-01 | S-FUN-26, S-FUN-43 | Mermaid config `securityLevel: 'strict'`, `htmlLabels: false`, `layout: dagre`; frame `sandbox="allow-scripts"` only; frame CSP `default-src 'none'`, `connect-src 'none'`, `worker-src blob:` only (S-FUN-49), no `'self'`/`unsafe-*` in script-src, classic script; reply check (only `<svg`, ≤ 10 MiB) | auto | passing (src/sandbox/sandbox.test.ts) |
| T-HARD-02 | S-FUN-26 | Production CSP (base and Windows file) forbids inline script/style, `'unsafe-eval'` and remote origins (only `'wasm-unsafe-eval'`, S-FUN-44); only own app origin per platform in script-src (`tauri://localhost` / `http://tauri.localhost`), never `https://tauri.localhost` or the dev server; dev policy also checked (C6-17); `frame-src`/`frame-ancestors 'self'`; `worker-src blob:` (all three policies; D2 Worker in the frame, S-FUN-49); files differ only in script-src | auto | passing (src/lib/config.test.ts) |
| T-HARD-03 | S-FUN-26, S-FUN-44, S-FUN-45, S-FUN-46, S-FUN-47 | Hostile samples (42): Mermaid HTML `<img onerror>`, `<script>`, `javascript:` links, `click … call`, init directive asking for `loose`, themeCSS `@import`/external `url()`; Graphviz `URL`/`href` with `javascript:`, HTML-like labels, `image=` host path, `stylesheet=`; Pikchr labels with `<script>`, `<img onerror>`, `<a href=javascript:>`, `<svg onload>`, `<style>@import`, escaped quote + `onload=`, CDATA end `]]>`, unknown entity, `print "<script>…"` (C7-01); nomnoml (S-FUN-46) labels with `<script>`, `<img onerror>`, `<a href=javascript:>`, quote + `onload=`/`onclick=`, directives `#fill`/`#stroke`/`#background`/`#.style: fill=… stroke=…` with external `url(…)`, `#font` with quote + `onload=` and with `@import`, `#title: </title><script>`, `#import: /etc/hostname`. WaveDrom (S-FUN-47): plain-text signal/data/edge/reg/assign labels with `<script>`, `<img onerror>`, quote + `onload=`; rich-text labels (onml arrays, reach the SVG as elements): `tspan` with `onclick`/`xml:base`, `<script>`, `style=`/`fill=` with external `url(`, `<style>@import`, `<image>`/`<use>` with https href, `<a>` with https / `javascript:` / spaced mixed-case `JaVaScRiPt:` href, `<filter><feImage href=https>`, `foreignObject`/`FOREIGNOBJECT`/`iframe`, `<set>`/`<animate>` on href/onload, head/foot rich text with `url(`/`onmouseover`; `config.skin` `constructor`/`__proto__`. Every sample must render (else nothing tested) and its output has nothing active or loading: no `<script>`, `on…=`, link other than `#id`, `<image>`, `<foreignObject>`, link/handler animation, `xml-stylesheet`; in `<style>` contents and every attribute value (incl. `style=`, `fill=` … — C7-05): `@import`, external `url(` (escaped label text is not checked). nomnoml emits `url(` in attributes as given (`fill="url(https://…)"`), so that rule now has real samples (also in the self-test, T-PIC-09). The frame CSP blocks inline script anyway, so the output check is the real test. Negative controls (manual, 2026-12-11): sanitiser removed → FAIL (links, external url); Mermaid `loose` + HTML labels → FAIL. 2026-12-12: sanitiser removed → FAIL (Graphviz links, themeCSS `url(` in `<style>`, xml-stylesheet); Pikchr samples clean even unsanitised (Pikchr escapes labels). After C7 (2026-12-12): sanitiser removed → FAIL (same items). nomnoml step 5 (2026-12-12): sanitiser removed → FAIL incl. nomnoml `url(` (fill/stroke) and `#font` `@import`; first run flagged ` onload=` inside escaped `font-family`/`data-name` values → check now matches handler/link attributes by name. WaveDrom step 5 (2026-12-12): sanitiser removed → FAIL (26) incl. WaveDrom `url(` in style/fill, `<style>@import`, `<image>`, https `href`, `feImage` | auto (CI Linux + local: `npm run check:sandbox`) | passing (2026-12-12) |
| T-HARD-04 | S-FUN-28 | tauri.conf.json identifier == `io.github.maarten-boot.ostory` | auto | passing (src/lib/config.test.ts) |
