// @vitest-environment node
// T-PIC-20 (S-FUN-49): D2 helpers with the real @d2lang/d2 0.3.0 (Node build: worker_threads + WASM file).
import { afterAll, describe, expect, it } from "vitest";
import { D2 } from "@d2lang/d2";
import { D2_OPTIONS, d2Diagnostics, d2DropsWorker, d2Result } from "./d2-render";

const d2 = new D2();
afterAll(() => d2.dispose());
const run = async (src: string) => d2Result(await d2.renderSVG(src, D2_OPTIONS));
const fail = async (src: string) => {
  try { await run(src); } catch (e) { const m = (e as Error).message; return d2Diagnostics(m) ?? m; }
  throw new Error("expected an error");
};

describe("D2", () => {
  it("renders shapes, markdown and code as plain SVG (no foreignObject, no XML prolog)", async () => {
    const svg = await run("x -> y: hello\na: |md\n  # Title\n  **bold**\n|\nc: |go\n  func main() {}\n|");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toMatch(/viewBox="0 0 \d+ \d+"/);
    expect(svg).not.toMatch(/foreignObject|<\?xml/);
    expect(svg).toContain("Title");
  });
  it("draws only the root board (layers not animated)", async () => {
    const svg = await run("a\nlayers: {x: {b}}\nvars: {d2-config: {animate-interval: 1000}}");
    expect(svg).toContain(">a<");
    expect(svg).not.toContain(">b<");
  });
  it("source errors become lines with line/column", async () => {
    expect(await fail("a -> {")).toBe("line 1, column 1: connection missing destination\nline 1, column 6: maps must be terminated with }");
    expect(await fail("x: @other")).toMatch(/^line 1, column 4: failed to import "other\.d2": file does not exist$/);
    expect(await fail("b: {link: javascript:alert(1)}")).toMatch(/unsafe URL scheme/);
    expect(await fail('a: {style.fill: "url(https://e.example/x)"}')).toMatch(/valid named color/);
  });
  it("empty diagram is an error", async () => {
    expect(await fail("")).toBe("empty D2 diagram");
    expect(await fail("# comment only")).toBe("empty D2 diagram");
  });
  it("labels are escaped; entities stay literal", async () => {
    const svg = await run('a.label: "&nbsp; <script>x</script>"');
    expect(svg).toContain("&amp;nbsp; &lt;script&gt;");
    expect(svg).not.toContain("<script");
  });
  it("too interconnected graphs are refused by D2 itself", async () => {
    const l: string[] = [];
    for (let i = 0; i < 40; i++) for (let j = i + 1; j < 40; j++) l.push(`a${i} -> a${j}`);
    expect(await fail(l.join("\n"))).toMatch(/too interconnected/);
  });
  it("a source with only layers draws nothing on the root board → empty (C9-07)", async () => {
    expect(await fail("layers: {x: {a}}")).toBe("empty D2 diagram");
  });
  it("D2's own limit messages keep the worker (C9-02)", async () => {
    const l: string[] = [];
    for (let i = 0; i < 40; i++) for (let j = i + 1; j < 40; j++) l.push(`a${i} -> a${j}`);
    const chain = Array.from({ length: 1100 }, (_, i) => `n${i} -> n${i + 1}`).join("\n");
    const latex = `x: |latex\n${"a".repeat(5000)}\n|`;
    for (const src of [l.join("\n"), chain, latex, "a -> {", ""]) {
      const raw = await d2.renderSVG(src, D2_OPTIONS).then(d2Result).then(() => "rendered", (e: Error) => e.message);
      expect(raw).not.toBe("rendered");
      expect(d2DropsWorker(raw), raw).toBe(false);
    }
  });
});

describe("d2Diagnostics / d2Result", () => {
  it("non-D2 messages pass as null", () => {
    expect(d2Diagnostics("boom")).toBeNull();
    expect(d2Diagnostics("[]")).toBeNull();
    expect(d2Diagnostics('[{"x":1}]')).toBeNull();
    expect(d2Diagnostics('[{"errmsg":"index:3:4: bad"},{"errmsg":"other"}]')).toBe("line 3, column 4: bad\nother");
  });
  it("timeouts, crashes and unknown errors drop the worker; known errors keep it", () => {
    for (const m of ["D2 diagram took too long", "D2 worker encountered an error", "D2 instance has been disposed", "boom"]) expect(d2DropsWorker(m), m).toBe(true);
    for (const m of ['[{"errmsg":"index:1:1: x"}]', "empty D2 diagram", "D2 gave no SVG", "invalid character in diagram (U+0001, line 2)",
      "failed to dagre layout: dagre layout object count 1101 exceeds safe limit of 1024"]) expect(d2DropsWorker(m), m).toBe(false);
  });
  it("output without <svg> or without drawing is an error", () => {
    expect(() => d2Result("oops")).toThrow("D2 gave no SVG");
    expect(() => d2Result('<svg viewBox="0 0 200 200"><svg><rect/><style>g{}</style></svg></svg>')).toThrow("empty D2 diagram");
    expect(d2Result('<?xml version="1.0"?><svg><g/></svg>')).toBe("<svg><g/></svg>");
  });
});
