// S-FUN-43: text diagrams (Mermaid) rendered in a sandboxed frame (S-FUN-26). The frame has an opaque origin
// (sandbox="allow-scripts", no allow-same-origin), its own CSP without network/IPC, and only postMessage.
// The returned SVG is shown through <img> (data: URL), like any other SVG picture.

export const isMermaid = (p: string) => /\.mmd$/i.test(p);

const FRAME_URL = "/sandbox/mermaid.html";
const START_MS = 20000, RENDER_MS = 10000, MAX_SVG = 10 * 1024 * 1024, CACHE = 50;

type Pending = { resolve: (svg: string) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };
let frame: HTMLIFrameElement | null = null;
let ready: Promise<HTMLIFrameElement> | null = null;
let seq = 0;
const pending = new Map<number, Pending>();
const cache = new Map<string, string>(); // diagram text → svg (most recent last)

/** Spike: what the sandboxed frame could reach (shown in the preview). */
export let sandboxProbe: Record<string, string> | null = null;
const probeListeners = new Set<(p: Record<string, string>) => void>();
export function onProbe(f: (p: Record<string, string>) => void): () => void {
  if (sandboxProbe) f(sandboxProbe);
  probeListeners.add(f);
  return () => probeListeners.delete(f);
}

function reset(why: string) {
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(why)); }
  pending.clear();
  frame?.remove();
  frame = null; ready = null;
}

function start(): Promise<HTMLIFrameElement> {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", "allow-scripts");
    f.className = "diagram-sandbox";
    f.title = "Diagram renderer";
    f.tabIndex = -1;
    f.setAttribute("aria-hidden", "true");
    const timer = setTimeout(() => { reset("diagram renderer did not start"); reject(new Error("diagram renderer did not start")); }, START_MS);
    const onMsg = (e: MessageEvent) => {
      if (e.source !== f.contentWindow) return;
      const d = e.data as { ready?: unknown; probe?: unknown; id?: unknown; svg?: unknown; error?: unknown };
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
      const p = pending.get(d.id);
      if (!p) return;
      pending.delete(d.id); clearTimeout(p.timer);
      if (typeof d.svg === "string" && d.svg.startsWith("<svg") && d.svg.length <= MAX_SVG) p.resolve(d.svg);
      else p.reject(new Error(typeof d.error === "string" ? d.error : "invalid diagram output"));
    };
    window.addEventListener("message", onMsg);
    f.src = FRAME_URL;
    frame = f;
    document.body.appendChild(f);
  });
  return ready;
}

/** Render Mermaid text to an SVG string (cached by text). Rejects with Mermaid's error message. */
export async function renderMermaid(text: string): Promise<string> {
  const hit = cache.get(text);
  if (hit !== undefined) { cache.delete(text); cache.set(text, hit); return hit; }
  const f = await start();
  const id = ++seq;
  const svg = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("diagram took too long")); }, RENDER_MS);
    pending.set(id, { resolve, reject, timer });
    // "*": an opaque origin cannot be named; the text is not secret (it is the diagram source).
    f.contentWindow?.postMessage({ id, text }, "*");
  });
  cache.set(text, svg);
  if (cache.size > CACHE) cache.delete(cache.keys().next().value as string);
  return svg;
}
