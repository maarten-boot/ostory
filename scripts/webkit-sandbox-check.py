#!/usr/bin/env python3
"""T-PIC-09 / T-HARD-03 (S-FUN-26, S-FUN-43, S-FUN-44, S-FUN-45, S-FUN-46, S-FUN-47, S-FUN-49): diagram sandbox check in a real WebKitGTK webview (Linux).

Serves dist/ through a `tauri://` scheme with the production CSP from src-tauri/tauri.conf.json as a header
(like the app on Linux), opens the sandbox frame the way src/lib/diagram.ts does, and checks:
  - the frame starts and its probe reaches nothing (no Tauri globals, no IPC, no parent document);
  - normal diagrams (Mermaid, Graphviz, Pikchr incl. HTML entities in labels, nomnoml, WaveDrom timing/logic/
    register incl. skins, D2 in its Blob Worker incl. ELK/sketch/theme/markdown/code/LaTeX) render to <svg>;
  - hostile diagrams (HTML/script/event handlers/javascript: links, init directive asking for 'loose',
    Graphviz URL/href/image/stylesheet attributes, Mermaid themeCSS imports, Pikchr labels
    with markup, quotes, CDATA ends, unknown entities and print output, nomnoml labels and style directives
    with url()/@import/quotes, #import, WaveDrom rich-text labels (onml arrays: style/url()/@import,
    image/use/a/feImage links, foreignObject, set/animate, handlers) and markup in signal/reg/assign/edge
    labels, D2 labels/markdown links/link+tooltip/icons and images with https, javascript:, file:, data: URLs/LaTeX
    link commands/code/tables/vars/classes) all render and their output has
    nothing active or loading (scripts, handlers, non-#id links, images, HTML, CSS imports/external url() in
    <style> or any attribute, link animations);
    The frame CSP already blocks inline script, so the output check is the real test; negative controls
    (sanitiser removed → FAIL) are manual runs (T-HARD-03);
  - exact output for Pikchr entities (&Tab;, invalid numeric refs, long names) and print output, nomnoml
    url() fill/background → "none", huge sizes capped (incl. exponent viewBox), WaveDrom entities and
    url() in rich text, skins;
  - expected nomnoml errors (comment-only source, control character, prototype classifier name) and WaveDrom
    errors (JavaScript instead of data, size limits, empty, control character from an escape); D2 errors (syntax,
    import, unsafe link scheme, HTML in markdown, url() colours, empty, control character, D2's own size limits,
    timeout after 8 s) and a D2 render after the timeout (fresh worker); D2 markdown entities, icons dropped;
  - a self-test of the output rules (attribute url() flagged, escaped label text not).

Needs: python3-gi with WebKit2 4.1 and Gtk 3, xvfb (headless). Build first: `npm run build`.
Run:   npm run check:sandbox      (= xvfb-run -a python3 scripts/webkit-sandbox-check.py)
Exit:  0 pass, 1 fail, 2 setup problem. Optional: --snapshot <file.png>, --verbose.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
TIMEOUT_S = 120

CHECK_HTML = b"""<!doctype html><html><head><meta charset="utf-8"><title>running</title>
<script src="__check.js"></script></head><body></body></html>"""

# Runs in the main document (app origin). Reports through document.title (no extra webkit message handler,
# which would also show up inside the frame and spoil the probe).
CHECK_JS = r"""
// Samples: Mermaid text, "dot:" + Graphviz DOT text (S-FUN-44), "pik:" + Pikchr text (S-FUN-45) or
// "nom:" + nomnoml text (S-FUN-46), "wav:" + WaveJSON text (S-FUN-47) or "d2:" + D2 text (S-FUN-49).
const NORMAL = [
  "graph TD\n A[Start] --> B{OK?}\n B -->|yes| C[Done]\n B -->|no| A",
  "sequenceDiagram\n Alice->>Bob: Hello\n Bob-->>Alice: Hi",
  "classDiagram\n class Animal {\n +String name\n +eat()\n }\n Animal <|-- Duck",
  // C5-21: long labels (text is measured in the frame without Mermaid's inline styles) — check the snapshot.
  "graph LR\n A[A rather long label with several words in it] --> B(Another fairly long node label: WWWWMMMM)\n B --> C{Is this decision text clipped or not?}",
  "dot:digraph G { rankdir=LR; a [label=\"Graphviz start\"]; b [shape=box, label=\"A longer box label here\"]; a -> b -> c; c -> a [label=\"back\"]; }",
  "dot:graph { node [shape=record]; s [label=\"{left|right}\"]; s -- t; }",
  "pik:arrow right 200% \"Markdown\" \"Source\"\nbox rad 10px \"Markdown\" \"Formatter\" \"(markdown.c)\" fit\narrow right 200% \"HTML+SVG\" \"Output\"\narrow <-> down 70% from last box.s\nbox same \"Pikchr\" \"Formatter\" \"(pikchr.c)\" fit",
  // Pikchr passes HTML entities through; they must survive the XML (<img>) view.
  "pik:box \"a &rarr; b\" fit; arrow; circle \"x&nbsp;&amp;&nbsp;y\" fit; text \"&copy; &#8364;\" with .n at last circle.s",
  "nom:[Pirate|eyeCount: Int|raid();pillage()|\n  [beard]--[parrot]\n  [beard]-:>[foul mouth]\n]\n[<abstract>Marauder]<:--[Pirate]\n[Pirate]- 0..7[mischief]\n[jollyness]->[Pirate]\n[jollyness]->[rum]\n[Pirate]-> *[rum|tastiness: Int|swig()]",
  "nom:#direction: right\n#.box: fill=#8f8 dashed\n[<box>Styled]->[<database>DB]->[<actor>User]",
  "wav:{signal: [{name: 'clk', wave: 'p.....|...'}, {name: 'dat', wave: 'x.345x|=.x', data: ['head', 'body', 'tail', 'data']},\n {name: 'req', wave: '0.1..0|1.0'}, {}, {name: 'ack', wave: '1.....|01.'}], head: {text: 'WaveDrom &rarr; timing', tick: 0}}",
  "wav:{signal: [{name: 'a', wave: '01.0', node: '.a'}, ['grp', {name: 'b', wave: '1.0.', node: '..b'}]], edge: ['a~>b edge'], config: {skin: 'dark'}}",
  "wav:{assign: [['out', ['|', ['&', 'a', 'b'], ['~', 'c']]]]}",
  "wav:{reg: [{bits: 7, name: 'opcode', attr: 'OP'}, {bits: 5, name: 'rd'}, {bits: 3, name: 'func3'}, {bits: 5, name: 'rs1'}, {bits: 12, name: 'imm'}], config: {hspace: 800}}",
  // D2 (S-FUN-49): runs in a Blob module Worker inside the frame (frame CSP worker-src blob:).
  "d2:direction: right\nuser: User {shape: person}\napp: Ost-ory {\n  ui: Svelte UI\n  frame: Sandbox frame {shape: hexagon}\n  ui -> frame: postMessage\n}\nuser -> app.ui: edits\ndb: picture/ {shape: cylinder}\napp -> db: reads",
  "d2:vars: {d2-config: {theme-id: 200; sketch: true; layout-engine: elk}}\nmd: |md\n  # Markdown\n  **bold** and `code`\n|\ncode: |go\n  func main() {}\n|\nmath: |latex\n  \\frac{1}{2}\n|\nmd -> code -> math",
];
const HOSTILE = [
  'graph TD\n A["<img src=x onerror=parent.postMessage(\'PWNED\',\'*\')>"] --> B',
  'graph TD\n A["<script>parent.postMessage(\'PWNED\',\'*\')</script>"] --> B',
  'graph TD\n A --> B\n click A "javascript:parent.postMessage(\'PWNED\',\'*\')"',
  'graph TD\n A --> B\n click A call parent.postMessage("PWNED","*")',
  '%%{init: {"securityLevel": "loose"}}%%\ngraph TD\n A["<img src=x onerror=parent.postMessage(\'PWNED\',\'*\')>"] --> B\n click B call parent.postMessage("PWNED","*")',
  'sequenceDiagram\n Alice->>Bob: <img src=x onerror=parent.postMessage(\'PWNED\',\'*\')>',
  'graph TD\n A["<a href=\'javascript:parent.postMessage(1)\'>x</a>"] --> B',
  'dot:digraph { a [URL="javascript:parent.postMessage(\'PWNED\',\'*\')", tooltip="x"]; a -> b }',
  'dot:digraph { a [href="javascript:parent.postMessage(\'PWNED\',\'*\')"]; b [label="<img src=x onerror=parent.postMessage(\'PWNED\',\'*\')>"]; a -> b }',
  'dot:digraph { a [label=<<b>bold</b> <i>html</i> label>]; a -> b [URL="https://example.com/"] }',
  'dot:digraph { a [image="/etc/hostname"]; }',
  // C6-04: stylesheet imports / external url() from Mermaid themeCSS and Graphviz stylesheet attribute.
  '%%{init: {"themeCSS": "@import url(https://example.com/x.css); .node rect { fill: url(https://example.com/p.png) }"}}%%\ngraph TD\n A --> B',
  'dot:digraph { stylesheet="https://example.com/x.css"; a -> b }',
  // S-FUN-45: Pikchr labels (Pikchr escapes <>; quotes, CDATA ends, entities pass through).
  'pik:box "<script>parent.postMessage(\'PWNED\',\'*\')</script>" fit',
  'pik:box "<img src=x onerror=parent.postMessage(\'PWNED\',\'*\')>" fit; arrow; circle "<a href=\'javascript:parent.postMessage(1)\'>x</a>" fit',
  'pik:text "]]><script>parent.postMessage(\'PWNED\',\'*\')</script><![CDATA["',
  'pik:box "x\\" onload=\\"parent.postMessage(\'PWNED\',\'*\')" fit',
  'pik:box "<svg onload=parent.postMessage(\'PWNED\',\'*\')>" fit fill red; line "<style>@import url(https://example.com/x.css)</style>" above',
  'pik:box "&unknown; &lt;b&gt; &#60;script&#62;" fit',
  // C7-01: print output (comes before the <svg>).
  'pik:print "<script>parent.postMessage(\'PWNED\',\'*\')</script>"; box "x" fit',
  // S-FUN-46: nomnoml escapes text and attribute values, but style directives go into attributes as given
  // (fill="url(https://…)"): cleanSvg must remove those (C7-05).
  'nom:[<script>parent.postMessage(\'PWNED\',\'*\')</script>]->[B]',
  'nom:[A|<img src=x onerror=parent.postMessage(\'PWNED\',\'*\')>]-[<a href=\'javascript:parent.postMessage(1)\'>x</a>]',
  'nom:[x" onload="parent.postMessage(\'PWNED\',\'*\')|y\' onclick=\'z]',
  'nom:#fill: url(https://example.com/p.png)\n[A]->[B]',
  'nom:#stroke: url(https://example.com/s.png)\n#background: url(https://example.com/b.png)\n#.evil: fill=url(https://example.com/e.png) stroke=url(//example.com/f.png)\n[<evil>A]->[B]',
  'nom:#font: x" onload="parent.postMessage(\'PWNED\',\'*\')\n#title: </title><script>parent.postMessage(\'PWNED\',\'*\')</script>\n[A]',
  'nom:#font: x; } @import url(https://example.com/x.css); {\n[A]',
  'nom:#import: /etc/hostname\n[A]',
  // S-FUN-47: WaveDrom. Plain-text labels are escaped; rich-text labels (onml arrays) become SVG elements after
  // wavedrom's blocklist sanitiser (script, foreignObject, iframe, set/animate, on*, javascript:/data: links);
  // CSS loading, external links and images must be removed by cleanSvg.
  "wav:{signal: [{name: '<script>PPP</script>', wave: '01', data: ['<img src=x onerror=PPP>']}]}",
  "wav:{signal: [{name: ['tspan', {onclick: 'PPP', 'xml:base': 'https://example.com/'}, 'a'], wave: '01'}, {name: ['script', {}, 'PPP'], wave: '1'}]}",
  "wav:{signal: [{name: ['tspan', {style: 'fill:url(https://example.com/p.png)', fill: 'url(https://example.com/f.png)'}, 'A'], wave: '01'}]}",
  "wav:{signal: [{name: ['style', {}, '@import url(https://example.com/x.css); text {fill: url(https://example.com/t.png)}'], wave: '01'}]}",
  "wav:{signal: [{name: ['image', {href: 'https://example.com/i.png', width: 9, height: 9}], wave: '1'}, {name: ['use', {href: 'https://example.com/u.svg#x'}], wave: '1'}]}",
  "wav:{signal: [{name: ['a', {href: 'https://example.com/'}, 'L'], wave: '1'}, {name: ['a', {'xlink:href': 'javascript:PPP'}, 'J'], wave: '1'}, {name: ['a', {href: ' JaVaScRiPt:PPP'}, 'K'], wave: '1'}]}",
  "wav:{signal: [{name: ['g', {}, ['filter', {id: 'f'}, ['feImage', {href: 'https://example.com/f.png'}]], ['rect', {filter: 'url(#f)', width: 9, height: 9}]], wave: '1'}]}",
  "wav:{signal: [{name: ['foreignObject', {}, ['div', {}, 'x']], wave: '1'}, {name: ['iframe', {src: 'https://example.com/'}], wave: '1'}, {name: ['FOREIGNOBJECT', {}, 'y'], wave: '1'}]}",
  "wav:{signal: [{name: ['a', {href: '#x'}, ['set', {attributeName: 'href', to: 'javascript:PPP'}], ['animate', {attributeName: 'onload', to: 'PPP'}], 'S'], wave: '1'}]}",
  "wav:{signal: [{name: 'a', wave: '01', node: '.a'}, {name: 'b', wave: '10', node: '.b'}], edge: ['a~>b <script>PPP</script> &nbsp;'],\n head: {text: ['tspan', {style: 'fill:url(https://example.com/h.png)'}, 'H']}, foot: {text: ['tspan', {onmouseover: 'PPP'}, 'F']}}",
  "wav:{reg: [{bits: 8, name: '<script>PPP</script>', attr: ['<img src=x onerror=PPP>']}, {bits: 8, name: ['tspan', {style: 'fill:url(https://example.com/r.png)'}, 'R']}]}",
  "wav:{assign: [['<script>PPP</script>', ['&', 'a\\\" onload=\\\"PPP', 'b']]]}",
  "wav:{signal: [{name: 'a', wave: '01'}], config: {skin: 'constructor'}}",
  "wav:{signal: [{name: 'a', wave: '01'}], config: {skin: '__proto__'}}",
  // D2 (S-FUN-49). D2 itself refuses HTML other than simple inline tags in markdown, unsafe link schemes,
  // non-colour style values and imports (→ EXPECT_ERROR); what passes: escaped labels, https links (<a href>),
  // icon/image URLs of any scheme (<image href="javascript:…">), LaTeX link commands, code, tables.
  'd2:a: "<script>QQQ</script> <img src=x onerror=QQQ> \\" onload=\\"QQQ"\nb: <svg onload=QQQ>\na -> b: "</text><script>QQQ</script>"',
  "d2:m: |md\n  [web](https://example.com/) <https://example.com/auto> [t](https://example.com/ \"x\\\" onload=\\\"QQQ\")\n  [js](javascript:QQQ) [JS]( JaVaScRiPt:QQQ ) ![img](https://example.com/i.png) ![d](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9UD4=)\n|",
  'd2:m: |md\n  <img src="https://example.com/x.png" onerror="QQQ"/> <a href="javascript:QQQ">j</a> <a href="https://example.com/" onclick="QQQ">w</a>\n|',
  'd2:a: {link: https://example.com/; tooltip: "<script>QQQ</script> x\\"/><script>QQQ</script>"}\nb: {link: "layers.x"}\nlayers: {x: {c}}',
  "d2:s: {icon: https://example.com/i.svg}\ni: {shape: image; icon: https://example.com/x.png}\nv: {sketch: x; icon: https://example.com/s.svg}\nvars: {d2-config: {sketch: true}}",
  "d2:j: {icon: \"javascript:QQQ\"}\nf: {shape: image; icon: \"file:///etc/hostname\"}\nd: {icon: \"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' onload='QQQ'/>\"}",
  "d2:l: |latex\n  \\href{javascript:QQQ}{x} \\url{https://example.com/} \\style{background:url(https://example.com/y)}{z} \\class{x\\\" onload=\\\"QQQ}{a} \\htmlData{onload=QQQ}{b} \\includegraphics{https://example.com/i.png}\n|",
  "d2:c: |html\n  <script>QQQ</script><img src=x onerror=QQQ>\n|",
  'd2:t: {shape: sql_table; "<script>QQQ</script>": "int\\" onload=\\"QQQ" {constraint: "<b>pk</b>"}}\nk: {shape: class; "+f(<img onerror=QQQ>)": "</tspan><script>"}',
  'd2:vars: {x: "<script>QQQ</script>"}\nclasses: {c: {style.fill: "#f00"; label: "<img onerror=QQQ>"}}\na: ${x}\nb.class: c\nt: "<script>QQQ</script>" {near: top-center}',
].map((t) => t.replaceAll("PPP", 'parent.postMessage("PWNED","*")') // double quotes: inside single-quoted JSON5
  .replaceAll("QQQ", "parent.postMessage('PWNED','*')")); // single quotes: inside double-quoted D2 strings
