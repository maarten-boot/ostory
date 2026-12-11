#!/usr/bin/env python3
"""T-PIC-09 / T-HARD-03 (S-FUN-26, S-FUN-43): diagram sandbox check in a real WebKitGTK webview (Linux).

Serves dist/ through a `tauri://` scheme with the production CSP from src-tauri/tauri.conf.json as a header
(like the app on Linux), opens the sandbox frame the way src/lib/diagram.ts does, and checks:
  - the frame starts and its probe reaches nothing (no Tauri globals, no IPC, no parent document);
  - normal diagrams (Mermaid, Graphviz) render to <svg>;
  - hostile diagrams (HTML/script/event handlers/javascript: links, init directive asking for 'loose',
    Graphviz URL/href/image/stylesheet attributes, Mermaid themeCSS imports) all render and their output has
    nothing active or loading (scripts, handlers, non-#id links, images, HTML, CSS imports/external url(),
    link animations). The frame CSP already blocks inline script, so the output check is the real test;
    negative controls (sanitiser removed → FAIL) are manual runs (T-HARD-03).
    run no script and return no active content.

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
// Samples: Mermaid text, or "dot:" + Graphviz DOT text (S-FUN-44).
const NORMAL = [
  "graph TD\n A[Start] --> B{OK?}\n B -->|yes| C[Done]\n B -->|no| A",
  "sequenceDiagram\n Alice->>Bob: Hello\n Bob-->>Alice: Hi",
  "classDiagram\n class Animal {\n +String name\n +eat()\n }\n Animal <|-- Duck",
  // C5-21: long labels (text is measured in the frame without Mermaid's inline styles) — check the snapshot.
  "graph LR\n A[A rather long label with several words in it] --> B(Another fairly long node label: WWWWMMMM)\n B --> C{Is this decision text clipped or not?}",
  "dot:digraph G { rankdir=LR; a [label=\"Graphviz start\"]; b [shape=box, label=\"A longer box label here\"]; a -> b -> c; c -> a [label=\"back\"]; }",
  "dot:graph { node [shape=record]; s [label=\"{left|right}\"]; s -- t; }",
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
];
const PROBE_OK = { origin: /^null$/, tauriInternals: /^undefined$/, webkitHandlers: /^undefined$/, webview2: /^undefined$/,
  ipcGlobal: /^undefined$/, parentDocument: /^blocked$/, invoke: /^(absent|refused)/ };
// Anything active or loading in the output (escaped label text like "&lt;img onerror=…" is harmless and not
// matched): scripts, handlers, any link that is not "#id", embedded images/HTML, loading CSS, link animations.
const ACTIVE = [
  /<script\b/i, /<[^>]+\son[a-z]+\s*=/i, /<[^>]+\s(xlink:)?href\s*=\s*["'](?!#)/i, /<foreignObject\b/i, /<image\b/i,
  /@import/i, /url\(\s*["']?(?!#|data:)/i, /<(animate|set)\b[^>]*attributeName=["'](on|href|[a-z]+:href)/i, /<\?xml-stylesheet/i,
];
const active = (svg) => { for (const re of ACTIVE) { const m = re.exec(svg); if (m) return m[0]; } return null; };

const fails = [];
let pwned = 0;
window.addEventListener("message", (e) => { if (e.data === "PWNED") pwned++; });
const report = (s) => { document.title = s; };

const f = document.createElement("iframe");
f.setAttribute("sandbox", "allow-scripts");
f.style.cssText = "position:fixed;left:-20000px;top:0;width:1600px;height:1200px;border:0;visibility:hidden";
let seq = 0;
const waiting = new Map();
window.addEventListener("message", (e) => {
  if (e.source == null || e.source !== f.contentWindow) return;
  if (e.data && e.data.ready) { waiting.get("ready")?.(e.data.probe); return; }
  waiting.get(e.data && e.data.id)?.(e.data);
});
const wait = (key, ms) => new Promise((res) => {
  const t = setTimeout(() => { waiting.delete(key); res(null); }, ms);
  waiting.set(key, (v) => { clearTimeout(t); waiting.delete(key); res(v); });
});
const render = async (t) => {
  const kind = t.startsWith("dot:") ? "graphviz" : "mermaid", text = kind === "graphviz" ? t.slice(4) : t;
  const id = ++seq; const p = wait(id, 15000); f.contentWindow.postMessage({ id, kind, text }, "*"); return p;
};

document.addEventListener("DOMContentLoaded", async () => {
  const ready = wait("ready", 30000);
  f.src = "/sandbox/diagram.html";
  document.body.appendChild(f);
  const probe = await ready;
  if (!probe) { report("RESULT " + JSON.stringify({ pass: false, fails: ["frame did not start"] })); return; }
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
  await new Promise((res) => setTimeout(res, 1500)); // late onerror/handlers
  if (pwned) fails.push(`script ran from a hostile diagram (${pwned}x)`);
  report("RESULT " + JSON.stringify({ pass: fails.length === 0, fails, probe, hostileRendered, hostileTotal: HOSTILE.length }));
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
    # --verbose: webview console (CSP refusals etc.) on stdout.
    view.get_settings().set_enable_write_console_messages_to_stdout("--verbose" in sys.argv)
    win = Gtk.Window()
    win.set_default_size(1200, 900)
    win.add(view)
    win.show_all()
    result = {"code": 1, "out": {"pass": False, "fails": ["timeout"]}}

    def finish():
        Gtk.main_quit()

    def on_title(v, _):
        t = v.get_title() or ""
        if not t.startswith("RESULT "):
            return
        out = json.loads(t[len("RESULT "):])
        result["out"] = out
        result["code"] = 0 if out.get("pass") else 1
        if snapshot:
            def done(vw, res):
                vw.get_snapshot_finish(res).write_to_png(snapshot)
                finish()
            v.get_snapshot(WebKit2.SnapshotRegion.FULL_DOCUMENT, WebKit2.SnapshotOptions.NONE, None, done)
        else:
            finish()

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
