// S-FUN-43/44/45/46/47/49: text diagrams (Mermaid, Graphviz, Pikchr, nomnoml, WaveDrom, D2) rendered in a sandboxed frame (S-FUN-26). The frame has an opaque origin
// (sandbox="allow-scripts", no allow-same-origin), its own CSP without network/IPC, and only postMessage.
// The returned SVG is shown through <img> (data: URL), like any other SVG picture.

export type DiagramKind = "mermaid" | "graphviz" | "pikchr" | "nomnoml" | "wavedrom" | "d2";
/** Diagram language of a picture item by extension, or null. */
export function diagramKind(p: string): DiagramKind | null {
  if (/\.mmd$/i.test(p)) return "mermaid";
  if (/\.(dot|gv)$/i.test(p)) return "graphviz";
  if (/\.(pikchr|pic)$/i.test(p)) return "pikchr";
  if (/\.nomnoml$/i.test(p)) return "nomnoml";
  if (/\.(wavedrom|wavejson)$/i.test(p)) return "wavedrom";
  if (/\.d2$/i.test(p)) return "d2";
  return null;
}
export const isDiagram = (p: string) => diagramKind(p) !== null;

export const FRAME_URL = "/sandbox/diagram.html";
export const FRAME_SANDBOX = "allow-scripts"; // never add allow-same-origin (T-HARD-01)
// RENDER_MS: one render, from the frame's "started" message (C9-04). QUEUE_MS: longest wait for that message; the
// running render's own timer restarts a hung frame long before, so this only catches a frame that stopped answering.
const START_MS = 20000, RENDER_MS = 10000, QUEUE_MS = 120000;
export const MAX_SVG = 10 * 1024 * 1024;
const CACHE_ITEMS = 50, CACHE_CHARS = 20 * 1024 * 1024;

/** Validate a render reply from the frame (C5-14): only an SVG string within the size limit, or an error text. */
export function checkReply(d: unknown): { svg: string } | { error: string } {
  const r = d as { svg?: unknown; error?: unknown } | null;
  if (typeof r?.svg === "string" && r.svg.startsWith("<svg") && r.svg.length <= MAX_SVG) return { svg: r.svg };
  return { error: typeof r?.error === "string" ? r.error : "invalid diagram output" };
}

type Timer = ReturnType<typeof setTimeout>;
type Pending = { resolve: (svg: string) => void; reject: (e: Error) => void; timer: Timer; arm: (ms: number) => Timer };
let frame: HTMLIFrameElement | null = null;
let listener: ((e: MessageEvent) => void) | null = null;
let ready: Promise<HTMLIFrameElement> | null = null;
let seq = 0;
const pending = new Map<number, Pending>();
const cache = new Map<string, string>(); // diagram text → svg (most recent last)
let cacheChars = 0;

/** Spike: what the sandboxed frame could reach (shown in the preview). */
export let sandboxProbe: Record<string, string> | null = null;
const probeListeners = new Set<(p: Record<string, string>) => void>();
export function onProbe(f: (p: Record<string, string>) => void): () => void {
  if (sandboxProbe) f(sandboxProbe);
  probeListeners.add(f);
  return () => probeListeners.delete(f);
}

/** Drop the frame and its listener; the next render starts a fresh one (C5-01, C5-03). */
function reset(why: string) {
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(why)); }
  pending.clear();
  if (listener) window.removeEventListener("message", listener);
  listener = null;
  frame?.remove();
  frame = null; ready = null;
}

function start(): Promise<HTMLIFrameElement> {
  if (ready) return ready;
  const p = new Promise<HTMLIFrameElement>((resolve, reject) => {
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", FRAME_SANDBOX);
    f.className = "diagram-sandbox";
    f.title = "Diagram renderer";
    f.tabIndex = -1;
    f.setAttribute("aria-hidden", "true");
    const timer = setTimeout(() => { reset("diagram renderer did not start"); reject(new Error("diagram renderer did not start")); }, START_MS);
    const onMsg = (e: MessageEvent) => {
      if (e.source == null || e.source !== f.contentWindow) return;
      const d = e.data as { ready?: unknown; probe?: unknown; id?: unknown };
      if (d?.ready === true) {
        clearTimeout(timer);
        if (d.probe && typeof d.probe === "object") {
          sandboxProbe = Object.fromEntries(Object.entries(d.probe).map(([k, v]) => [k, String(v)]));
          for (const l of probeListeners) l(sandboxProbe);
        }
        resolve(f);
        return;
      }
      if (typeof d?.id !== "number") return;
      const pend = pending.get(d.id);
      if (!pend) return;
      if ((d as { started?: unknown }).started === true) { clearTimeout(pend.timer); pend.timer = pend.arm(RENDER_MS); return; }
      pending.delete(d.id); clearTimeout(pend.timer);
      const r = checkReply(e.data);
      if ("svg" in r) pend.resolve(r.svg); else pend.reject(new Error(r.error));
    };
    listener = onMsg;
    window.addEventListener("message", onMsg);
    f.src = FRAME_URL;
    frame = f;
    document.body.appendChild(f);
  });
  ready = p;
  return p;
}

function remember(text: string, svg: string) {
  cache.set(text, svg);
  cacheChars += text.length + svg.length;
  // C5-07: bounded by count and by total size.
  while (cache.size > CACHE_ITEMS || (cacheChars > CACHE_CHARS && cache.size > 1)) {
    const [k, v] = cache.entries().next().value as [string, string];
    cache.delete(k);
    cacheChars -= k.length + v.length;
  }
}

/** true when this diagram is already rendered (no feedback needed). */
export const isRendered = (kind: DiagramKind, text: string) => cache.has(kind + "\n" + text);

/** Render diagram text to an SVG string (cached by kind + text). Rejects with the renderer's error message. */
export async function renderDiagram(kind: DiagramKind, text: string): Promise<string> {
  const key = kind + "\n" + text;
  const hit = cache.get(key);
  if (hit !== undefined) { cache.delete(key); cache.set(key, hit); return hit; }
  const f = await start();
  const id = ++seq;
  const svg = await new Promise<string>((resolve, reject) => {
    const arm = (ms: number) => setTimeout(() => {
      pending.delete(id);
      // C5-01: the frame renders one diagram at a time; a hanging one would block all later ones → restart.
      if (frame === f) reset("diagram renderer restarted");
      reject(new Error("diagram took too long (renderer restarted)"));
    }, ms);
    // Queued until the frame says "started" (C9-04); then RENDER_MS for the render itself.
    pending.set(id, { resolve, reject, timer: arm(QUEUE_MS), arm });
    // "*": an opaque origin cannot be named; the text is not secret (it is the diagram source).
    f.contentWindow?.postMessage({ id, kind, text }, "*");
  });
  if (!cache.has(key)) remember(key, svg);
  return svg;
}
