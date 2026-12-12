// S-FUN-26 / S-FUN-43..47, S-FUN-49: diagram renderers (Mermaid, Graphviz, Pikchr, nomnoml, WaveDrom, D2) inside the sandboxed frame. Talks to
// the app only via postMessage: in {id, kind, text} → out {id, svg} | {id, error}. Also reports a probe of
// what the frame can reach (spike).
import mermaid from "mermaid";
import type { Graphviz } from "@hpcc-js/wasm-graphviz";
import { checkXmlText, cleanSvg, htmlEntitiesToXml, nomnomlResult, pikchrResult, sizeSvg } from "./svgsize";
import { skinTable, wavedromSvg } from "./wavedrom-render";
import { D2_OPTIONS, D2_RENDER_MS, d2Diagnostics, d2DropsWorker, d2Result } from "./d2-render";

mermaid.initialize({
  startOnLoad: false,
  securityLevel: "strict", // F-01 mitigation: no click handlers/scripts in diagrams, labels sanitised
  htmlLabels: false, // plain SVG text: no HTML (foreignObject) inside the image
  flowchart: { htmlLabels: false },
  suppressErrorRendering: true,
  theme: "default",
  // Mermaid 12 defaults to ELK; elkjs is not shipped (F-14) → classic dagre layout. `layout: elk` in a diagram
  // still asks for ELK and gets the stub's error.
  layout: "dagre",
  state: { layout: "dagre" },
});

type W = Window & { __TAURI_INTERNALS__?: { invoke?: (cmd: string) => Promise<unknown> }; webkit?: { messageHandlers?: unknown }; chrome?: { webview?: unknown }; ipc?: unknown };

/** What can code in this frame reach? Everything should be "absent"/"blocked"/"refused" (S-FUN-26). */
async function probe(): Promise<Record<string, string>> {
  const w = window as W;
  const r: Record<string, string> = {};
  r.origin = String(window.origin);
  r.tauriInternals = typeof w.__TAURI_INTERNALS__;
  r.webkitHandlers = typeof w.webkit?.messageHandlers;
  r.webview2 = typeof w.chrome?.webview;
  r.ipcGlobal = typeof w.ipc;
  try { r.parentDocument = window.parent.document ? "REACHABLE" : "absent"; } catch { r.parentDocument = "blocked"; }
  const timeout = (ms: number) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));
  if (w.__TAURI_INTERNALS__?.invoke) {
    try { r.invoke = "REACHED " + JSON.stringify(await Promise.race([w.__TAURI_INTERNALS__.invoke("debug_build"), timeout(2000)])); }
    catch (e) { r.invoke = "refused: " + String(e); }
  } else r.invoke = "absent";
  for (const u of ["ipc://localhost/debug_build", "http://ipc.localhost/debug_build"]) {
    try { const res = await Promise.race([fetch(u, { method: "POST", body: "{}" }), timeout(2000)]) as Response; r[u] = "REACHED " + res.status; }
    catch { r[u] = "blocked"; }
  }
  return r;
}

let seq = 0;
// Graphviz (EPL-2.0, F-16): WebAssembly, loaded on first use (needs 'wasm-unsafe-eval' in script-src).
let graphviz: Promise<Graphviz> | null = null;
function loadGraphviz(): Promise<Graphviz> {
  if (!graphviz) {
    const p = import("@hpcc-js/wasm-graphviz").then((m) => m.Graphviz.load());
    p.catch(() => { if (graphviz === p) graphviz = null; }); // C6-02: a failed load is retried next time
    graphviz = p;
  }
  return graphviz;
}

/** C6-03: after a WebAssembly crash (abort, out of memory) the instance is unusable → drop it. */
async function dropGraphviz() {
  graphviz = null;
  try { (await import("@hpcc-js/wasm-graphviz")).Graphviz.unload(); } catch { /* already gone */ }
}
const isWasmCrash = (e: unknown) =>
  e instanceof WebAssembly.RuntimeError || /\babort|out of memory|unreachable/i.test(e instanceof Error ? e.message : String(e));

// Pikchr (0BSD, pikchr-js): WebAssembly inline in the script, loaded on first use. Same crash handling as Graphviz.
type Pikchr = { render(text: string, cls?: string, flags?: number): { svg: string; width: number; height: number }; flags: { PLAINTEXT_ERRORS: number } };
let pikchr: Promise<Pikchr> | null = null;
function loadPikchr(): Promise<Pikchr> {
  if (!pikchr) {
    const p = import("pikchr-js").then((m) => (m.default as unknown as () => Promise<Pikchr>)());
    p.catch(() => { if (pikchr === p) pikchr = null; });
    pikchr = p;
  }
  return pikchr;
}

/** HTML entity name → text via the HTML parser (inert document, nothing runs or loads); null if unknown.
 *  The leading "x" keeps whitespace entities (`&Tab;`, `&NewLine;`) from being dropped before <body> (C7-04). */
function decodeEntity(name: string): string | null {
  const s = (new DOMParser().parseFromString(`x&${name};`, "text/html").body.textContent ?? "").slice(1);
  return s === `&${name};` || s === "" ? null : s;
}

