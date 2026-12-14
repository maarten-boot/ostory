# Ost-ory — Architecture outline

Status: 2026-12-13, branch `scaffold`, app version 0.1.0. Describes what is built; planned parts are marked *(planned)*.
Requirements live in [Spec.md](Spec.md) (IDs in brackets), open work in [Plan.md](Plan.md).

## 1. Overview

Ost-ory is a Tauri 2 desktop app. One window runs a Svelte 5 UI in the system webview (WebKitGTK on Linux,
WebView2 on Windows, WKWebView on macOS). A small Rust core does all file access. Diagram languages are rendered in a
sandboxed frame that can reach nothing but the UI that sent the text.

```mermaid
flowchart LR
  subgraph OS["Operating system"]
    FS[("Project folder<br/>ostory.toml, story/ text/ picture/ sheet/ code/")]
    CFG[("settings.json<br/>app config dir")]
    DLG["Native folder dialog"]
    BR["System browser /<br/>mail client"]
  end
  subgraph Rust["Rust core (src-tauri)"]
    CMD["Commands (lib.rs)"]
    PRJ["project.rs<br/>manifest, tree, items,<br/>path confinement, atomic writes"]
    SET["settings.rs<br/>read / write / quarantine"]
    LNK["link.rs<br/>link check, navigation guard"]
    ARC["archive.rs<br/>project export / import"]
    PDF["pdf.rs<br/>Typst World → PDF"]
  end
  subgraph WebView["Main webview (origin tauri://localhost)"]
    APP["App.svelte<br/>tabs, tree, project menu, theme"]
    ED["Editor.svelte<br/>CodeMirror, autosave, preview"]
    LIB["src/lib<br/>markdown, embeds, diagram host,<br/>Typst conversion, tabs, session, theme"]
    subgraph Frame["Sandboxed iframe (opaque origin)"]
      R["diagram-frame.ts<br/>Mermaid, Graphviz, Pikchr,<br/>nomnoml, WaveDrom, D2"]
    end
  end
  APP & ED & LIB -- "invoke (IPC)" --> CMD
  CMD --> PRJ --> FS
  CMD --> SET --> CFG
  CMD --> ARC --> FS
  CMD -- "pdf_export (raw body)" --> PDF --> FS
  CMD -- "open_link" --> LNK -- "open crate" --> BR
  APP -- "dialog plugin" --> DLG
  LIB -- "postMessage {id, kind, text}" --> R
  R -- "{id, svg} | {id, error}" --> LIB
```

## 2. Components