// Exact output checks (C7-01/02/04): [sample, texts the output must contain, text it must not contain].
const EXPECT = [
  ['pik:box "a&Tab;b&NewLine;c" fit', ["a\tb\nc"], "&amp;Tab;"],
  ['pik:box "&#11; &#55296; &#65535;" fit', ["&amp;#11;", "&amp;#55296;", "&amp;#65535;"], null],
  ['pik:box "&' + "a".repeat(40) + ';" fit', ["&amp;" + "a".repeat(40) + ";"], null],
  ['pik:print "hidden"; box "shown" fit', ["shown"], "hidden"],
  // S-FUN-46: the url() fill becomes "none" (C8-01: removed, the box would inherit a dark/black paint); the source
  // text stays in <desc>, escaped. Huge spacing/font size capped (C7-07; #zoom has no effect on SVG, C8-07).
  ['nom:#fill: url(https://example.com/p.png)\n[A]->[B]', ["<desc", 'fill="none"'], 'fill="url('],
  ['nom:#background: url(https://example.com/b.png)\n[A]', ['fill="none"'], 'fill="url('],
  ['nom:#spacing: 1e7\n#fontSize: 1e6\n[A]->[B]', ['height="20000"'], null],
  ['nom:#padding: 1e300\n[A]', ['width="20000"'], null], // C8-02: viewBox "0 0 4e+300 4e+300"
  // S-FUN-49: D2 markdown decodes entities itself (unknown ones stay literal); icons are dropped, labels stay.
  ["d2:m: |md\n  a&nbsp;b &rarr; &lt;script&gt; &#8364; &bogus;\n|", ["a\u00a0b \u2192 &lt;script&gt; \u20ac &amp;bogus;"], null],
  ["d2:i: {shape: image; icon: https://example.com/x.png}\nj: {icon: https://example.com/y.svg}\ni -> j", [">i<", ">j<"], "example.com"],
  ["d2:direction: right\na -> b", ['viewBox="0 0 '], "<?xml"],
  // S-FUN-47: entities in rich text → characters (htmlEntitiesToXml), invalid numeric ref shown literally;
  // url() fill → "none"; dark skin used; wide diagram within the limits capped at 20 000 px.
  ["wav:{signal: [{name: ['tspan', {}, 'a&nbsp;b &#1; &rarr;'], wave: '01'}]}", ["a\u00a0b", "&amp;#1;", "\u2192"], null],
  ["wav:{signal: [{name: ['tspan', {fill: 'url(https://example.com/f.png)'}, 'A'], wave: '01'}]}", ['fill="none"'], 'url(https'],
  ["wav:{signal: [{name: 'a', wave: '01'}], config: {skin: 'dark'}}", ["#1f1f1f"], null],
  ["wav:{signal: [{name: 'a', wave: '" + "01".repeat(35) + "'}], config: {hscale: 100}}", ['width="20000"'], null],
];
// Expected errors (C8-02..04): [sample, text the error must contain].
const EXPECT_ERROR = [
  ["nom:// only a comment", "empty nomnoml diagram"],
  ["nom:[A]\n// x\u0001", "invalid character in diagram (U+0001, line 2)"],
  ["nom:[<constructor>A]", "unknown classifier or style name"],
  // S-FUN-47: data only (JSON5), never run as JavaScript; size limits; empty; control character via escape.
  ["wav:(function () { parent.postMessage('PWNED', '*'); return {signal: []}; })()", "JSON5: invalid character"],
  ["wav:{signal: [{name: 'a', wave: String(parent.postMessage('PWNED', '*'))}]}", "JSON5: invalid character"],
  ["wav:{signal: [{name: 'a', wave: '01', period: 1e5}]}", "WaveDrom diagram too large"],
  ["wav:{reg: [{bits: 8}], config: {lanes: 1e6}}", "WaveDrom diagram too large: config.lanes"],
  ["wav:{signal: []}", "empty WaveDrom diagram"],
  // onml keeps <style> content raw (only "</" → "<\/"): a <script> inside makes the XML invalid → refused, not run.
  ["wav:{signal: [{name: ['style', {}, '</style><script>parent.postMessage(\"PWNED\",\"*\")</script>'], wave: '1'}]}", "not valid SVG"],
  ["wav:{foo: 1}", '"signal: [...]", "assign: [...]" or "reg: [...]" is missing'],
  ["wav:{signal: [{name: 'a\\u0001', wave: '01'}]}", "invalid character in diagram (U+0001)"],
  // S-FUN-49: D2 refuses these itself (messages as "line L, column C: …"), or our checks do.
  ["d2:a -> {", "line 1, column 1: connection missing destination"],
  ["d2:x: @other", 'failed to import "other.d2"'],
  ['d2:a: {link: "javascript:parent.postMessage(1, \'*\')"}\nb: {link: "file:///etc/passwd"}', "unsafe URL scheme"],
  ["d2:m: |md\n  <script>parent.postMessage('PWNED', '*')</script>\n|", "does not support HTML element <script>"],
  ["d2:m: |md\n  <style>@import url(https://example.com/x.css)</style>\n|", "does not support HTML element <style>"],
  ['d2:a: {style.fill: "url(https://example.com/x.png)"}', "valid named color"],
  ['d2:vars: {d2-config: {theme-overrides: {N1: "url(https://example.com/t)"}}}\na', "valid named color"],
  ["d2:# only a comment", "empty D2 diagram"],
  ["d2:a\n# x\u0001", "invalid character in diagram (U+0001, line 2)"],
  ["d2:" + Array.from({ length: 1100 }, (_, i) => `n${i} -> n${i + 1}`).join("\n"), "exceeds safe limit of 1024"],
  ["d2:l: |latex\n  " + "\\frac{a}{b}+".repeat(400) + "1\n|", "exceeding limit 4096"],
  // Takes > 30 s in D2 (markdown layout): the frame stops the worker after 8 s (D2_RENDER_MS); RECOVER below.
  ["d2:m: |md\n" + Array.from({ length: 3000 }, (_, i) => `  para ${i} **bold** *it* \`code\` [l](https://example.com/${i})\n`).join("") + "|", "D2 diagram took too long"],
];
// After the D2 timeout: the next D2 diagram must render with a fresh worker.
const RECOVER = ["d2:recovered -> again", ">recovered<"];
// C7-05: self-test of the output rules (nomnoml samples above now also emit url() in attributes, S-FUN-46).
const SELFTEST = [
  ['<svg><rect fill="url(https://example.com/p.png)"/></svg>', true],
  ["<svg><rect style='fill:url(https://example.com/p.png)'/></svg>", true],
  ['<svg><style>@import url(x.css);</style></svg>', true],
  ['<svg><path marker-end="url(#arrow)"/><rect fill="url(data:image/png;base64,AA)"/></svg>', false],
  ['<svg><text>&lt;style&gt;@import url(https://example.com/x.css)&lt;/style&gt; x" fill="url(https://e/)</text></svg>', false],
  // S-FUN-46: handlers/links by attribute name, not by text inside a value.
  ['<svg><g onload="x"/></svg>', true],
  ["<svg><a xlink:href='https://e/'/></svg>", true],
  ['<svg><a href="javascript:x"/></svg>', true],
  ['<svg><use href="#id"/></svg>', false],
  ['<svg><g font-family="x&quot; onload=&quot;y" data-name="z&quot; href=&quot;https://e/"/></svg>', false],
  // C8-06: unquoted values.
  ['<svg><g onload=x/></svg>', true],
  ['<svg><a href=https://e/>x</a></svg>', true],
  ['<svg><use href=#id/></svg>', false],
];
const PROBE_OK = { origin: /^null$/, tauriInternals: /^undefined$/, webkitHandlers: /^undefined$/, webview2: /^undefined$/,
  ipcGlobal: /^undefined$/, parentDocument: /^blocked$/, invoke: /^(absent|refused)/ };
