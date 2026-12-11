// T-PIC-05 (S-FUN-43): rendered diagrams get a fixed size from the viewBox.
import { describe, expect, it } from "vitest";
import { sizeSvg } from "./svgsize";

describe("sizeSvg", () => {
  it("replaces width/style with viewBox size", () => {
    const s = '<svg id="a" width="100%" style="max-width: 120px;" viewBox="-8 -8 120.5 60" xmlns="x"><g/></svg>';
    expect(sizeSvg(s)).toBe('<svg width="121" height="60" id="a" viewBox="-8 -8 120.5 60" xmlns="x"><g/></svg>');
  });
  it("leaves svg without usable viewBox alone", () => {
    expect(sizeSvg('<svg width="10"><g/></svg>')).toBe('<svg width="10"><g/></svg>');
    expect(sizeSvg('<svg viewBox="0 0 0 5"/>')).toBe('<svg viewBox="0 0 0 5"/>');
    expect(sizeSvg("<p>no</p>")).toBe("<p>no</p>");
  });
  it("C6-05: Graphviz pt size shown as px (× 4/3)", () => {
    const s = '<svg width="62pt" height="44pt" viewBox="0.00 0.00 62.00 44.00" xmlns="x"><g/></svg>';
    expect(sizeSvg(s)).toBe('<svg width="83" height="59" viewBox="0.00 0.00 62.00 44.00" xmlns="x"><g/></svg>');
  });
  it("changes only the root tag", () => {
    const s = '<svg viewBox="0 0 10 10"><rect width="5" style="fill:red"/></svg>';
    expect(sizeSvg(s)).toBe('<svg width="10" height="10" viewBox="0 0 10 10"><rect width="5" style="fill:red"/></svg>');
  });
});

// T-PIC-11 (S-FUN-44): diagram kinds by extension.
import { diagramKind } from "../lib/diagram";
describe("diagramKind", () => {
  it("mermaid .mmd, graphviz .dot/.gv, else null", () => {
    expect(diagramKind("picture/a.mmd")).toBe("mermaid");
    expect(diagramKind("picture/a.DOT")).toBe("graphviz");
    expect(diagramKind("picture/a.gv")).toBe("graphviz");
    expect(diagramKind("picture/a.svg")).toBeNull();
    expect(diagramKind("picture/dot")).toBeNull();
  });
});
