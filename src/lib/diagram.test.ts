// T-PIC-22 (C9-04): app-side render timer starts when the frame reports "started", not when the job is queued.
// No DOM here: the iframe, window and document are small stubs; timers are fake.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Msg = { id?: number; kind?: string; text?: string };
let onMessage: ((e: { source: unknown; data: unknown }) => void) | null;
let posted: Msg[];
let removed: number;
const contentWindow = { postMessage: (m: Msg) => { posted.push(m); } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  onMessage = null; posted = []; removed = 0;
  vi.stubGlobal("window", {
    addEventListener: (_: string, f: typeof onMessage) => { onMessage = f; },
    removeEventListener: () => { onMessage = null; },
  });
  vi.stubGlobal("document", {
    createElement: () => ({ setAttribute() {}, remove() { removed++; }, contentWindow }),
    body: { appendChild() {} },
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const send = (data: unknown) => onMessage?.({ source: contentWindow, data });

async function boot() {
  const m = await import("./diagram");
  return m;
}

describe("renderDiagram timers (C9-04)", () => {
  it("a job waiting in the frame queue does not time out after 10 s", async () => {
    const { renderDiagram } = await boot();
    const a = renderDiagram("d2", "a");
    const b = renderDiagram("d2", "b");
    send({ ready: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(posted.map((p) => p.text)).toEqual(["a", "b"]);
    const [ia, ib] = posted.map((p) => p.id);
    send({ id: ia, started: true });
    await vi.advanceTimersByTimeAsync(9000);
    send({ id: ia, svg: "<svg>a</svg>" });
    send({ id: ib, started: true });
    await vi.advanceTimersByTimeAsync(9000); // b: 18 s after posting, 9 s after its start
    send({ id: ib, svg: "<svg>b</svg>" });
    await expect(a).resolves.toBe("<svg>a</svg>");
    await expect(b).resolves.toBe("<svg>b</svg>");
    expect(removed).toBe(0);
  });
  it("a started job that takes longer than 10 s restarts the frame", async () => {
    const { renderDiagram } = await boot();
    const a = renderDiagram("graphviz", "x");
    const caught = a.catch((e: Error) => e.message);
    send({ ready: true });
    await vi.advanceTimersByTimeAsync(0);
    send({ id: posted[0].id, started: true });
    await vi.advanceTimersByTimeAsync(10001);
    expect(await caught).toBe("diagram took too long (renderer restarted)");
    expect(removed).toBe(1);
  });
  it("a job never started gives up after the queue limit", async () => {
    const { renderDiagram } = await boot();
    const caught = renderDiagram("mermaid", "y").catch((e: Error) => e.message);
    send({ ready: true });
    await vi.advanceTimersByTimeAsync(119000);
    expect(removed).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await caught).toBe("diagram took too long (renderer restarted)");
    expect(removed).toBe(1);
  });
});
