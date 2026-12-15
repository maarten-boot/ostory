# Dependency review (S-SEC)

Source: https://secure.software (Spectra Assure Community); fallback `cargo audit` / `cargo deny` for uncovered ecosystems.

Status values: `clean`, `info` (non-blocking notes only), `pending`, `override-ok`, `rejected`.

## Direct dependencies — pre-check 2026-12-09 (latest versions)

| Package | Version | Verdict | License | Notes | Status |
|---|---|---|---|---|---|
| svelte | 5.60.2 | pass | MIT | 1 removal incident (3.0.0-beta.24, old); hunting TH16132, TH16102 (Unicode chars) | info |
| @tauri-apps/api | 2.13.0 | pass | **unknown** (header) | TH30106 low popularity | override-ok (F-03) |
| @tauri-apps/cli | 2.13.0 | pass | **unknown** (header) | TH30106 | override-ok (F-03) |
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
| F-01 | mermaid | 12.4.1 | CVE-2025-15599, CVE-2026-65901 (DOMPurify XSS, CVSS 5.1, medium, no fix yet) | Real issue. Shared projects (git) may contain hostile diagrams → XSS in Tauri webview, which can reach the IPC. Medium = non-blocking by S-SEC-02. | override-ok | 2026-12-11, user approved with mitigations (strict securityLevel, sandboxed iframe without IPC, strict CSP); recheck DOMPurify on each bump |
| F-02 | @hpcc-js/wasm | 2.38.1 | 4 URLs with basic-auth credentials | Probably placeholder/test strings, not verified. | Do not use; use @hpcc-js/wasm-graphviz (clean, 0 deps, only Graphviz needed) | rejected | 2026-12-09, user: replaced by @hpcc-js/wasm-graphviz |
| F-03 | @tauri-apps/api, @tauri-apps/cli | 2.13.0 | License shown "unknown" | Upstream is "Apache-2.0 OR MIT" (dual); likely metadata parse issue. Verify LICENSE files in package at scaffold. | Override-ok after verification | override-ok | 2026-12-09: verified via cargo metadata, tauri 2.13.0 = "Apache-2.0 OR MIT"; user approved conditional |
| F-04 | webdriverio | 10.2.0 | 3 removal incidents (unpublishes, old versions) | Common for big projects; not a risk for current version. Needed only for real-app e2e via tauri-driver (Linux/Windows; no macOS WebDriver). | Adopted for smoke e2e Linux/Windows only | info | 2026-12-09 |
| F-05 | 26 native build-tool binaries (rolldown, lightningcss, tauri-cli, napi-windows-process-start-time) | see table above | Hardening flags (no stack canary/FORTIFY, no SDL/CFG) | Upstream compiler-flag issue. Build-time only, run locally on dev/CI machines on trusted input; not in shipped app. Most are for non-target platforms. | Accept; recheck on bump | override-ok |  2026-12-09, user approved |
| F-06 | lightningcss-freebsd-x64 | 1.33.0 | Debug symbols with source paths | No risk; FreeBSD not a target, never installed. | Accept | override-ok |  2026-12-09, user approved |
| F-07 | @tauri-apps/cli-linux-* | 2.13.0 | Weak-copyleft static component + distribution-restricting license; license unknown | CLI is a dev tool, not redistributed with our app → no obligation on our MIT release. Component unidentified (site does not name it). Verify at scaffold via Tauri CLI third-party license list. | Accept for dev use; verify component | override-ok |  2026-12-09, user approved |
| F-08 | lightningcss* | 1.33.0 | MPL-2.0 | Build tool, not distributed; output CSS not covered by MPL. | Accept | override-ok |  2026-12-09, user approved |
| F-09 | cssparser 0.38.0, cssparser-macros 0.7.1, selectors 0.41.0, dtoa-short 0.3.5, option-ext 0.2.0 (crates, via tauri/wry) | | MPL-2.0 (file-level weak copyleft), compiled into shipped binary | Compatible with MIT app if MPL files unmodified; obligation: third-party notice + pointer to MPL source (crates.io). | Accept; add THIRD-PARTY-NOTICES at bundle time | override-ok |  2026-12-09, user approved; 2026-12-12 (S-FUN-50): only option-ext is compiled into the app; cssparser, cssparser-macros, selectors, dtoa-short are reached only through build-time code (tauri-utils via tauri-macros/codegen), so not shipped; THIRD-PARTY-NOTICES gives option-ext with source pointer |
| F-10 | chrono (crate) | 0.4.45 | RUSTSEC-2026-0543 unmaintained (no vulnerability) | In Cargo.lock only via optional serde_with feature; not in compiled graph (`cargo tree -i chrono` empty); cargo deny passes. | None; watch | info | 2026-12-09 |
| F-11 | @lezer/markdown | 1.8.3 | SQ34302 "web-service credential in URI", TH17115 non-standard port | Verified in tarball: matches are CommonMark test fixtures in `test/` (`MAILTO:FOO@BAR.BAZ`, `foo@bar.example.com`, `irc://foo.bar:2233/baz`); not in `dist/`, not shipped; no real credential. False positive. | Accept | override-ok | 2026-12-10, user approved |
| F-12 | argparse (via markdown-it) | 3.0.4 | License PSF-2.0, not on allowlist | PSF-2.0 is permissive (MIT-compatible, attribution notice). Used only by markdown-it's CLI (`bin/markdown-it.mjs`); the library does not import it → not in app bundle. | Accept: add as named exception in `scripts/check-licenses.mjs` OVERRIDES (not to the global allowlist) | override-ok | 2026-12-10, user approved |
| F-13 | @tauri-apps/plugin-dialog | 2.9.0 | secure.software verdict SAFE, but header "License: unknown"; behaviour "executes files during installation or upon launch" (informational) | Same metadata issue as F-03: package.json `"MIT OR Apache-2.0"`, `LICENSE.spdx` (tauri) in tarball. No install scripts (only `build`), and `.npmrc` has ignore-scripts. | Override-ok (like F-03) | override-ok | 2026-12-10: tarball inspected (`npm pack`, not executed); user approved |
| F-14 | elkjs (via mermaid) | 0.12.2 | secure.software **warning** SQ12405 "licenses restricting software distribution"; licence `EPL-2.0 OR GPL-3.0-or-later` (tarball package.json) | Not on allowlist. EPL-2.0 = weak copyleft (module-level): unmodified distribution OK with licence notice + source offer. Only used for Mermaid `layout: elk`; default layouts (dagre) do not need it. **Correction 2026-12-11:** in Mermaid 12 ELK is the *default* layout (flowchart, state); without elkjs Ost-ory sets `layout: dagre` (classic Mermaid look). | rejected (not shipped) | 2026-12-11, user: leave elkjs out for now (Vite alias → stub, `layout: elk` unsupported); revisit if elk layout needed. Re-confirmed 2026-12-11 after learning ELK is Mermaid 12's default: keep out, dagre used |
| F-15 | khroma (via mermaid) | 2.1.0 | Licence "unknown" (package.json has no `license` field) | Tarball `license` file = MIT (Fabio Spampinato, Andrew Maney). Metadata gap, like F-03. `npm run licenses` would reject it. | override-ok | 2026-12-11, user approved (named exception, MIT per license file) |
| F-16 | @hpcc-js/wasm-graphviz | 1.32.1 | Package licence Apache-2.0 (secure.software pass, 0 issues, 0 deps, still "in review"), but the bundled WebAssembly contains **Graphviz 16.1.2 under EPL-2.0** (tarball THIRD-PARTY-NOTICES.txt; also expat CC0-1.0 AND MIT, zlib, Emscripten runtime incl. LLVM Apache-2.0 WITH LLVM-exception). Missed in the 2026-12-09 pre-check (package metadata only). | Same licence type as F-14 (EPL-2.0, weak copyleft per module): unmodified distribution OK with notice + source pointer (gitlab.com/graphviz/graphviz); app stays MIT. Every real Graphviz build is EPL — no alternative with a different licence. Also needs CSP `'wasm-unsafe-eval'` (WebKit blocks WebAssembly otherwise, tested 2026-12-11). | Accept as named exception + THIRD-PARTY-NOTICES, or no Graphviz | override-ok | 2026-12-11, user: accept EPL-2.0 for Graphviz (unmodified; notice + source pointer in THIRD-PARTY-NOTICES) |
| F-17 | wavedrom | 3.11.1 | secure.software **warning** "Risk: Secrets": SQ34302 "plaintext credentials within network protocol strings" (2), TH17104 paste-and-share URLs; 3 removal incidents in earlier versions (latest 8 months ago, 2.0.0; none for 3.11.1) | Verified in tarball: no `scheme://user:pass@` string anywhere. The 2 hits = the minified package.json in `wavedrom.min.js` and `wavedrom.unpkg.min.js`: `homepage:"http://wavedrom.com",author:"alex.drom@gmail.com"` read as one URL with userinfo. TH17104 = jsbin.com/jsfiddle.net example links in README.md. None of these files is bundled (we import `lib/index.js`). False positive, like F-11. | Accept | override-ok | 2026-12-12, user approved |
| F-18 | sax (via onml ← wavedrom) | 1.6.1 | Licence BlueOak-1.0.0, not on allowlist (secure.software pass, 0 issues) | BlueOak-1.0.0 is permissive (MIT-like, notice). Only `onml/parse.js` requires it; WaveDrom render path does not → not in app bundle. Same as F-12. | Named exception in `scripts/check-licenses.mjs` OVERRIDES (not the global allowlist) | override-ok | 2026-12-12, user: override like argparse |
| F-19 | @d2lang/d2 (checked as @terrastruct/d2, same files) | 0.3.0 | Package licence MPL-2.0 (secure.software pass, 0 issues), but the bundled WebAssembly contains **elk-go**, a Go port of Eclipse Layout Kernel 0.12.0 / ELK.js, under **EPL-2.0 OR GPL-3.0-or-later** (tarball THIRD_PARTY_NOTICES.txt); also MIT (Dagro, rough-go, RaTeX port), BSD-3-Clause (Go runtime, go-text), Apache-2.0 (MathJax/KaTeX parts, Noto Sans), OFL-1.1 (Amiri, Noto Color Emoji). Not visible to `check-licenses.mjs` or secure.software (metadata only). | Same licence type as F-16 (Graphviz, accepted): EPL-2.0 weak copyleft per module, unmodified distribution OK with notice + source pointer (github.com/d2lang/elk-go, d2lang/d2); app stays MIT. D2 MPL-2.0 itself like F-09 (file-level, unmodified). Unlike F-14 (elkjs, left out of Mermaid), the ELK code cannot be removed: it is compiled into the one WASM; D2's default layout is dagre, ELK only with `layout-engine: elk`. | Accept as named exception + THIRD-PARTY-NOTICES (package's THIRD_PARTY_NOTICES.txt + MPL/EPL source pointers), or no D2 | override-ok | 2026-12-12, user: accept EPL for D2 (unmodified; notice + source pointer in THIRD-PARTY-NOTICES) |
| F-20 | Linux AppImage: bundled system libraries of the build machine (linuxdeploy + gtk/gstreamer plugins): WebKitGTK 4.1, GTK 3, GLib, GStreamer, GnuTLS, libsoup, ICU, … (~190 files, ~120 Debian packages) | build machine's distribution versions | Mostly LGPL-2/2.1/3 (some MIT/BSD/Apache, ICU Unicode); distributing them as object code brings LGPL notice, relinking and source obligations. Not npm/crates, so not in S-FUN-25 checks or THIRD-PARTY-NOTICES. .deb/.rpm only depend on them (not shipped); Windows WebView2 not shipped. | Unmodified, dynamically linked shared objects (replaceable after `--appimage-extract`): LGPL use allowed with notices + source access. Generated AppImage notices (S-FUN-51) list packages, versions, licences, source packages and how to replace a library; Debian copyright files kept inside the AppImage. Residual: the source pointer is the distribution archive (third party), no written offer by us — LGPL-2.1 §6 / GPL-style obligations are best met by also publishing the matching source packages with each release, or a written offer. | Accept with S-FUN-51 notices + S-FUN-53 source package (`<AppImage>.sources.tar` on the same release: 'equivalent access from the same place'); unrelated schemas/typelibs pruned (C11-07) | override-ok | 2026-12-13, user: add LGPL section for AppImage; 2026-12-13, user: source package if LGPL requires it (it does, C11-16) |
| F-21 | quick-xml (via citationberg ← hayagriva ← typst-library) | 0.38.4 | RUSTSEC-2026-0194 (quadratic time on duplicate attribute check), RUSTSEC-2026-0195 (unbounded namespace declarations in `NsReader`, memory DoS); fixed in ≥ 0.41.0, but citationberg 0.x pins 0.38 (no fixed version in this chain; 0.42.0 is also in the tree via plist, unaffected) | Reached only when Typst parses CSL citation styles/locales (`#bibliography`, `#cite`, `style: "file.csl"`). The PDF source is generated by Ost-ory with all user text as string literals (S-FUN-14), never `#bibliography`; built-in styles are fixed data. Not reachable from project content. Becomes relevant with Typst as a document type (user-written Typst) → recheck then. | `deny.toml` ignore for both IDs with reason; recheck on each typst bump | override-ok | 2026-12-13, user: accept the quick-xml finding |
| F-22 | typst-assets (fonts) | 0.15.1 | Fonts compiled into the binary: NewCM10-Regular under GPL-3.0-or-later + Font Exception + Distribution Exception; other New CM under GUST Font License; Libertinus OFL-1.1; DejaVu (Bitstream Vera); Foxit BSD-3-Clause; cargo deny sees only the crate licence (Apache-2.0) | DE: distributing the unmodified fonts in a program under a GPL-3-compatible licence (MIT is) does not make the program GPL; FE: PDFs that embed the fonts are not GPL. OFL/GUST/Bitstream: bundling allowed with licence text, no selling the fonts alone, unmodified. All met if fonts unmodified and notices shipped. | Accept; THIRD-PARTY-NOTICES gets typst-assets `NOTICE` (all font/data licences) like the embedded-code entries (F-16/F-19) | override-ok | 2026-12-13, user: accept F-22 (fonts unmodified; NOTICE and font source pointers in THIRD-PARTY-NOTICES) |
| F-23 | bincode 1.3.3, paste 1.0.15, rustybuzz 0.20.1, ttf-parser 0.25.1, unsafe-libyaml 0.2.11, yaml-rust 0.4.5 (via typst) | | RUSTSEC unmaintained (no vulnerability) | Required by typst 0.15.1 (no feature to drop them); rustybuzz/ttf-parser are Typst's font shaping (successors harfrust/skrifa partly already in the tree), YAML only for `yaml()` data loading (not used by generated source). | None; watch on typst bumps; deny allows unmaintained warnings | info | 2026-12-13 |
| F-24 | libgit2-sys (C code, via git2) | 0.18.8+1.9.7 (libgit2 1.9.7) | Compiled-in libgit2 under **GPL-2.0 with linking exception** (crate metadata: MIT OR Apache-2.0); bundled parts BSD/MIT/zlib (COPYING) | The exception explicitly allows linking libgit2 into a program under any licence and distributing the result, as long as libgit2 itself (incl. changes) stays GPL-2.0; we ship it unchanged. Compatible with the MIT app (S-FUN-25 "no GPL" meant copyleft on the app). Same model as F-22 (font exception). | Accept; add libgit2 COPYING to THIRD-PARTY-NOTICES (keyed by version); point to the source (crate tarball / libgit2 v1.9.7) | override-ok | 2026-12-15, user approved |

