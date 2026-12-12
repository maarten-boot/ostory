// T-HARD-01 (S-FUN-26, S-FUN-43): sandbox settings that must not silently change.
import { describe, expect, it } from "vitest";
import { checkReply, FRAME_SANDBOX, FRAME_URL, MAX_SVG } from "../lib/diagram";

const files = import.meta.glob<string>(["./diagram-frame.ts", "../../public/sandbox/diagram.html"], { query: "?raw", import: "default", eager: true });
const read = (p: string) => files[p] ?? "";

describe("T-HARD-01 diagram sandbox settings", () => {
  it("Mermaid: securityLevel strict, no HTML labels, dagre (no ELK)", () => {
    const src = read("./diagram-frame.ts");
    expect(src).toMatch(/securityLevel:\s*"strict"/);
    expect(src).toMatch(/^\s*htmlLabels:\s*false/m);
    expect(src).toMatch(/flowchart:\s*\{\s*htmlLabels:\s*false\s*\}/);
    expect(src).toMatch(/^\s*layout:\s*"dagre"/m);
    expect(src).toContain("e.source !== window.parent");
  });
  it("frame: sandbox without same-origin; own CSP without network", () => {
    expect(FRAME_SANDBOX).toBe("allow-scripts");
    expect(FRAME_URL).toBe("/sandbox/diagram.html");
    const html = read("../../public/sandbox/diagram.html");
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
    for (const d of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "img-src data:"]) expect(csp).toContain(d);
    expect(csp).not.toMatch(/script-src[^;]*('self'|'unsafe-inline'|'unsafe-eval'|\*)/);
    expect(csp).toMatch(/script-src[^;]*'wasm-unsafe-eval'/); // Graphviz WebAssembly (S-FUN-44)
    expect(/worker-src [^;]*/.exec(csp)?.[0]).toBe("worker-src blob:"); // D2 Worker only (S-FUN-49), never 'self'/*
    expect(html).toMatch(/<script src="diagram\.js"><\/script>/); // classic script, no module
  });
  it("replies: only <svg> within the size limit, else error text", () => {
    expect(checkReply({ id: 1, svg: "<svg/>" })).toEqual({ svg: "<svg/>" });
    expect(checkReply({ id: 1, svg: "<script>x</script>" })).toEqual({ error: "invalid diagram output" });
    expect(checkReply({ id: 1, svg: "<svg" + "x".repeat(MAX_SVG) })).toEqual({ error: "invalid diagram output" });
    expect(checkReply({ id: 1, svg: 5 })).toEqual({ error: "invalid diagram output" });
    expect(checkReply({ id: 1, error: "Parse error" })).toEqual({ error: "Parse error" });
    expect(checkReply(null)).toEqual({ error: "invalid diagram output" });
  });
});