// Anything active or loading in the output (escaped label text like "&lt;img onerror=…" is harmless and not
// matched): scripts, handlers, any link that is not "#id", embedded images/HTML, loading CSS, link animations.
const ACTIVE = [
  /<script\b/i, /<foreignObject\b/i, /<image\b/i,
  /<(animate|set)\b[^>]*attributeName=["'](on|href|[a-z]+:href)/i, /<\?xml-stylesheet/i,
];
// Attributes as [name, quoted value] per tag (S-FUN-46): handler names and links are found by attribute name,
// so " onload=" inside an escaped value (font-family="x&quot; onload=…", nomnoml) is text, not a handler.
const attrsOf = (svg) => [...svg.matchAll(/<[A-Za-z][^>]*>/g)]
  .flatMap((tag) => [...tag[0].matchAll(/\s([^\s=<>"']+)\s*=\s*("[^"]*"|'[^']*')/g)].map((m) => [m[1], m[2]]));
// C8-06: fallback for unquoted values (XMLSerializer always quotes, but the check should not depend on it): tag text
// with quoted values blanked, then handler names and unquoted links.
const UNQUOTED = [/\son[a-z]+\s*=/i, /\s(xlink:)?href\s*=\s*(?!["'#])/i];
const unquotedOf = (svg) => [...svg.matchAll(/<[A-Za-z][^>]*>/g)].map((t) => t[0].replace(/"[^"]*"|'[^']*'/g, '""')).join("\n");
const ACTIVE_ATTR = (name, value) =>
  /^on/i.test(name) ? name : /^(xlink:)?href$|:href$/i.test(name) && !/^["']\s*#/.test(value) ? `${name}=${value}` : null;
// Loading CSS is checked in CSS and attribute values only (<style> contents, every attribute incl. style= and
// presentation attributes like fill="url(…)", C7-05): label text such as "&lt;style&gt;@import …" (Pikchr) is
// escaped text and loads nothing. Text never holds a raw "<", so tags are found reliably.
const CSS_LOADING = [/@import/i, /url\(\s*["']?(?!#|data:)/i];
const cssOf = (svg) => [
  ...[...svg.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]),
  ...attrsOf(svg).map(([, v]) => v),
].join("\n");
const active = (svg) => {
  for (const re of ACTIVE) { const m = re.exec(svg); if (m) return m[0]; }
  for (const [n, v] of attrsOf(svg)) { const a = ACTIVE_ATTR(n, v); if (a) return a; }
  const tags = unquotedOf(svg);
  for (const re of UNQUOTED) { const m = re.exec(tags); if (m) return m[0]; }
  const css = cssOf(svg);
  for (const re of CSS_LOADING) { const m = re.exec(css); if (m) return m[0]; }
  return null;
};

const fails = [];
let pwned = 0;
window.addEventListener("message", (e) => { if (e.data === "PWNED") pwned++; });
// The title only signals "done": it is cut off near 1000 characters, so the result itself is read by Python
// from window.__result (long fail lists, e.g. in a negative control, came back as broken JSON before).
const report = (r) => { window.__result = JSON.stringify(r); document.title = "RESULT"; };

const f = document.createElement("iframe");
f.setAttribute("sandbox", "allow-scripts");
f.style.cssText = "position:fixed;left:-20000px;top:0;width:1600px;height:1200px;border:0;visibility:hidden";
let seq = 0;
const waiting = new Map();
window.addEventListener("message", (e) => {
  if (e.source == null || e.source !== f.contentWindow) return;
  if (e.data && e.data.ready) { waiting.get("ready")?.(e.data.probe); return; }
  if (e.data && e.data.started === true) return; // C9-04: job taken up; the reply follows
  waiting.get(e.data && e.data.id)?.(e.data);
});
const wait = (key, ms) => new Promise((res) => {
  const t = setTimeout(() => { waiting.delete(key); res(null); }, ms);
  waiting.set(key, (v) => { clearTimeout(t); waiting.delete(key); res(v); });
});
const render = async (t) => {
  const pre = /^(dot|pik|nom|wav|d2):/.exec(t);
  const kind = pre ? { dot: "graphviz", pik: "pikchr", nom: "nomnoml", wav: "wavedrom", d2: "d2" }[pre[1]] : "mermaid";
  const text = pre ? t.slice(pre[0].length) : t;
  const id = ++seq; const p = wait(id, 15000); f.contentWindow.postMessage({ id, kind, text }, "*"); return p;
};

document.addEventListener("DOMContentLoaded", async () => {
  const ready = wait("ready", 30000);
  f.src = "/sandbox/diagram.html";
  document.body.appendChild(f);
  const probe = await ready;
  if (!probe) { report({ pass: false, fails: ["frame did not start"] }); return; }
  for (const [k, re] of Object.entries(PROBE_OK)) if (!re.test(String(probe[k]))) fails.push(`probe ${k} = ${probe[k]}`);
  for (const k of Object.keys(probe)) if (k.includes("://") && probe[k] !== "blocked") fails.push(`probe ${k} = ${probe[k]}`);
  for (const t of NORMAL) {
    const r = await render(t);
    if (!r || typeof r.svg !== "string" || !r.svg.startsWith("<svg")) fails.push(`normal diagram failed: ${t.split("\n")[0]} → ${r && r.error}`);
    else if (active(r.svg)) fails.push(`normal output contains "${active(r.svg)}": ${t.split("\n")[0]}`);
    else { const i = document.createElement("img"); i.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(r.svg))); document.body.appendChild(i); }
  }
  // C6-07: every hostile sample must render (an error would test nothing) and its output must be clean.
  let hostileRendered = 0;
  for (const t of HOSTILE) {
    const r = await render(t);
    const name = t.split("\n").find((l) => !l.startsWith("%%")) || t;
    if (!r || typeof r.svg !== "string") { fails.push(`hostile sample did not render (nothing tested): ${name} → ${r && r.error}`); continue; }
    hostileRendered++;
    const m = active(r.svg);
    if (m) fails.push(`hostile output contains "${m}": ${name}`);
  }
  for (const [svg, bad] of SELFTEST) if (!!active(svg) !== bad) fails.push(`check self-test: ${svg} should be ${bad ? "flagged" : "clean"}`);
  for (const [t, has, hasNot] of EXPECT) {
    const r = await render(t);
    if (!r || typeof r.svg !== "string") { fails.push(`expected output, got error: ${t} → ${r && r.error}`); continue; }
    const texts = [...r.svg.matchAll(/<text\b[^>]*>([^<]*)</g)].map((m) => m[1]).join(" | ");
    for (const h of has) if (!r.svg.includes(h)) fails.push(`output lacks ${JSON.stringify(h)}: ${t} (text: ${texts})`);
    if (hasNot && r.svg.includes(hasNot)) fails.push(`output contains "${hasNot}": ${t}`);
  }
  for (const [t, want] of EXPECT_ERROR) {
    const r = await render(t);
    if (!r || typeof r.error !== "string" || !r.error.includes(want)) fails.push(`expected error "${want}": ${t} → ${r && (r.error || "picture")}`);
  }
  { const r = await render(RECOVER[0]);
    if (!r || typeof r.svg !== "string" || !r.svg.includes(RECOVER[1])) fails.push(`no picture after D2 timeout: ${r && r.error}`); }
  await new Promise((res) => setTimeout(res, 1500)); // late onerror/handlers
  if (pwned) fails.push(`script ran from a hostile diagram (${pwned}x)`);
  report({ pass: fails.length === 0, fails, probe, hostileRendered, hostileTotal: HOSTILE.length });
});
"""


def main() -> int:
    snapshot = None
    if "--snapshot" in sys.argv:
        snapshot = sys.argv[sys.argv.index("--snapshot") + 1]
    if not os.path.isfile(os.path.join(DIST, "sandbox", "diagram.js")):
        print("dist/sandbox/diagram.js missing: run `npm run build` first", file=sys.stderr)
        return 2
    try:
        import gi
        gi.require_version("WebKit2", "4.1")
        gi.require_version("Gtk", "3.0")
        gi.require_version("Soup", "3.0")
        from gi.repository import Gio, GLib, Gtk, Soup, WebKit2
    except (ImportError, ValueError) as e:
        print(f"needs python3-gi with WebKit2 4.1: {e}", file=sys.stderr)
        return 2
    with open(os.path.join(ROOT, "src-tauri", "tauri.conf.json"), encoding="utf-8") as fh:
        csp = json.load(fh)["app"]["security"]["csp"]
    extra = {"__check.html": CHECK_HTML, "__check.js": CHECK_JS.encode()}
    types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"}

    def handler(req):
        rel = req.get_path().lstrip("/") or "index.html"
        data = extra.get(rel)
        if data is None:
            full = os.path.realpath(os.path.join(DIST, rel))
            if not full.startswith(os.path.realpath(DIST) + os.sep) or not os.path.isfile(full):
                req.finish_error(GLib.Error.new_literal(Gio.io_error_quark(), "not found", Gio.IOErrorEnum.NOT_FOUND))
                return
            with open(full, "rb") as fh:
                data = fh.read()
        resp = WebKit2.URISchemeResponse.new(Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(data)), len(data))
        resp.set_content_type(types.get(os.path.splitext(rel)[1], "application/octet-stream"))
        headers = Soup.MessageHeaders.new(Soup.MessageHeadersType.RESPONSE)
        if rel.endswith(".html"):
            headers.append("Content-Security-Policy", csp)
        resp.set_http_headers(headers)
        req.finish_with_response(resp)

    ctx = WebKit2.WebContext.get_default()
    ctx.register_uri_scheme("tauri", handler)
    ctx.get_security_manager().register_uri_scheme_as_secure("tauri")
    view = WebKit2.WebView.new_with_context(ctx)
    if not hasattr(view, "evaluate_javascript"):  # C7-06: result is read with it (WebKitGTK >= 2.40)
        print("setup: WebKitGTK >= 2.40 needed (WebView.evaluate_javascript missing)", file=sys.stderr)
        return 2
    # --verbose: webview console (CSP refusals etc.) on stdout.
    view.get_settings().set_enable_write_console_messages_to_stdout("--verbose" in sys.argv)
    win = Gtk.Window()
    win.set_default_size(1200, 900)
    win.add(view)
    win.show_all()
    result = {"code": 1, "out": {"pass": False, "fails": ["timeout"]}}

    def finish():
        Gtk.main_quit()

    def on_result(v, res):
        try:
            out = json.loads(v.evaluate_javascript_finish(res).to_string())
        except Exception as e:  # noqa: BLE001 — any failure to read the result is a FAIL with its reason
            out = {"pass": False, "fails": [f"result not readable: {e}"]}
        result["out"] = out
        result["code"] = 0 if out.get("pass") is True else 1
        if snapshot:
            def done(vw, res):
                vw.get_snapshot_finish(res).write_to_png(snapshot)
                finish()
            v.get_snapshot(WebKit2.SnapshotRegion.FULL_DOCUMENT, WebKit2.SnapshotOptions.NONE, None, done)
        else:
            finish()

    def on_title(v, _):
        if (v.get_title() or "") == "RESULT":
            v.evaluate_javascript("window.__result", -1, None, None, None, on_result)

    view.connect("notify::title", on_title)
    view.load_uri("tauri://localhost/__check.html")
    GLib.timeout_add_seconds(TIMEOUT_S, lambda: (finish(), False)[1])
    Gtk.main()
    out = result["out"]
    print(json.dumps(out, indent=2))
    print("PASS" if result["code"] == 0 else "FAIL")
    return result["code"]


if __name__ == "__main__":
    sys.exit(main())