## Text editor dependencies — check 2026-12-10

Direct: @codemirror/state 6.7.6, @codemirror/view 6.44.2, @codemirror/commands 6.11.2, @codemirror/language 6.13.1, @codemirror/lang-markdown 6.5.3, markdown-it 15.0.3. New packages in lockfile: 29, all runtime (shipped in app bundle, except argparse — see F-12). Already checked 2026-12-09 at same version: state, view, lang-markdown, markdown-it. Looked up now (secure.software, 25): 24 pass, 1 warning (F-11). 0 vulnerabilities, no malware, no tampering.

| Package | Version | Verdict | License | Notes |
|---|---|---|---|---|
| @codemirror/autocomplete | 6.20.4 | pass | MIT | — |
| @codemirror/commands | 6.11.2 | pass | MIT | — |
| @codemirror/lang-css | 6.3.1 | pass | MIT | TH30106 |
| @codemirror/lang-html | 6.4.12 | pass | MIT | TH30106 |
| @codemirror/lang-javascript | 6.2.5 | pass | MIT | — |
| @codemirror/language | 6.13.1 | pass | MIT | — |
| @codemirror/lint | 6.9.8 | pass | MIT | — |
| @codemirror/streamparser | 6.0.0 | pass | MIT | TH30105 |
| @lezer/common | 1.5.7 | pass | MIT | — |
| @lezer/css | 1.3.9 | pass | MIT | TH30106 |
| @lezer/highlight | 1.2.5 | pass | MIT | — |
| @lezer/html | 1.3.13 | pass | MIT | TH30106 |
| @lezer/javascript | 1.5.7 | pass | MIT | TH30106; "possibly obfuscated" (parser tables) |
| @lezer/lr | 1.4.13 | pass | MIT | — |
| @lezer/markdown | 1.8.3 | **warning** | MIT | SQ34302 credentials in URL; TH30106, TH17115 → F-11 |
| @marijn/find-cluster-break | 1.0.4 | pass | MIT | — |
| argparse | 3.0.4 | pass | **PSF-2.0** | not on allowlist → F-12 |
| crelt | 1.0.7 | pass | MIT | — |
| entities | 8.1.0 | pass | BSD-2-Clause | — |
| linkify-it | 6.1.0 | pass | MIT | — |
| mdurl | 2.1.0 | pass | MIT | — |
| punycode.js | 2.3.1 | pass | MIT | — |
| style-mod | 4.1.5 | pass | MIT | — |
| uc.micro | 3.0.0 | pass | MIT | "possibly obfuscated" = Unicode tables |
| w3c-keyname | 2.2.8 | pass | MIT | — |