| Part | Files | Role |
|---|---|---|
| Shell | `src-tauri/tauri.conf.json`, `capabilities/default.json` | Window, CSP, bundle config; capabilities only `core:default` + `dialog:allow-open` + `dialog:allow-save` [S-FUN-26, S-FUN-34] |
| Commands | `src-tauri/src/lib.rs` | IPC surface: `load_settings`, `save_settings`, `settings_path`, `debug_build`, `project_create/open/close`, `project_tree`, `project_read_text`, `project_read_bytes`, `project_write_text`, `project_save_tabs`, `open_link` [S-FUN-54], `project_export`, `project_import` [S-FUN-55], `pdf_export` [S-FUN-14, raw binary body], `project_delete` [S-FUN-57]. Registers the `nav-guard` plugin (window stays on the app origin). Holds the open project root (one per window). File work runs off the main thread (`spawn_blocking`) |
| Project store | `src-tauri/src/project.rs` | Manifest parse/write (`toml_edit`, comments kept) [S-FUN-30]; per-tab tree with `_order` and `*.names.toml` [S-FUN-33], file `X.ext` + folder `X` paired into one item [S-FUN-56]; text items ≤ 5 MiB with content rev, bytes ≤ 20 MiB [S-FUN-38, S-FUN-42]; `safe_join` path confinement [S-FUN-31]; atomic writes, UTF-8/LF [S-FUN-32] |
| Links | `src-tauri/src/link.rs`; crate `open` 5.4.5 | `check`: only http/https (with host) and mailto (allowed fields only), RFC 3986 characters, ≤ 2048, valid `%` escapes without control characters; scheme lowercased; then `open::that_detached` → system default app. `app_navigation_allowed` for the navigation guard [S-FUN-54] |
| Trash | `src-tauri/src/trash.rs` | Move to the OS trash with the platform API: GIO (Linux), `SHFileOperationW` (Windows), `NSFileManager` (macOS); crates already in Tauri's tree [S-FUN-57] |
| PDF conversion | `src/lib/typst.ts` | Book from the tree node (tree order), items and embeds read as for the preview (diagrams drawn in the sandbox), markdown-it tokens → Typst with all user text as string literals, pictures numbered `<n>.<ext>`, binary request for `pdf_export` [S-FUN-14] |
| PDF | `src-tauri/src/pdf.rs`; crates typst, typst-pdf, typst-layout, typst-assets (fonts) 0.15.1 | Parses the binary request, compiles Typst markup through an own `World` (fixed preamble `main.typ` + frontend `body.typ` + pictures `<n>.<ext>`; no file system, no packages, embedded fonts) on a big-stack thread, `typst-pdf`, temp file + rename; target checks shared with archives [S-FUN-14] |
| Archives | `src-tauri/src/archive.rs`; crates zip 9.9.0 (deflate only), tar 0.4.46, flate2 1.1.11 | Export: walk (no `.git`, no links/special files) → `.zip`/`.tar.gz` via temp file + rename. Import: own unpacking with portable-name checks, files/folders only, create-new, case collisions, limits on written bytes (100 000 entries, 512 MiB/file, 4 GiB) into a temp folder, then rename [S-FUN-55] |
| Settings store | `src-tauri/src/settings.rs` | Raw JSON object in the app config dir; broken file quarantined [S-UI-10]. Validation in the frontend |
| Bootstrap | `src/main.ts` | Loads settings, applies the theme before first paint [S-UI-14], installs the context-menu guard [S-UI-15], mounts the app |
| App shell | `src/App.svelte`, `components/Tree.svelte`, `components/ImageView.svelte` | Tabs Story/Text/Picture/Sheet/Code (order, hidden) [S-FUN-02, S-UI-06..09]; project open/new/recent [S-FUN-34]; per-tab tree (Zim-style items, New item / New sub-item [S-FUN-56], Delete, context menu `TreeMenu.svelte` [S-FUN-57]); Export PDF… (tree bar and context menu, Story/Text) [S-FUN-14]; contrast control [S-UI-03..13]; per-project state (active tab, open item per tab) [S-UI-16] |
| Editor | `src/components/Editor.svelte` | CodeMirror 6; autosave 1.5 s after the last edit with rev check (conflict → no overwrite) [S-FUN-38, S-FUN-39]; preview: Markdown, SVG, diagrams [S-FUN-40..49]; link click/middle click → `openLink`, note when refused; link drag blocked [S-FUN-54] |
| Frontend logic | `src/lib/*.ts` | `markdown.ts` (markdown-it, raw HTML off, `@embed` parsing/rendering, markers) [S-FUN-35, S-FUN-41, S-FUN-48]; `diagram.ts` (frame host: start, queue, timeouts, restart, cache) ; `project.ts` (incl. archive dialogs and `exportProject`/`importProject`, PDF save dialog `pickPdfTarget`/`pdfDefaultPath`), `settings.ts`, `link.ts` (IPC wrappers; `linkOf`/`openLink` [S-FUN-54]); `tabs.ts`, `session.ts`, `theme.ts`, `picture.ts`, `contextmenu.ts` (pure logic, unit-tested) |
| Diagram sandbox | `public/sandbox/diagram.html` + generated `diagram.js` from `src/sandbox/*.ts` (`vite.sandbox.config.ts`) | Renderers; output checked and cleaned (`cleanSvg`, `sizeSvg`, size limits per language); own CSP, no network, no IPC [S-FUN-26, S-FUN-43..49] |
| Build / release scripts | `scripts/*.mjs`, `Makefile`, `.github/workflows/ci.yml` | Licence checks, THIRD-PARTY-NOTICES, AppImage notices/AppStream/source package, CI [S-FUN-25, S-FUN-50..53, S-CI-*] |

## 3. Data at rest

| Where | What | Written by |
|---|---|---|
| `<project>/ostory.toml` | `format`, `name`, `[tabs]` (per-project tab order/hidden), `[run]`, `[vcs]` | user (by hand) and `project_save_tabs` (only `[tabs]`, rest kept) |
| `<project>/story|text|picture|sheet|code/…` | Items as plain files: Markdown, text, SVG, diagram sources, raster pictures | editor (text items); user / other tools |
| `<project>/<folder>/_order`, `*.names.toml` | Tree order, display names | user |
| `<project>/.ostory/cache` | Reserved for render/execution output *(planned)* [S-FUN-21] | — |
| `<app config dir>/settings.json` | Theme, default tab config, recent projects, `projectState` per project root | frontend via `save_settings` |

