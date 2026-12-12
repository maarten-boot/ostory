// T-PIC-18 (S-FUN-47): WaveDrom pipeline with the real wavedrom 3.11.1 + json5 (no DOM needed).
import { describe, expect, it } from "vitest";
import * as wd from "wavedrom";
import narrow from "wavedrom/skins/narrow.js";
import dark from "wavedrom/skins/dark.js";
import JSON5 from "json5";
import { skinTable, wavedromSvg } from "./wavedrom-render";

const skins = skinTable(wd.waveSkin, narrow, dark);
const run = (t: string) => wavedromSvg(t, wd, skins, JSON5.parse);
const viewBox = (svg: string) => /viewBox="([^"]*)"/.exec(svg)?.[1];

describe("wavedromSvg", () => {
  it("renders timing, logic and register diagrams", () => {
    const sig = run(`{signal: [{name: 'clk', wave: 'p...'}, {name: 'dat', wave: 'x=.x', data: ['head']}], // JSON5 comment
      config: {hscale: 1}}`);
    expect(sig.startsWith("<svg")).toBe(true);
    expect(viewBox(sig)).toBe("0 0 240 60");
    expect(run(`{assign: [["out", ["|", ["&", "a", "b"], ["~", "c"]]]]}`)).toMatch(/^<svg/);
    expect(run(`{reg: [{bits: 8, name: 'lo'}, {bits: 8, name: 'hi'}]}`)).toMatch(/^<svg/);
  });
  it("picks skins by config.skin; prototype names fall back to default", () => {
    expect(run(`{signal: [{name: 'a', wave: '01'}], config: {skin: 'dark'}}`)).toContain("#1f1f1f");
    const proto = run(`{signal: [{name: 'a', wave: '01'}], config: {skin: 'constructor'}}`);
    expect(proto).toContain("fill:white");
    expect(() => run(`{signal: [{name: 'a', wave: '01'}], config: {skin: '__proto__'}}`)).not.toThrow();
  });
  it("is data only: no JavaScript is run", () => {
    expect(() => run(`(function () { return {signal: []}; })()`)).toThrow(/JSON5: invalid character/);
    expect(() => run(`{signal: [{name: 'a', wave: String(1)}]}`)).toThrow(/JSON5: invalid character/);
  });
  it("reports errors as text", () => {
    expect(() => run(`{signal: [`)).toThrow(/JSON5: invalid end of input/);
    expect(() => run(`[1, 2]`)).toThrow("the root has to be an object");
    expect(() => run(`{signal: []}`)).toThrow("empty WaveDrom diagram");
    expect(() => run(`{assign: [[1, 2, 3]]}`)).toThrow(/^WaveDrom error \(unexpected value in the diagram\?\): /);
    expect(() => run(`{signal: [{name: 'a', wave: '01', period: 1e5}]}`)).toThrow("WaveDrom diagram too large");
  });
  it("control characters: in the source with line, from JSON5 escapes without", () => {
    expect(() => run(`{signal: [\n{name: 'a\u0001', wave: '01'}]}`)).toThrow("invalid character in diagram (U+0001, line 2)");
    expect(() => run(`{signal: [{name: 'a\\u0001', wave: '01'}]}`)).toThrow(/^invalid character in diagram \(U\+0001\)$/);
  });
  it("escapes plain-text labels; wavedrom's sanitiser drops scripts and handlers in rich text", () => {
    const t = run(`{signal: [{name: '<script>x</script>', wave: '01'}, {name: ['g', {onload: 'x()'}, ['script', {}, 'y()']], wave: '1'}]}`);
    expect(t).toContain("&lt;script&gt;");
    expect(t).not.toMatch(/<script|onload/i);
  });
  it("leaves external references in rich text for cleanSvg (checked in WebKit, T-HARD-03)", () => {
    const t = run(`{signal: [{name: ['tspan', {style: 'fill:url(https://e/x)'}, 'A&nbsp;B'], wave: '01'}]}`);
    expect(t).toContain('style="fill:url(https://e/x)"');
    expect(t).toContain("A&nbsp;B"); // frame: htmlEntitiesToXml
  });
});