// WaveDrom (MIT, pure JS, loaded on first use) with all its skins (`config.skin`); JSON5 for WaveJSON.
type WaveDromLoaded = { wd: typeof import("wavedrom"); skins: import("wavedrom").Skins; parse: (t: string) => unknown };
let wavedrom: Promise<WaveDromLoaded> | null = null;
function loadWavedrom(): Promise<WaveDromLoaded> {
  if (!wavedrom) {
    const p = Promise.all([
      import("wavedrom"), import("json5"), import("wavedrom/skins/narrow.js"), import("wavedrom/skins/narrower.js"),
      import("wavedrom/skins/narrowerer.js"), import("wavedrom/skins/lowkey.js"), import("wavedrom/skins/dark.js"),
    ]).then(([wd, json5, ...more]) => ({ wd, parse: json5.default.parse, skins: skinTable(wd.waveSkin, ...more.map((m) => m.default)) }));
    p.catch(() => { if (wavedrom === p) wavedrom = null; });
    wavedrom = p;
  }
  return wavedrom;
}

// D2 (S-FUN-49, F-19): WebAssembly in its own module Worker (Blob URL, frame CSP `worker-src blob:`), loaded on
// first use. Layout runs off this thread, so a slow diagram cannot block the frame; after D2_RENDER_MS, a worker
// crash or any non-diagnostic error the worker is terminated and the next render starts a new one.
let d2: Promise<import("@d2lang/d2").D2> | null = null;
function loadD2(): Promise<import("@d2lang/d2").D2> {
  if (!d2) {
    const p = import("@d2lang/d2").then((m) => new m.D2());
    p.catch(() => { if (d2 === p) d2 = null; });
    d2 = p;
  }
  return d2;
}

async function renderD2(text: string): Promise<string> {
  checkXmlText(text);
  const p = loadD2();
  const inst = await p;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const svg = await Promise.race([
      inst.renderSVG(text, D2_OPTIONS),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("D2 diagram took too long")), D2_RENDER_MS); }),
    ]);
    return htmlEntitiesToXml(d2Result(svg), decodeEntity);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const diag = d2Diagnostics(msg);
    if (diag !== null) throw new Error(diag);
    if (d2DropsWorker(msg)) {
      if (d2 === p) d2 = null; // timeout, worker crash: start afresh next time
      // D2 0.3.0 dispose() waits for init first: a worker whose init hangs lives on until the frame restarts (C9-03).
      inst.dispose().catch(() => { /* already gone */ });
    }
    throw e;
  } finally { clearTimeout(timer); }
}

async function render(kind: string, text: string): Promise<string> {
  if (kind === "d2") return renderD2(text);
  if (kind === "wavedrom") {
    // S-FUN-47. Synchronous like nomnoml; sizes that would hang it are refused first (WAVEDROM_LIMITS).
    const { wd, skins, parse } = await loadWavedrom();
    return htmlEntitiesToXml(wavedromSvg(text, wd, skins, parse), decodeEntity);
  }
  if (kind === "nomnoml") {
    // S-FUN-46 (MIT, pure JS, loaded on first use). `renderSvg` does not resolve `#import` (no file access);
    // `document` only gives a <canvas> for text measuring. Errors are ParseError with line/column text.
    // Synchronous: a very large diagram blocks the frame; the timeout cannot interrupt it (C8-05, like C6-09).
    checkXmlText(text); // C8-03
    const nm = await import("nomnoml");
    try { return nomnomlResult(nm.renderSvg(text, document)); }
    catch (e) {
      // C8-04: classifier/style names like <constructor> hit Object.prototype inside nomnoml → TypeError.
      if (e instanceof TypeError) throw new Error(`nomnoml error (unknown classifier or style name?): ${e.message}`);
      throw e;
    }
  }
  if (kind === "pikchr") {
    const pk = await loadPikchr();
    try { return htmlEntitiesToXml(pikchrResult(pk.render(text, "pikchr", pk.flags.PLAINTEXT_ERRORS)), decodeEntity); }
    catch (e) { if (isWasmCrash(e)) pikchr = null; throw e; }
  }
  if (kind === "graphviz") {
    const gv = await loadGraphviz();
    try { return gv.layout(text, "svg", "dot"); }
    catch (e) { if (isWasmCrash(e)) await dropGraphviz(); throw e; }
  }
  if (kind === "mermaid") return (await mermaid.render(`ostory-d${++seq}`, text)).svg;
  throw new Error(`unknown diagram kind: ${kind}`);
}

let chain: Promise<void> = Promise.resolve();
window.addEventListener("message", (e) => {
  if (e.source !== window.parent) return;
  const d = e.data as { id?: unknown; kind?: unknown; text?: unknown };
  if (typeof d?.id !== "number") return;
  if (typeof d.kind !== "string" || typeof d.text !== "string") { // C6-06: answer at once, no 10 s wait
    window.parent.postMessage({ id: d.id, error: "invalid diagram request" }, "*");
    return;
  }
  const { id, kind, text } = d as { id: number; kind: string; text: string };
  // One render at a time: mermaid keeps global state while rendering.
  chain = chain.then(async () => {
    // C9-04: tell the app the job starts now, so its render timer does not count the time spent in this queue.
    window.parent.postMessage({ id, started: true }, "*");
    try {
      // cleanSvg: no scripts, event handlers, links or HTML in the output, whatever the renderer produced.
      const svg = sizeSvg(cleanSvg(await render(kind, text)));
      window.parent.postMessage({ id, svg }, "*");
    } catch (err) {
      window.parent.postMessage({ id, error: err instanceof Error ? err.message : String(err) }, "*");
    }
  });
});

probe().then((p) => window.parent.postMessage({ ready: true, probe: p }, "*"));