Everything in a project folder is **untrusted input** (it may come from someone else's git repository): paths, Markdown,
SVG, diagram sources, manifest values are validated where they are used.

## 4. Data flows

### 4.1 Start and open a project

```mermaid
sequenceDiagram
  participant M as main.ts / App
  participant C as Rust commands
  participant F as Files
  M->>C: load_settings
  C->>F: read settings.json (quarantine if broken)
  C-->>M: JSON object
  M->>M: normalise theme, apply before first paint, mount App
  M->>C: project_open(dir)   (typed path or native dialog)
  C->>F: read + parse ostory.toml (tolerant, warnings)
  C-->>M: root, manifest, warnings
  M->>C: project_tree(kind) for the active tab
  C->>F: walk the tab folder (depth/size limits, _order, names)
  C-->>M: nodes, warnings
  M->>M: restore projectState (active tab, open item per tab)
```

### 4.2 Edit and save a text item

1. `project_read_text(path)` → `{content, rev}` (rev = content fingerprint).
2. Each edit restarts a 1.5 s timer; saves run one at a time.
3. `project_write_text(path, content, rev)`: the backend re-reads the file; if its rev differs (changed outside the app)
   or the file was deleted, nothing is written and the error is shown; a new item (no rev) must not exist yet; else
   atomic write (temp file + rename), new rev returned.

### 4.3 Story preview with embeds

```mermaid
flowchart TB
  DOC["Markdown text in the editor"] --> T["embedTargets(): @embed lines"]
  T -->|"story/ text/ code/"| RT["project_read_text"] --> SRC["sources map"]
  T -->|"picture: diagram source"| RT2["project_read_text"] --> RD["renderDiagram (sandbox)"] --> URL1["data: URL of SVG"] --> SRC
  T -->|"picture: raster"| RB["project_read_bytes"] --> BLOB["blob: URL (cached per item)"] --> SRC
  T -->|"show=code or both"| RS["src: key → source text"] --> SRC
  DOC --> MD["renderMarkdown(doc, {sources})<br/>markdown-it, raw HTML off"]
  SRC --> MD --> HTML["preview HTML"]
```

Embed reads are debounced and cancelled when the document changes; values of the previous run stay until replaced
(no flicker). Pictures are always shown through `<img>` (data:/blob: URLs), so scripts inside SVG never run.

### 4.4 Link in the preview

1. Click (mouse or Enter) or middle click on an `<a>` in the preview (embedded stories included): the default action
   is prevented; the window never navigates.
2. `openLink(href)` → `open_link(url)` → `link::check` (rules in §2 Links) → `open::that_detached` on a blocking thread:
   Linux `xdg-open`/`gio`/…, macOS `/usr/bin/open`, Windows PowerShell (`Invoke-Item` for an existing path, else
   `Start-Process`; target passed in an environment variable).
3. Refused or failed → "Link not opened: <reason>" above the preview for 6 s.
4. Any other navigation of the main window (e.g. a dropped URL) is refused by the `nav-guard` plugin
   (`on_navigation`: only `tauri://localhost`, `http(s)://tauri.localhost`, dev `http://localhost:1420`, `about:blank`).

### 4.5 Export and import

- Export…: flush editor → save dialog (`<folder>.zip` next to the project) → `project_export(target)` → walk + write
  archive to a hidden temp file next to the target → rename → "Exported N files".
- Import…: open dialog (archive) → folder dialog (parent) → `project_import(archive, parent)` → unpack with checks into
  `.ostory-import-…` in the parent → find the project root (`ostory.toml` at the top or in the one top folder) →
  rename to `<parent>/<name>` (must not exist) → frontend `project_open(root)`.
- Export PDF… [S-FUN-14]: flush editor → save dialog (`<item>.pdf` next to the project) → `exportPdf`: `gatherBook`
  reads the item and its sub-items in tree order with their embeds (diagrams drawn in the sandbox) → `bookToTypst`
  (user text as string literals, pictures `<n>.<ext>`) → `pdf_export` raw body → `pdf.rs` compiles on a big-stack
  thread → temp file + rename → "Exported N items, P pages (size) to <path>"; Typst warnings/errors in the warning bar.

### 4.6 Diagram rendering (sandbox)

1. `renderDiagram(kind, text)`: cache hit (by kind + text, bounded by count and size) → done.
2. Else start the frame once (`sandbox="allow-scripts"`, never `allow-same-origin`; opaque origin; frame CSP
   `connect-src 'none'`), wait for `{ready}` (20 s).
3. `postMessage({id, kind, text})`; the frame renders one diagram at a time and answers `{id, started}`, then
   `{id, svg}` or `{id, error}`. Replies are accepted only from that frame's window and are shape- and size-checked
   (`checkReply`, 10 MiB).
4. Timeouts: 2 min queued, 10 s rendering; on timeout the frame is dropped and the next render starts a fresh one.
5. Inside the frame each renderer's output goes through XML checks, `cleanSvg` (no scripts, external links, foreign
   objects) and `sizeSvg`; per-language input limits stop runaway layouts before rendering.

## 5. Trust boundaries