## Mermaid dependencies — check 2026-12-11

Installed in cce7996 (lockfile = exactly the checked set, see check log). Resolved in scratch: `mermaid@12.4.1` → 116 packages, 115 new vs project lockfile (tinyexec 1.5.1 already present). All 115 looked up on secure.software (3 subagents): **113 pass, 2 warning**, 0 fail, 0 malware, 0 tampering.

- Warnings: mermaid 12.4.1 (2 medium CVEs in DOMPurify path, = F-01, still no fix; dompurify 3.5.1 = latest), elkjs 0.12.2 (licence, F-14).
- Licence metadata: dompurify 3.5.1 shown "unknown" but npm licence `(MPL-2.0 OR Apache-2.0)` → Apache-2.0 allowed, no finding; khroma 2.1.0 → F-15.
- Informational threat-hunting hits only (verdict pass): TH30106 low popularity (@antfu/install-pkg, @chevrotain/cst-dts-gen, @chevrotain/gast, @iconify/types, @iconify/utils, cose-base ×2, cytoscape-cose-bilkent, cytoscape-fcose, cytoscape, dagre-d3-es, elkjs); TH17127 raw-GitHub URLs (@mermaid-js/parser, cytoscape, d3-array 2.12.1, d3-sankey, d3-shape 1.3.7, mermaid, elkjs); TH17115 non-standard port URLs (cytoscape, katex); TH16102 bidi Unicode controls (cytoscape, dayjs, iconv-lite); TH17104 paste-site URL (dagre-d3-es); TH30109 deps hosted outside repo (@upsetjs/venn.js).
- "New, still in review" notes: cytoscape 3.35.1 (2 days old), es-toolkit 1.54.0 (8 h old) → recheck at install time.
- Removal-incident banners concern old versions only (chevrotain, commander, cytoscape, d3-*, dompurify, elkjs, safer-buffer).
- Licences otherwise: MIT, ISC, BSD-3-Clause, Apache-2.0, Unlicense (robust-predicates) — all on allowlist.

## Pikchr candidates — inspection + secure.software 2026-12-11

`npm pack` of both candidates into scratch, inspected only (no install scripts, code not run).

| Package | Version | Package licence | Build | Bundled Pikchr | Runtime surface | Verdict |
|---|---|---|---|---|---|---|
| pikchr-js | 0.1.4 (2026-06-04) | 0BSD | Emscripten 5.0.7, WebAssembly (94 KB) embedded inline in `pikchr.js` (`binaryDecode`), 0 deps | check-in 20260403102956 (a7f1c35bc0) = current pikchr.org trunk leaf (looked up 2026-12-11, nothing newer); Pikchr itself 0BSD (D. R. Hipp) | `WebAssembly.instantiate` on inline bytes (needs `'wasm-unsafe-eval'`, already in frame CSP); wasm imports only `assert_fail`, `emscripten_resize_heap`, `exit`; `fetch`/XHR code paths only for external .wasm file (unused, binary inline); `require("node:fs")` only in Node branch; `bin/pikchr.js` CLI (not bundled) | preferred |
| pikchr-wasm | 2.0.1 (2023) | MIT (wrapper; `license` file, no npm licence field) | Emscripten (older), SINGLE_FILE, ES module, 1 dep (function-once) | `html-defense` branch of drhsqlite/pikchr from 2023, no `pikchr_date` → older than trunk | `instantiateStreaming`/`fetch` paths, same pattern | not chosen (older Pikchr, extra dep, missing licence metadata) |

- No eval/`new Function`/Worker/dynamic import in either.
- Output: Pikchr emits plain SVG (`<svg class=… viewBox=… data-pikchr-date=…>`, text with HTML-escaped labels); still goes through `cleanSvg`.
- secure.software pikchr-js 0.1.4 (scanned 5 days before lookup, latest version): **pass**, no "in review" note, no removal banner. Licence 0BSD, 0 vulnerabilities, 0 malware, no tampering, no secrets, no hardening issues, 0 dependencies. One informational issue: TH30106 low popularity (2.47k downloads). Behaviours (9, all "Common"): executes files on install/launch, contains URLs, creates shortcuts, binary-to-string conversion, writes files — explained by the Node CLI `bin/pikchr.js` (bin links, writes OUTFILE) and the inline WASM (`binaryDecode`); package.json has no install/postinstall script, and the CLI is not bundled into the frame.
- No new finding (TH30106 only informational, as for earlier packages).
- Installed 2026-12-11 with user OK (`--ignore-scripts`, exact): lockfile +1 package (pikchr-js 0.1.4, sha512 integrity, bin links only), installed files identical to the inspected tarball.

## nomnoml candidates — inspection 2026-12-12

`npm pack` into scratch, inspected only (no install scripts, code not run). Only one npm package renders nomnoml.

