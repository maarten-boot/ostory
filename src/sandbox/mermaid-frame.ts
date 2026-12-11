// S-FUN-26 / S-FUN-43: Mermaid renderer inside the sandboxed frame. Talks to the app only via postMessage:
// in {id, text} → out {id, svg} | {id, error}. Also reports a probe of what the frame can reach (spike).
import mermaid from "mermaid";
import { sizeSvg } from "./svgsize";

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
let chain: Promise<void> = Promise.resolve();
window.addEventListener("message", (e) => {
  if (e.source !== window.parent) return;
  const d = e.data as { id?: unknown; text?: unknown };
  if (typeof d?.id !== "number" || typeof d.text !== "string") return;
  const { id, text } = d as { id: number; text: string };
  // One render at a time: mermaid keeps global state while rendering.
  chain = chain.then(async () => {
    try {
      const { svg } = await mermaid.render(`ostory-d${++seq}`, text);
      window.parent.postMessage({ id, svg: sizeSvg(svg) }, "*");
    } catch (err) {
      window.parent.postMessage({ id, error: err instanceof Error ? err.message : String(err) }, "*");
    }
  });
});

probe().then((p) => window.parent.postMessage({ ready: true, probe: p }, "*"));