| Boundary | Protection |
|---|---|
| Project files → Rust | Project-relative `/` paths only; plain segments; resolved path (symlinks followed) must stay in the root; reserved files blocked; size limits [S-FUN-31] |
| Rust → webview | Only data (JSON, bytes); no HTML built in Rust |
| Archive → project folder | Own unpacking: portable relative names only, no links written, no overwrite, case/duplicate/file-vs-folder clashes abort, limits on written bytes, temp folder removed on failure [S-FUN-55] |
| Story text → PDF | Frontend emits all user text as Typst string literals; Rust `World` exposes only the request's source and pictures (no files, packages, system fonts); limits 64 MiB source / 4096 pictures / 512 MiB / 1024 SVG `<image>` elements; Typst path-id budget (C14-01); one export at a time; no-replace publish (C14-02) [S-FUN-14] |
| Untrusted text → preview | markdown-it with raw HTML disabled; embed paths validated; pictures via `<img>` only [S-FUN-26] |
| Diagram source → renderer | Sandboxed frame without same-origin, IPC or network; output cleaned and size-limited; restart on hang [S-FUN-26, S-FUN-43..49] |
| Webview → OS | Minimal capabilities (no fs/shell/http/opener plugins in JS, only the folder dialog); links only via `open_link`, checked in Rust (http/https/mailto, allowed mailto fields, RFC 3986 characters, length) and the window kept on the app origin by the navigation guard [S-FUN-54]; the webview's own context menu (Reload, Inspect) blocked in release builds [S-FUN-26, S-UI-15] |
| Dependencies → app | Allow-listed licences, audits, Dependabot with S-SEC review, pinned CI actions [S-SEC-*, S-CI-*] |

## 6. Build and release

```mermaid
flowchart LR
  SRC["src/ (Svelte, TS)"] -->|"vite (vite.config.ts)"| DIST["dist/ main UI"]
  SB["src/sandbox/"] -->|"vite.sandbox.config.ts"| DJS["public/sandbox/diagram.js"]
  DJS --> DIST
  RS["src-tauri/ (Rust)"] -->|"cargo, tauri build"| BIN["ost-ory binary"]
  DIST --> BIN
  BIN --> PKG[".deb .rpm pacman AppImage (Linux)<br/>.msi/.exe (Windows), .app/.dmg (macOS)"]
  PKG -->|"make release (Linux)"| AI["AppImage + notices + AppStream<br/>+ sources.tar"]
```

- Both vite builds record the npm packages they bundle; `scripts/third-party-notices.mjs` turns those and the shipped
  crates into `THIRD-PARTY-NOTICES.txt` (committed, checked in CI) [S-FUN-50].
- `make release` (Linux build machine): removes old AppImages, notices copies, source tars and Tauri's AppImage staging
  dirs; `tauri build`; then `appimage-notices.mjs` (prune, system-library notices, AppStream, repack; writes
  `<AppImage>.THIRD-PARTY-NOTICES-APPIMAGE.txt` next to it) and `appimage-sources.mjs` (Debian source packages of the
  build machine's versions → `<AppImage>.sources.tar`, download cache `src-tauri/target/appimage-sources/`)
  [S-FUN-51..53]. Upload by hand to the same GitHub release: .deb, .rpm, AppImage, notices copy, sources tar
  (Plan "Release procedure").
- CI (`.github/workflows/ci.yml`): frontend job on ubuntu-26.04 (vitest, svelte-check, build, npm audit, npm licence check,
  WebKitGTK diagram sandbox check); Rust tests on ubuntu-26.04, windows-2025, macos-26 (fmt, clippy, test; notices
  check on Linux); cargo audit + deny [S-CI-06].

## 7. Planned parts (not built)

| Part | Where it will fit | Spec |
|---|---|---|
| Sheet viewer/editor and live sheet values in stories | new component + Rust item access; embeds via the same `sources` path | S-FUN-06, S-FUN-11 |
| Code execution (`show=output`) | separate process started by the Rust core, timeout, no network; output cached in `.ostory/cache` | S-FUN-07, S-FUN-19..21 |
| Tangle (Code tab → source tree) | Rust core, export like archives | S-FUN-15 |
| Typst as a document type (`.typ` items, SVG preview, taken as-is into the PDF) | own restricted `World`, separate process | Plan |
| Version control (auto-commit, rollback, git remotes) | Rust core | S-FUN-17, S-FUN-18, S-FUN-22, S-FUN-23 |
| File watcher (tree refresh) | Rust core → event to the UI | Plan |
| draw.io, more picture languages, PlantUML (Docker) | same sandbox frame; PlantUML via Rust + container | Plan |
| Timeframe tab, event log | new tab/folder | S-FUN-36, S-FUN-37 |