| Package | Version | Package licence | Build | Runtime surface | Verdict |
|---|---|---|---|---|---|
| nomnoml | 1.7.0 (2024-12-14) | MIT (Daniel Kallin) | pure JS, UMD `dist/nomnoml.js` (72 KB), 1 dep (graphre); repo active (last commit 2026-05, not archived) | `renderSvg(code, document)` builds SVG strings; text and attribute values XML-escaped (`xmlEncode`: & < > " '); `document` only used for a measuring `<canvas>`; `require('fs'/'path')` only in `compileFile` (Node; not used); `#import` resolved only by `processImports`/`processAsyncImports` (not called by `renderSvg`); full source copied into `<desc>` (escaped); errors `ParseError` with line/column text. Package also ships webapp (`dist/webapp.js`, `index.html`, CodeMirror copy) and CLI `dist/nomnoml-cli.js` — none bundled (only `main`) | chosen |
| graphre | 0.1.3 (2022-05) | MIT (dagre fork; header Chris Pettitt MIT) | pure JS `dist/graphre.js` (39 KB), 0 deps; repo last push 2020 | layout only, no DOM/network/eval | dependency of nomnoml |

- No eval/`new Function`/Worker/dynamic import/fetch/XHR/`innerHTML`/storage in either.
- User-controlled style values reach SVG attributes unchanged except escaping: `#fill`, `#stroke`, `#font`, `#background`, custom styles `#.name: fill=… stroke=…` → `fill="url(https://…)"` possible; `cleanSvg` already removes attributes with external `url(` (C7-05). Covered by hostile samples in step 5.
- Root `<svg>` has `xmlns:xlink`/`xmlns:ev` namespaces but no links or event attributes are emitted.
- secure.software (web lookup 2026-12-12): nomnoml 1.7.0 **pass** (SAFE, latest, scanned 9 days before), MIT, 0 vulnerabilities, 0 malware, no tampering, no secrets, no hardening issues, 1 dependency. One issue: TH16102 (hunting) "files containing bidirectional Unicode control characters". Checked locally: no literal bidi control character in any file of either tarball; the only match is the escape `\u061c\u200e\u200f` inside CodeMirror 5's `specialChars` regex in `codemirror/codemirror-compressed.js` (bundled editor of the nomnoml webapp, not imported by `dist/nomnoml.js`, not bundled by us) → explained, no finding. Behaviours (40, top ones all "Common": obfuscated-looking code, Base16, executes files on launch, long strings, keystroke monitoring) = webapp/CodeMirror files and CLI bin.
- secure.software graphre 0.1.3 **pass** (SAFE, latest, scanned 11 days before), MIT, 0 issues, 0 dependencies; behaviours (7, all "Common") generic.
- No new finding.
- Installed 2026-12-12 with user OK (`--ignore-scripts`, exact): lockfile +2 packages (nomnoml 1.7.0, graphre 0.1.3, sha512 integrity), installed files identical to the inspected tarballs.

## WaveDrom candidates — inspection 2026-12-12

`npm pack` into scratch, inspected only (no install scripts, code not run). Static `require` graph traced from `lib/render-any.js`.

| Package | Version (published) | Licence | Runtime surface | In render path |
|---|---|---|---|---|
| wavedrom | 3.11.1 (2026-12-04) | MIT | `renderAny(index, source, skin)` → onml tree (JSON arrays); `onml.stringify` → SVG text. Package `exports` allows only `.` (index), `./package.json`, `./skins/*`, so import goes through `lib/index.js` | yes |
| onml | 2.5.0 (2026-12-03) | MIT | `stringify.js`, `tt.js`: element/attribute names checked against XML Name subset, text + attribute values escaped (`< > "`; `&` kept when it starts an entity/char ref); `<style>`/`<script>` content verbatim (only `</` escaped). `parse.js` (needs sax) and `renderer.js` (`innerHTML`) not in render path | yes (stringify, tt) |
| tspan | 0.4.0 (2020-04) | MIT | label markup `<b> <i> <sub> <sup> <o> <ins> <s> <tt>` → `<tspan>`; other text escaped | yes |
| logidrom | 1.3.0 (2026-11-29) | MIT | `render-assign.js` (logic circuits, `assign:`); `r.js` (estraverse) not in render path | yes |
| bit-field | 1.12.0 (2026-11-29) | MIT | `lib/render.js` (register diagrams, `reg:`) | yes |
| json5 | 2.2.3 (2022-12) | MIT | used by wavedrom only in `bin/cli.js`; we would call `JSON5.parse` ourselves (2.2.2+ has the `__proto__` fix, CVE-2022-46175) | ours |
| sax | 1.6.1 (2026-07) | **BlueOak-1.0.0** | dep of onml, only `parse.js` → not bundled | no |
| estraverse | 5.3.0 (2021-10) | BSD-2-Clause | dep of logidrom, only `r.js` → not bundled | no |

- Install scripts: none run at install (bit-field `prepare` and sax `postversion`/`postpublish` run only for git checkouts / publishing).
- **Code execution**: `lib/eva-source.js` evaluates WaveJSON as JavaScript with `new Function(...)` (WaveJSON may be "a program such as an IIFE"); `eva()`, `processAll()`, `editorRefresh()` use it and touch the page DOM (`getElementById`, `insertAdjacentHTML`). → **We must not call these.** Parse with `JSON5.parse` (data only, no functions) and call `renderAny` + `onml.stringify`. The frame CSP has no `'unsafe-eval'`, so `new Function` would throw even if reached (second line of defence); the code is still bundled because the index imports it.
- Render path (41 files): no DOM, no `window`/`document`, no network, no eval, no timers; only a `console.error` guard in logidrom `draw_boxes.js`.
- **Rich text passes through**: WaveJSON labels may be onml arrays (`["tspan", {…}, …]`, any element). wavedrom's own `sanitize.js` (blocklist: `script`, `foreignObject`, `iframe`, `object`, `embed`, `handler`, `listener`, `set`, `animate*`, `discard`; `on*` attributes; `javascript:`/`vbscript:`/`data:` in `href`/`src`/…) runs on the tree. Not covered by it: `<style>` with `@import`/`url(`, `style=`/`fill=` with external `url(`, `<image>`/`<use>`/`<a>` with `https:` href, `<feImage>`. Our `cleanSvg` must handle these → hostile samples in step 5.
- Named HTML entities pass through `onml.stringify` (e.g. `&nbsp;`) → same as Pikchr, need `htmlEntitiesToXml` before the XML view.
- Default skin `skins/default.js`: `<style>` with fonts/colours, no `url(`/`@import`/links.
- No literal bidi control characters in any tarball.
- **Fresh releases**: wavedrom, onml, logidrom, bit-field published 2026-11-29..12-04 (8–13 days ago). Checked in step 2 (secure.software) with that in mind; option: pin the previous release if anything looks off.
- **Licence**: sax is BlueOak-1.0.0, not in the allow list (`scripts/check-licenses.mjs`, `deny.toml`). Installed but not bundled (same as F-12 argparse) → F-18, user 2026-12-12: named override like argparse.
- secure.software (web lookup 2026-12-12, all 8 "latest", no "in review"):
  - wavedrom 3.11.1: **warning** "Risk: Secrets" → F-17 (false positive, verified locally, see Findings). MIT; 0 vulns/malware/tampering/hardening; 30 behaviours (Base64, payment URLs = PayPal donate badge in README, executes files = `bin/cli.js`, basic-auth URLs = SQ34302 hits); 5 deps. Page banner: 3 removal incidents in versions of the last 2 years (latest 8 months ago, 2.0.0); none for 3.11.1.
  - onml 2.5.0, tspan 0.4.0, logidrom 1.3.0, bit-field 1.12.0: **pass**, 0 issues, MIT; behaviours "Common" (exec on launch = bins/esbuild wrappers, Base16, JSON).
  - json5 2.2.3: **pass**, MIT, Top 100; one hunting issue TH16102 (bidi control characters). Checked locally: no bidi override/isolate characters (U+202A–202E, U+2066–2069, U+200E/F, U+061C) in any file; the minified `dist/index.min.js`/`index.min.mjs` contain literal U+200C/U+200D (ZWNJ/ZWJ, allowed in JSON5 identifiers per ECMAScript) — not bidi controls → no finding.
  - sax 1.6.1: **pass**, 0 issues, BlueOak-1.0.0 (→ F-18).
  - estraverse 5.3.0: **pass**, 0 issues, BSD-2-Clause, Top 100; banner: 1 removal incident (7 months ago, 1.1.2), none for 5.3.0.
- Installed 2026-12-12 with user OK (`--ignore-scripts`, exact): wavedrom 3.11.1 and json5 2.2.3 as direct deps (json5 is imported by us). Lockfile +8 packages = exactly the checked set (sha512 integrity = inspected tarballs), installed files identical to the inspected tarballs (`diff -r`), npm audit 0, licences ok (223, sax via F-18).

## D2 candidates — inspection 2026-12-12 (@terrastruct/d2 → @d2lang/d2)

`npm pack @terrastruct/d2@0.3.0` into scratch, inspected only (no install scripts, code not run, WASM not executed; static reading of the JS + `strings` on the WASM).

| Package | Version (published) | Licence | Runtime surface | In render path |
|---|---|---|---|---|
| @terrastruct/d2 | 0.3.0 (2026-11-30; 0.2.0 on 2026-11-27) | MPL-2.0 (package); bundled parts MIT, Apache-2.0, BSD-3-Clause, OFL-1.1, **EPL-2.0 OR GPL-3.0-or-later** (see below) | `new D2({workerURL?})` → `compile`/`render`/`renderSVG(source, options)` (Promise); D2 core 0.10.1 compiled from Go to WASM | yes |

- No dependencies, no install scripts (`scripts` only build/test with bun; `allowScripts` refers to the dev dep bun). npm provenance attestation (SLSA v1) present → `npm audit signatures` after install.
- Files: `dist/browser/index.js` (5.4 MB: brotli-compressed WASM as base64 + JS brotli decoder + Go `wasm_exec` + worker source as a string), `dist/browser/worker.js` (171 kB, same worker code as a file), `dist/wasm/d2.wasm` (11.6 MB, Node builds only), `dist/node-*` (Node, `fs`), `cli/d2-svg.js` (Node bin, `fs`). Only `dist/browser/index.js` would be bundled (package `exports` → `browser`).
- **Always runs in a Worker**: `D2` creates a module Worker, either from `workerURL` or from a **Blob URL** (`new Blob([workerSource])` → `URL.createObjectURL` → `new Worker(url, {type:"module"})`). The main thread posts the WASM bytes; the worker decompresses (brotli, JS) and runs `WebAssembly.instantiate` + Go runtime. Messages: `init`, `compile`, `render`, `renderSVG`, `validate`, `format`, `encode`, `decode`, `version`.
  - Frame CSP today: `default-src 'none'; script-src <app origins> 'wasm-unsafe-eval'` → no `worker-src`, falls back to `script-src` → **Blob worker is blocked**. Options for step 4: (a) add `worker-src blob:` to the frame CSP — a Blob worker inherits the frame's CSP (`connect-src 'none'`, no `unsafe-eval`); (b) pass `workerURL` to a served copy of `worker.js` — allowed by `script-src`, but a URL worker gets the CSP of its own response (Tauri sets CSP on HTML only?) → would need checking; (a) preferred. Same change the Worker spike (C6-09, C8-05) needs.
  - Plus: layout runs off the frame's main thread → a huge D2 graph cannot block the window (but needs a timeout + `dispose()`/`terminate()` for runaway layouts).
- **No code execution of input**: worker JS has no `eval`/`new Function`/`importScripts`/`fetch`/`XMLHttpRequest`/`WebSocket`; `JSON.parse` only. WASM strings: no `net/http`, no fetch/XHR shims, no `os.Open`; `os/exec` hits are GODEBUG setting names; `fetch`/`@import` hits are syntax-highlighter (chroma) rule tables. Network still blocked by the frame CSP (`connect-src 'none'`) → confirm in step 5.
- **Imports**: D2 `...@file` imports resolve only against the `fs` map the caller passes (`{fs:{index: source}}`); we pass one file → import of another file = error ("failed to import"). Multi-file imports could later be fed from the project's `picture/` folder (option, not now).
- **Output content to sanitise** (step 5 hostile samples):
  - `icon:` / `shape: image` with URLs (default icon host `https://icons.d2lang.com`) → `<image href="https://…">`; `cleanSvg` removes `image` → icons disappear (offline app: expected, document).
  - Image fit uses `<foreignObject>` with an XHTML `<img>`; markdown labels (`|md …|`) are HTML inside `<foreignObject>` → `cleanSvg` removes `foreignObject` → **markdown text labels would vanish**. Step 4: check what D2 emits for `|md|` and decide (error/hint vs. keep plain text).
  - `<style>` with embedded fonts as `data:` `@font-face` (font-src data: allowed); `class`/`style` from user `style.*` keywords; `link:`/`tooltip:` → `<a href>` / `<title>`; LaTeX (`|latex|`) → SVG via mathjax-go.
- **Bundled third-party code** (THIRD_PARTY_NOTICES.txt, 56 kB): Dagro (Go port of Dagre/Graphlib, MIT), rough-go (MIT), Go runtime (BSD-3), MathJax/KaTeX parts (Apache-2.0), RaTeX port (MIT), go-text/typesetting (BSD-3), Noto Sans/Amiri/Noto Color Emoji fonts (Apache-2.0 / OFL-1.1), **elk-go (port of Eclipse Layout Kernel 0.12.0 / ELK.js, EPL-2.0 OR GPL-3.0-or-later)**. EPL code would ship inside the WASM (Mermaid's elkjs is aliased out, F-14; Graphviz EPL-2.0 ships, F-16) → licence decision in step 2 (new finding), and the package's THIRD_PARTY_NOTICES.txt goes into our THIRD-PARTY-NOTICES.
- `npm` licence field is MPL-2.0 (allow list) → `check-licenses.mjs` passes without override; the EPL part is only visible in the notices file.
- **Fresh releases**: 0.3.0 is 12 days old, 0.2.0 three days before it; previous 0.1.33. Keep in mind for step 2.
- **Size**: +5.4 MB lazy chunk (largest so far; Graphviz WASM is smaller). Desktop app, lazy loaded → acceptable, note in Spec.
- No bidi control characters in the JS/text files.
- secure.software (web lookup 2026-12-12, "latest", scanned 9 days ago, not "in review"):
  - @terrastruct/d2 0.3.0: **pass** ("SAFE"), 0 issues (no SQ/TH codes), 0 vulns/malware/tampering/secrets/hardening, "No license compliance issues", licence shown "Weak Copyleft (MPL-2.0)"; 0 deps; 642k downloads since 2021 ("not widely used"). 36 behaviours, top 5 all "Common": obfuscated code/data, Base64 encode/decode, hex/base64 streams (= base64 brotli WASM in `dist/browser/index.js`), executes files on launch (= `bin` `d2-svg`). Banner: 18 removal incidents in versions of the last 2 years, latest almost 2 years ago (0.1.18); none for 0.3.0.
  - Gap (as F-16): the scan judges the npm licence field only; the EPL-2.0 elk-go code inside the WASM is not reported → F-19.
- **Package moved** (found at install, 2026-12-12): npm marks `@terrastruct/d2` deprecated ("has moved to @d2lang/d2"). `@d2lang/d2@0.3.0` (published the same minute) = the inspected tarball except `"name"` in package.json (`diff -r`); its latest is 0.4.0 (2026-12-09, not checked). User: use **@d2lang/d2 0.3.0**. secure.software @d2lang/d2 0.3.0 (scanned 6 days ago): **pass** ("SAFE"), only TH30106 (low popularity, info; 2.26k downloads), 0 vulns/malware/tampering/secrets/hardening, no licence compliance issue, MPL-2.0, 0 deps, same 36 behaviours (top 5 as above), no removal-incident banner → no finding.
- Installed 2026-12-12 with user OK (`--ignore-scripts`, exact): @d2lang/d2 0.3.0 as direct dep. Lockfile +1 package (sha512 integrity = inspected tarball), installed files identical to the inspected tarball (`diff -r`), npm audit 0, licences ok (224; MPL-2.0 on allow list, EPL part via F-19). `npm audit signatures` not usable with local npm 9.2.0 (EEXPIREDSIGNATUREKEY on json5 2.2.3's old registry key — npm client bug, newer npm knows the rotated keys); provenance of D2 shown by the registry (SLSA v1).

## Archive export/import crates — inspection 2026-12-13 (S-FUN-55)

| Crate | Version | Features | Licence | Notes |
|---|---|---|---|---|
| zip | 9.9.0 | default off; `deflate-flate2` | MIT | default would add aes, bzip2, zstd, lzma, xz, ppmd, deflate64, zopfli, time → off. Deps: constant_time_eq, crc32fast, flate2, getrandom, indexmap, libc, memchr, typed-path, zeroize, nix (macOS/BSD only), windows-sys. `Command::new` only in Windows test modules. Its `extract` (path traversal history, e.g. symlink CVE-2025-29787 in older versions) is **not used**: own unpacking with checks. |
| tar | 0.4.46 | default off (no `xattr`) | MIT OR Apache-2.0 | deps filetime, libc. `unpack`/`unpack_in` not used (own checks). |
| flate2 | 1.1.11 | default (`rust_backend` = miniz_oxide) | MIT OR Apache-2.0 | already in the tree (via png, build-time); now direct. |

New crates in Cargo.lock (scratch `cargo add`): zip, tar, typed-path 0.13.0 (MIT OR Apache-2.0), filetime 0.2.30 (MIT/Apache-2.0; build script runs `rustc --version` only), nix 0.32.0 (MIT; macOS only; build script = cfg aliases), cfg_aliases 0.2.2 (build), constant_time_eq 0.6.2 (CC0-1.0 OR MIT-0 OR Apache-2.0; build script reads target arch), zeroize 1.9.2 + zeroize_derive 1.5.0 (Apache-2.0 OR MIT). No network in build scripts. cargo audit 0.23.0 + cargo deny 0.22.3 on the scratch copy: 0 vulnerabilities (423 crates; chrono F-10 unchanged), advisories/bans/licenses/sources ok. Crates not on secure.software (S-SEC-06). No finding.

## PDF export crates — inspection 2026-12-13 (S-FUN-14)

| Crate | Version | Features | Licence | Notes |
|---|---|---|---|---|
| typst | 0.15.1 | default (none to drop) | Apache-2.0 | compiler; pulls typst-library/-eval/-layout/-realize/-html/-svg/-syntax/-macros/-utils/-timing. typst-library has no optional parts: wasmi 1.1.0 (`plugin()` runtime), hayagriva/citationberg/biblatex (bibliographies), syntect + two-face (code highlighting), image/zune-jpeg/gif/image-webp/hayro* (images, PDF import), icu4x data (line breaking, collation), serde_yaml/toml/csv/ciborium (data loading), rayon. |
| typst-pdf | 0.15.1 | default | Apache-2.0 | PDF writer via krilla/pdf-writer/subsetter. |
| typst-assets | 0.15.1 | `fonts` | Apache-2.0 (crate); fonts see F-22 | 9.6 MiB fonts compiled in: Libertinus Serif (OFL-1.1), New Computer Modern 10/Math (GUST, NewCM10-Regular GPL-3.0-or-later + Font/Distribution Exception), DejaVu Sans Mono (Bitstream Vera/DejaVu licence); always: Foxit PDF base-14 fonts (BSD-3-Clause, PDFium), ICC profiles (CC0-1.0), HTML/MathML data (W3C/CC-BY). Own `NOTICE` lists all. |

Lockfile (scratch `cargo add`): 423 → 616 crates (+193, incl. second versions of some). Build scripts read (not run): codex downloads a Unicode file with `ureq` **only** under feature `_test-unicode-conformance` (off; ureq not in the lockfile); typst-utils runs `git rev-parse HEAD` in its own crate folder (registry, not a git repo → no output; only sets a version string); paste, proc-macro-hack, wasmparser, zerocopy run `rustc --version`; psm and stacker compile their own assembly/C with `cc` (stack switching for deep recursion); icu*_data, crossbeam-*, rust_decimal, crunchy, libm, slotmap, rayon-core: cfg flags / files in `OUT_DIR` only. No network in a build with our features. Proc-macros: bytemuck_derive, comemo-macros, enum-ordinalize-derive, palette_derive, paste, phf_macros, proc-macro-hack, strum_macros, typst-macros, zerocopy-derive. cargo audit 0.23.0: 2 vulnerabilities in quick-xml 0.38.4 (F-21), unmaintained bincode 1.3.3, paste 1.0.15, rustybuzz 0.20.1, ttf-parser 0.25.1, unsafe-libyaml 0.2.11, yaml-rust 0.4.5 (F-23; chrono F-10 unchanged). cargo deny 0.22.3: advisories fail (F-21), bans/licenses/sources ok. Not on secure.software (crates, S-SEC-06).

## Link opener candidates — inspection 2026-12-13 (S-FUN-54)

Goal: preview links (http/https/mailto) open in the system browser / mail client (S-FUN-40 "later").

| Candidate | Lockfile impact (scratch copy, `cargo add`) | Assessment |
|---|---|---|
| tauri-plugin-opener 2.7.3 (Apache-2.0 OR MIT) | +40 crates (zbus, zvariant, async-io/-process/-executor, rustix, tempfile, …) | zbus/D-Bus only for "reveal item in folder" (not needed); JS API + capability scope would hand the webview a generic open permission. Not chosen. |
| **open 5.4.5** (MIT, Sebastian Thiel) | +3 crates: open, is-wsl 0.4.0 (MIT), is-docker 0.2.0 (MIT) | Same crate opener uses inside. Chosen: called only from an own Rust command that validates the URL first; no npm package, no new webview permission. |

open 5.4.5 source read (not run): Linux tries `xdg-open`, `gio open`, `gnome-open`, `kde-open6/5/kde-open` (dash-leading paths prefixed `./`; WSL: own launcher); macOS `/usr/bin/open`; Windows: PowerShell with target in env var `OPEN_RS_TARGET` (`Invoke-Item -LiteralPath` if a file exists, else `Start-Process`), then `explorer.exe` (explorer options neutralised), `cmd /c start` only with feature `insecure` (not enabled); feature `shellexecute-on-windows` (ShellExecuteExW) not enabled. No build script, no network, no proc-macros. `unsafe` only in libc fork/wait (detach) and Windows FFI. is-wsl/is-docker only read `/proc/version`, `/proc/sys/kernel/osrelease`, `/proc/self/cgroup`. Use `open::that_detached` (no wait on the browser).

Not covered by secure.software (crates, S-SEC-06): cargo audit 0.23.0 + cargo deny 0.22.3 on the scratch copy: 0 vulnerabilities, chrono F-10 unchanged, advisories/bans/licenses/sources ok. No finding.

## Version control candidates — inspection 2026-12-15 (S-FUN-17/18)

Goal: git inside the app (commit, history, diff, restore; S-FUN-18 pull/push via remotes). Base: Cargo.lock 616 crates. Scratch copies, `cargo add` + `cargo metadata`; nothing built or run.

| Candidate | Lockfile impact | Assessment |
|---|---|---|
| **git2 0.21.0** (MIT OR Apache-2.0), default off + `vendored-libgit2` (local only) | +5: git2, libgit2-sys 0.18.8+1.9.7, libz-sys 1.1.33, jobserver, vcpkg | libgit2 1.9.7 C code compiled in (GPL-2.0 with linking exception; zlib C). Full local API (commit, log, diff, checkout of a path, status). |
| git2 0.21.0 + `https`, `ssh`, `vendored-openssl` (remotes) | +9: above + libssh2-sys 0.3.4, openssl-sys 0.9.118, openssl-src 300.6.1+3.6.3, openssl-probe | OpenSSL 3.6.3 built from source on Linux/macOS (needs perl + make in CI; Windows: libssh2 WinCNG + WinHTTP, no OpenSSL). Push + fetch; credentials via callbacks (`Cred::ssh_key_from_agent`, `Cred::credential_helper`). Merge only as low-level API (own UI for conflicts). |
| git2 0.20.4 | same | cargo audit/deny: RUSTSEC-2026-0183 (`Remote::list`), RUSTSEC-2026-0184 (`BlameHunk` signature) unsound, patched ≥ 0.21.0 → use 0.21. |
| gix 0.90.0 (gitoxide, MIT OR Apache-2.0; 0.91 needs rustc 1.95, project 1.94), local features (status, revision, blob-diff, index, worktree-mutation, dirwalk, parallel) | +86 crates | pure Rust (memory safe). **No push** in 0.90 (`remote::connection` has fetch only) → S-FUN-18 would still need git2 or the CLI. |
| gix 0.90.0 + network (credentials, blocking client, reqwest rustls) | +133 crates (aws-lc-sys C, quinn, h2, jni, …) | larger than git2 with network; still no push. |
| `git` CLI (spawn) | 0 crates | needs git installed (not on stock Windows; macOS prompts for Xcode tools); output parsing per git version; repo/global config can run programs (`core.fsmonitor`, hooks, `core.sshCommand`, `diff.external`, filters) → every call needs `-c` overrides + clean env (C13-09); credentials handled by git itself (agent, helper). |

cargo audit 0.23.0 + cargo deny 0.22.3 on the git2 0.21.0 + network copy (625 crates): 0 vulnerabilities, warnings unchanged (F-10, F-23), advisories/bans/licenses/sources ok. Not on secure.software (crates, S-SEC-06).

**Step 3 inspection (2026-12-15), chosen set `git2 = 0.21.0`, default off + `vendored-libgit2`** (+5 crates: git2 0.21.0, libgit2-sys 0.18.8+1.9.7, libz-sys 1.1.33, jobserver 0.1.35, vcpkg 0.2.15; all MIT OR Apache-2.0 as crates). Build scripts read (not run): libgit2-sys compiles the bundled libgit2 1.9.7 C sources with `cc` (llhttp, xdiff, pcre2 built in; SHA-1 collision detection); system libgit2 is not probed with `vendored`; `git submodule update` only runs when `libgit2/src` is missing (it is in the crate); no network. libz-sys: Linux/macOS link the system zlib (pkg-config, dynamic `libz.so.1` — already loaded by WebKitGTK), Windows MSVC builds its bundled zlib (vcpkg tried first, absent in CI); env `LIBZ_SYS_STATIC` only. jobserver (cc's job control) and vcpkg are build-time only. **libgit2 runs no programs** in this build: the only process spawn (`transports/ssh_exec.c`, `core.sshCommand`) is compiled only with `GIT_SSH_EXEC`, which the build script never defines; no hook support, no fsmonitor, no external filter drivers (only built-in crlf/ident); `safe.directory` owner check present (`repository.c`). Licence of the compiled C code: libgit2 GPL-2.0 **with linking exception** (COPYING; bundled zlib, pcre2 BSD, xdiff, sha1dc MIT, wildmatch BSD, llhttp MIT, ntlmclient MIT — not compiled without https, winhttp headers) → F-24; notices need libgit2's COPYING (the crate's metadata says only MIT OR Apache-2.0). cargo audit/deny: see above (git2 0.21.0 clean).

## Folder dialog dependencies — check 2026-12-10

npm: `@tauri-apps/plugin-dialog` 2.9.0 (only dependency `@tauri-apps/api` ^2.13.0, already installed) → 1 new package.
Crate: `tauri-plugin-dialog =2.9.0` (3.0.0-alpha.* not used) → 5 new crates in Cargo.lock (406 → 411), no version changes of existing crates. Checked in a scratch copy first; in the repo since 42ccfc5 (F-13 approved).

| Package | Version | Verdict | License | Notes |
|---|---|---|---|---|
| @tauri-apps/plugin-dialog (npm) | 2.9.0 | pass (SAFE; 0 vulns, no malware/tampering/secrets) | MIT OR Apache-2.0 (page: unknown) | F-13 |
| tauri-plugin-dialog | 2.9.0 | cargo audit/deny ok | Apache-2.0 OR MIT | — |
| tauri-plugin-fs | 2.8.0 | cargo audit/deny ok | Apache-2.0 OR MIT | pulled in by dialog; no `fs:*` permission granted, so not reachable from the UI |
| tauri-plugin | 2.8.0 | cargo audit/deny ok | Apache-2.0 OR MIT | plugin build helper |
| rfd | 0.18.0 | cargo audit/deny ok | MIT | native dialogs (GTK on Linux, already in tree via tauri) |
| objc2-uniform-type-identifiers | 0.3.2 | cargo audit/deny ok | Zlib OR Apache-2.0 OR MIT | macOS only |

## Transitive npm dependencies — scaffold lockfile 2026-12-09

Scope: package-lock.json of scaffold (8 direct + 91 transitive; 40 are platform-specific optional binaries, npm installs only the one matching the host). Direct dep change: typescript 7.0.2 → 6.0.3 (svelte-check peer range ^5||^6); 6.0.3 pass, same removal-incident note, hunting TH16129/TH17119/TH16126.

Result: 64 pass, 27 warning, 0 fail. All 91: 0 vulnerabilities, no malware, no tampering.
All are build/dev-time tools; none ship inside the app bundle. Runtime npm in app: only @tauri-apps/api (0 deps).

Warnings grouped:

| Group | Packages | Finding | Ref |
|---|---|---|---|
| Hardening (native binaries) | @rolldown/binding-* (android-arm-eabi, android-arm64, linux-arm-gnueabihf, linux-arm64-musl, linux-x64-gnu, linux-x64-musl, openharmony-arm64, win32-arm64-msvc, win32-x64-msvc); lightningcss-* (android-arm64, linux-arm-gnueabihf, linux-arm64-musl, linux-x64-gnu, linux-x64-musl, win32-arm64-msvc, win32-x64-msvc); @tauri-apps/cli-* (linux-arm-gnueabihf, linux-arm64-gnu, linux-arm64-musl, linux-x64-gnu, linux-x64-musl, win32-arm64-msvc, win32-ia32-msvc, win32-x64-msvc); napi-windows-process-start-time@0.1.0 | Missing stack canary / FORTIFY (SQ18105-09), Windows SDL/CFG (SQ14122-14140) | F-05 |
| Secrets | lightningcss-freebsd-x64@1.33.0 | Debug symbols with source paths (SQ34204) | F-06 |
| Licenses | @tauri-apps/cli-linux-{x64-gnu, x64-musl, arm-gnueabihf, riscv64-gnu}@2.13.0 | Statically linked weak-copyleft component (SQ12103), distribution-restricting license (SQ12405); license "unknown" on all cli-* | F-07 |

Informational (pass, noted):
- lightningcss* MPL-2.0 (weak copyleft) — build tool, not distributed → F-08.
- @tauri-apps/cli-* TH16120 (can elevate privileges), TH16131 (reads CI config), TH16126, TH16118, TH15103 — expected for bundler/installer builder.
- @sveltejs/acorn-typescript@1.0.13: "remotely hosted source dependencies" (TH30109, TH30111).
- fdir@6.5.0: anonymous-email author (TH15405).
- fsevents@2.3.3: historic compromised versions (1.2.10, 6 years ago); current clean; macOS only.
- Removal incidents on old versions: acorn, chokidar, magic-string, obug, postcss, fsevents, lightningcss-android-arm64.
- tinyexec@1.5.1, vite, wasm-graphviz: "still in review" (new versions).

## Coverage gaps

| Ecosystem / package | Gap | Fallback used |
|---|---|---|
| crates.io (405 crates in scaffold Cargo.lock) | not covered by secure.software | license scan via `cargo metadata` done 2026-12-09 (all permissive or OR-choice; MPL-2.0 → F-09); advisories: cargo-audit 0.23.0 + cargo-deny 0.22.3 (prebuilt, SHA-256 verified vs GitHub digest) |
| diagrams.net offline bundle | not an npm package | GitHub release, SHA-256 pinned, license check manual; scan with secure.software not possible |
| Transitive npm deps | covered 2026-12-09 for scaffold lockfile | — |

## Check log

| Date | Trigger | Method | Scope | Result |
|---|---|---|---|---|
| 2026-12-09 | pre-check before scaffold | web lookup secure.software | 23 direct npm packages | 21 pass, 2 warning (F-01, F-02), 1 license unknown (F-03) |
| 2026-12-09 | scaffold lockfile | web lookup secure.software | 91 transitive + typescript 6.0.3 | 64 pass, 27 warning (F-05..F-08), 0 fail, 0 vuln/malware/tampering |
| 2026-12-09 | scaffold Cargo.lock | cargo metadata license scan | 405 crates | all permissive/OR-choice; 5 MPL-2.0 (F-09); no GPL/AGPL; advisories NOT yet checked |
| 2026-12-09 | scaffold Cargo.lock | cargo audit 0.23.0, cargo deny 0.22.3 (src-tauri/deny.toml) | 406 crates | 0 vulnerabilities; 1 unmaintained (chrono, not compiled → F-10); deny: advisories/bans/licenses/sources ok |
| 2026-12-10 | direct dep `toml_edit =0.25.21` (crate, default-features off: parse, display) | Cargo.lock diff | already in tree via tauri-utils | no new crate (406 unchanged), only dependency edges; covered by cargo audit/deny |
| 2026-12-10 | crosscheck 02 | lockfile diff since e955a60; npm audit; cargo audit 0.23.0; cargo deny 0.22.3; `npm run licenses` | package-lock (only root `engines` added), Cargo.lock (no change); 65 installed npm pkgs | no new/changed packages → no secure.software lookup; 0 vulnerabilities; chrono F-10 unchanged; licences ok (MPL-2.0 = lightningcss, F-08) |
| 2026-12-10 | text editor deps (CodeMirror 6, markdown-it) | web lookup secure.software (subagent); `npm run licenses` | 29 new npm packages (section "Text editor dependencies"); 25 looked up | 24 pass; F-11 (@lezer/markdown, false-positive secret in test fixtures) and F-12 (argparse PSF-2.0, CLI only) override-ok by user 2026-12-10 |
| 2026-12-10 | crosscheck 03 | lockfile diff since 660df63; npm audit; cargo audit 0.23.0; cargo deny 0.22.3; `npm run licenses` (new SPDX parser) | package-lock = the 29 checked editor packages; Cargo.lock: edges only, 406 crates | no unchecked package; 0 vulnerabilities; chrono F-10 unchanged; licences ok (95 pkgs) |
| 2026-12-10 | folder dialog (S-FUN-34) | secure.software web lookup (npm); cargo audit 0.23.0 + cargo deny 0.22.3 on scratch copy; `npm pack` inspection | 1 npm pkg, 5 new crates (411) | npm pass with licence-metadata note (F-13 override-ok, user 2026-12-10); crates: 0 vulns, chrono F-10 unchanged, deny ok |
| 2026-12-11 | Mermaid 12.4.1 (pictures step 2, pre-install) | scratch `npm install --package-lock-only --ignore-scripts`; secure.software web lookup (3 subagents); `npm pack` inspection elkjs/khroma (not executed) | 115 new npm packages | 113 pass, 2 warning (F-01 unchanged, F-14 elkjs licence); F-15 khroma licence metadata; user 2026-12-11: F-01 override-ok, F-14 elkjs not shipped, F-15 override-ok |
| 2026-12-11 | install mermaid 12.4.1 (S-FUN-43 spike) | `npm install` (ignore-scripts); lockfile diff vs checked list; recheck cytoscape 3.35.1 + es-toolkit 1.54.0; npm audit; `npm run licenses` | 115 new packages = exactly the checked set | identical set; cytoscape/es-toolkit still pass (still "in review" at RL); npm audit 0; licences ok (211) with OVERRIDES elkjs (F-14, not shipped, build guard) and khroma (F-15) |
| 2026-12-11 | Graphviz (pictures step 2b) | scratch lockfile; secure.software web lookup; `npm pack` inspection (not executed); WebKitGTK WebAssembly test under app CSP | @hpcc-js/wasm-graphviz 1.32.1, 0 deps | pass, 0 issues (still "in review"); bundled Graphviz EPL-2.0 → F-16 override-ok (user 2026-12-11); app CSP blocks WebAssembly unless `'wasm-unsafe-eval'` |
| 2026-12-11 | install @hpcc-js/wasm-graphviz 1.32.1 (S-FUN-44) | `npm install` (ignore-scripts); lockfile diff; npm audit; `npm run licenses` | +1 package (no deps) | lockfile = only the checked package; npm audit 0; licences ok (212) |
| 2026-12-11 | Pikchr (pictures step 2c) | `npm pack` inspection of pikchr-js 0.1.4 and pikchr-wasm 2.0.1 (not executed); wasm-objdump of inline WASM; pikchr.org timeline; secure.software web lookup | pikchr-js 0.1.4, 0 deps | pass, 0 issues except TH30106 (low popularity, info); 0BSD; bundled Pikchr = current trunk a7f1c35bc0; no finding |
| 2026-12-11 | install pikchr-js 0.1.4 (S-FUN-45, step 3) | `npm install` (ignore-scripts, save-exact); lockfile diff; `diff -r` vs fresh `npm pack`; npm audit; `npm run licenses` | +1 package = exactly the checked one | identical files; npm audit 0; licences ok (213) |
| 2026-12-12 | nomnoml (pictures step 2d) | `npm pack` inspection of nomnoml 1.7.0 and graphre 0.1.3 (not executed); GitHub repo activity | nomnoml 1.7.0 + graphre 0.1.3 | inspection ok (MIT, pure JS, escaped output) |
| 2026-12-12 | nomnoml step 2 | secure.software web lookup; local scan of both tarballs for bidi control characters | nomnoml 1.7.0, graphre 0.1.3 | both pass; nomnoml TH16102 = escaped bidi chars in unbundled CodeMirror 5 file → no finding |
| 2026-12-12 | install nomnoml 1.7.0 (S-FUN-46, step 3) | `npm install` (ignore-scripts, save-exact); lockfile diff; `diff -r` vs inspected `npm pack`; npm audit; `npm run licenses` | +2 packages = exactly the checked ones | identical files; npm audit 0; licences ok (215) |
| 2026-12-12 | WaveDrom (pictures step 2e) | `npm pack` inspection of wavedrom 3.11.1 + 7 deps (not executed); static require graph from `lib/render-any.js` | wavedrom, onml, tspan, logidrom, bit-field, json5, sax, estraverse | inspection ok with conditions: no `eva`/`evaSource` (`new Function`), rich text → hostile samples, sax licence → F-18 |
| 2026-12-12 | WaveDrom step 2 | secure.software web lookup (8 packages); local scan for credential URLs and bidi/zero-width characters | same 8 | 7 pass; wavedrom warning SQ34302/TH17104 → F-17 (false positive, proposed accept); json5 TH16102 = ZWNJ/ZWJ in min files → no finding; sax BlueOak → F-18 override-ok |
| 2026-12-12 | install wavedrom 3.11.1 + json5 2.2.3 (S-FUN-47, step 3) | `npm install` (ignore-scripts, save-exact); lockfile diff; `diff -r` vs inspected `npm pack`; npm audit; `npm run licenses` | +8 packages = exactly the checked ones | identical files; npm audit 0; licences ok (223) with OVERRIDES sax (F-18) |
| 2026-12-12 | D2 (pictures step 2f) | `npm pack` inspection of @terrastruct/d2 0.3.0 (not executed); static reading of browser JS; `strings` on WASM; THIRD_PARTY_NOTICES.txt | @terrastruct/d2 0.3.0, 0 deps | inspection ok with conditions: frame CSP `worker-src blob:`, `<image>`/`<foreignObject>` output → hostile samples, bundled EPL elk-go → F-19 |
| 2026-12-12 | D2 step 2 | secure.software web lookup | @terrastruct/d2 0.3.0 | pass, 0 issues; behaviours = inline base64 WASM + CLI bin; EPL in WASM not seen by scan → F-19 (proposed accept) |
| 2026-12-12 | install @d2lang/d2 0.3.0 (S-FUN-49, step 3) | `@terrastruct/d2` deprecated → `diff -r` @d2lang/d2 0.3.0 vs inspected tarball (name only); secure.software lookup of new name; `npm install` (ignore-scripts, save-exact); lockfile diff; `diff -r` installed vs packed; npm audit; `npm run licenses` | +1 package | @d2lang/d2 pass (TH30106 only); identical files; npm audit 0; licences ok (224); F-19 accepted |
| 2026-12-13 | link opener (S-FUN-54, step 1+2) | scratch `cargo add` lockfile diff (tauri-plugin-opener 2.7.3 vs open 5.4.5); source reading of open/is-wsl/is-docker (not run); cargo audit 0.23.0 + cargo deny 0.22.3 on scratch copy | open 5.4.5 + is-wsl 0.4.0 + is-docker 0.2.0 (MIT) | inspection ok; 0 vulnerabilities; deny ok; no finding; opener plugin not chosen (+40 crates) |
| 2026-12-13 | archive export/import (S-FUN-55, step 1+2) | scratch `cargo add` lockfile diff; feature selection; source reading of build scripts and process/network use (not run); cargo audit 0.23.0 + cargo deny 0.22.3 on scratch copy | zip 9.9.0, tar 0.4.46, flate2 1.1.11 direct; +9 crates | inspection ok; 0 vulnerabilities; deny ok; no finding |
| 2026-12-13 | delete to OS trash (S-FUN-57) | `trash` 5.4.2 inspected (scratch lockfile +2, audit/deny ok) but README: unmaintained, final release → not used (user); instead direct target deps on crates already in the tree: gio 0.22.11 (Linux), windows-sys 0.61.2 + features Win32_UI_Shell/Win32_Foundation (Windows), objc2-foundation 0.3.2 + NSFileManager/NSURL/NSString/NSError (macOS) | Cargo.lock: 3 dependency edges, no new package | no new crate; cargo audit/deny ok |
| 2026-12-13 | export without following links (C13-10) | direct `cfg(unix)` dependency on `libc` 0.2.191, already in the tree (O_NOFOLLOW, O_NONBLOCK, mkfifo in tests) | Cargo.lock: 1 dependency edge, no new package | no new crate; cargo audit/deny ok |
| 2026-12-13 | PDF export (S-FUN-14, step 1+2) | scratch `cargo add` lockfile diff; build scripts and proc-macros of the new crates read (not run); typst-assets NOTICE read; cargo audit 0.23.0 + cargo deny 0.22.3 on scratch copy | typst, typst-pdf, typst-assets[fonts] 0.15.1; +193 crates | 2 vulnerabilities quick-xml 0.38.4 (F-21, accepted), font licences (F-22, proposed), 6 unmaintained (F-23); deny advisories fail until ignore added; bans/licenses/sources ok |
| 2026-12-13 | add typst crates (S-FUN-14, step 3) | `cargo add` typst/typst-pdf =0.15.1, typst-assets =0.15.1 (`fonts`); Cargo.lock = inspected scratch lockfile (format v3 kept; a fresh resolve picked newer psm 0.1.32 + ar_archive_writer/object, not inspected → not used); cargo audit + deny with F-21 ignores; notices | +193 crates (616) | audit: 0 vulnerabilities (2 ignored, F-21), 7 unmaintained warnings (F-10, F-23); deny ok; notices 403 crates incl. typst-assets NOTICE + F-22 font note |
| 2026-12-14 | PDF export code (S-FUN-14, step 4) | direct dependency `typst-layout` =0.15.1 (holds `PagedDocument`), already in the tree via typst/typst-pdf | Cargo.lock: 1 dependency edge, no new package (format v3 kept) | no new crate; cargo audit/deny ok; notices unchanged (403 crates) |
| 2026-12-15 | version control candidates (S-FUN-17/18, step 1) | scratch `cargo add` + `cargo metadata`; cargo audit 0.23.0 + cargo deny 0.22.3 on git2 copy; gix source read (push) | git2 0.20.4/0.21.0, gix 0.90.0, git CLI | git2 0.21.0: +5 (local) / +9 (network) crates, audit/deny ok; 0.20.4 unsound ×2; gix +86/+133, no push |
| 2026-12-15 | add git2 0.21.0 (S-FUN-17, step 3) | `git2 = "=0.21.0"` default off + `vendored-libgit2`; Cargo.lock = inspected scratch lockfile (format v3 kept); cargo audit 0.23.0 + cargo deny 0.22.3; notices | +5 crates (git2, libgit2-sys, libz-sys, jobserver, vcpkg; 3 shipped) | 0 vulnerabilities, warnings unchanged (F-10, F-23); deny ok; F-24 override-ok (user); notices 406 crates incl. libgit2 COPYING |
