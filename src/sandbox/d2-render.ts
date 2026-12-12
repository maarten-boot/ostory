// S-FUN-49: D2 (@d2lang/d2, MPL-2.0; EPL elk-go inside the WASM, F-19). Parts without DOM or Worker, so unit tests
// can run them with the package's Node build. The frame runs the browser build: D2 starts its own module Worker
// from a Blob URL (frame CSP `worker-src blob:`; a Blob worker inherits the frame CSP, so no network either).

/** Frame-side limit for one D2 render (below the app's 10 s, so the frame need not be restarted). */
export const D2_RENDER_MS = 8000;

/** Options for every render: plain SVG of the root board, no animation through layers/scenarios/steps. */
export const D2_OPTIONS = { noXMLTag: true, animateInterval: 0 } as const;

/** D2 reports source errors as a JSON array of `{range, errmsg}` ("index:1:6: maps must be terminated with }").
 *  Returns the messages one per line, the file name "index" replaced by "line"; null if not such a list. */
export function d2Diagnostics(message: string): string | null {
  let list: unknown;
  try { list = JSON.parse(message); } catch { return null; }
  if (!Array.isArray(list) || !list.length || !list.every((d) => typeof (d as { errmsg?: unknown })?.errmsg === "string")) return null;
  return list.map((d) => (d as { errmsg: string }).errmsg.replace(/^index:(\d+):(\d+): /, "line $1, column $2: ")).join("\n");
}

/** Output check: an <svg> with at least one drawn element besides the background (no shapes → error). */
export function d2Result(svg: string): string {
  const at = svg.indexOf("<svg");
  if (at < 0) throw new Error("D2 gave no SVG");
  const out = svg.slice(at);
  if (!/<g[\s>/]/.test(out)) throw new Error("empty D2 diagram");
  return out;
}

/** D2's own refusals that come as plain text, not as the JSON list (layout object limit, dense graph, LaTeX size). */
const D2_LIMIT = /safe limit|too interconnected|exceeding limit/;

/** true when the D2 instance (and its worker) should be dropped after this error: timeout, worker crash, anything
 *  unknown. Source errors, our own output checks and D2's limit messages keep it, so the next edit needs no reload (C9-02). */
export function d2DropsWorker(message: string): boolean {
  if (d2Diagnostics(message) !== null) return false;
  if (/^(empty D2 diagram|D2 gave no SVG)$|^invalid character/.test(message)) return false;
  return !D2_LIMIT.test(message);
}
