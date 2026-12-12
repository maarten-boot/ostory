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
  it("C7-07: longest side capped at MAX_SIDE, ratio kept", () => {
    expect(sizeSvg('<svg viewBox="0 0 720000000 76"><g/></svg>')).toBe('<svg width="20000" height="1" viewBox="0 0 720000000 76"><g/></svg>');
    expect(sizeSvg('<svg viewBox="0 0 30000 60000"><g/></svg>')).toBe('<svg width="10000" height="20000" viewBox="0 0 30000 60000"><g/></svg>');
    expect(sizeSvg('<svg viewBox="0 0 20000 5"><g/></svg>')).toBe('<svg width="20000" height="5" viewBox="0 0 20000 5"><g/></svg>');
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
  it("T-PIC-14 (S-FUN-45): pikchr .pikchr/.pic", () => {
    expect(diagramKind("picture/a.pikchr")).toBe("pikchr");
    expect(diagramKind("picture/a.PIC")).toBe("pikchr");
    expect(diagramKind("picture/a.pict")).toBeNull();
    expect(diagramKind("picture/pikchr")).toBeNull();
  });
  it("T-PIC-16 (S-FUN-46): nomnoml .nomnoml", () => {
    expect(diagramKind("picture/a.nomnoml")).toBe("nomnoml");
    expect(diagramKind("picture/a.NOMNOML")).toBe("nomnoml");
    expect(diagramKind("picture/a.noml")).toBeNull();
    expect(diagramKind("picture/nomnoml")).toBeNull();
  });
});

// T-PIC-14 (S-FUN-45): Pikchr error text becomes an Error, SVG passes.
import { pikchrResult } from "./svgsize";
describe("pikchrResult", () => {
  it("passes svg, throws error text", () => {
    expect(pikchrResult({ svg: "<svg viewBox='0 0 1 1'></svg>\n", width: 1 })).toBe("<svg viewBox='0 0 1 1'></svg>\n");
    expect(() => pikchrResult({ svg: "/*    1 */  boxx\nERROR: syntax error\n", width: -1 })).toThrow("ERROR: syntax error");
    expect(() => pikchrResult({ svg: "", width: -1 })).toThrow("Pikchr error");
    // C7-01: `print` output before the <svg> is dropped, not an error.
    expect(pikchrResult({ svg: "hi &lt;b&gt;<br>\n<svg viewBox='0 0 1 1'></svg>", width: 112 })).toBe("<svg viewBox='0 0 1 1'></svg>");
    expect(() => pikchrResult({ svg: "hi<br>\n<!-- empty pikchr diagram -->\n", width: 0 })).toThrow("empty Pikchr diagram");
    expect(() => pikchrResult({ svg: "<!-- empty pikchr diagram -->\n", width: 0 })).toThrow("empty Pikchr diagram");
    expect(() => pikchrResult({ svg: "<div>x</div>", width: 5 })).toThrow("<div>x</div>");
  });
});

// T-PIC-14 (S-FUN-45): HTML entities from Pikchr labels become XML-safe.
import { htmlEntitiesToXml } from "./svgsize";
describe("htmlEntitiesToXml", () => {
  const dec = (n: string) => ({ rarr: "→", nbsp: "\u00a0", fjlig: "fj" } as Record<string, string>)[n] ?? null;
  it("named → numeric, XML entities and numeric refs kept, unknown shown literally", () => {
    expect(htmlEntitiesToXml("<text>a &rarr; b&nbsp;&amp;&lt;&gt;&quot;&apos;&#60;&#x3c;</text>", dec))
      .toBe("<text>a &#8594; b&#160;&amp;&lt;&gt;&quot;&apos;&#60;&#x3c;</text>");
    expect(htmlEntitiesToXml("&unknown; &fjlig; & x;", dec)).toBe("&amp;unknown; &#102;&#106; & x;");
  });
  it("C7-02: numeric refs to characters XML does not allow are shown literally", () => {
    expect(htmlEntitiesToXml("&#9;&#10;&#13;&#32;&#55295;&#57344;&#65533;&#65536;&#1114111;&#x1F600;", dec))
      .toBe("&#9;&#10;&#13;&#32;&#55295;&#57344;&#65533;&#65536;&#1114111;&#x1F600;");
    expect(htmlEntitiesToXml("&#0;&#11;&#55296;&#57343;&#65534;&#65535;&#1114112;&#x0B;&#99999999999;", dec))
      .toBe("&amp;#0;&amp;#11;&amp;#55296;&amp;#57343;&amp;#65534;&amp;#65535;&amp;#1114112;&amp;#x0B;&amp;#99999999999;");
  });
  it("C7-03: names of any length; decoded text that XML does not allow is shown literally", () => {
    const long = "a".repeat(40);
    expect(htmlEntitiesToXml(`&${long};`, dec)).toBe(`&amp;${long};`);
    expect(htmlEntitiesToXml("&bad;", (n) => (n === "bad" ? "\u000b" : null))).toBe("&amp;bad;");
  });
});

// T-PIC-16 (S-FUN-46): empty nomnoml diagram is an error, others pass unchanged.
import { nomnomlResult } from "./svgsize";
describe("nomnomlResult", () => {
  it("throws on a 0-wide diagram", () => {
    const ok = '<svg version="1.1" width="151.0" height="192.0" viewBox="0 0 151 192"><g/></svg>';
    expect(nomnomlResult(ok)).toBe(ok);
    expect(() => nomnomlResult('<svg version="1.1" width="0.0" height="8.0" viewBox="0 0 0 8"></svg>')).toThrow("empty nomnoml diagram");
    expect(() => nomnomlResult("<svg></svg>")).toThrow("empty nomnoml diagram");
  });
  it("C8-02: viewBox numbers with exponents and decimals", () => {
    const vb = (v: string) => `<svg version="1.1" width="1" height="1" viewBox="${v}"></svg>`;
    expect(nomnomlResult(vb("0 0 4e+300 4e+300"))).toBe(vb("0 0 4e+300 4e+300")); // huge: sizeSvg caps it
    expect(nomnomlResult(vb("0 0 83 1e+21"))).toBe(vb("0 0 83 1e+21"));
    expect(nomnomlResult(vb("0 0 1.5 2.5"))).toBe(vb("0 0 1.5 2.5"));
    expect(() => nomnomlResult(vb("0 0 Infinity 8"))).toThrow("nomnoml diagram too large");
    expect(() => nomnomlResult(vb("0 0 NaN 8"))).toThrow("empty nomnoml diagram");
    expect(() => nomnomlResult(vb("0 0 83"))).toThrow("empty nomnoml diagram");
  });
});

// C8-03: characters XML does not allow are reported with code point and line.
import { checkXmlText } from "./svgsize";
describe("checkXmlText", () => {
  it("passes normal text, rejects control characters and lone surrogates", () => {
    expect(() => checkXmlText("[A]\t->\r\n[B é 😀]")).not.toThrow();
    expect(() => checkXmlText("[A]\n// x\u0001")).toThrow("invalid character in diagram (U+0001, line 2)");
    expect(() => checkXmlText("[A\ud800]")).toThrow("U+D800, line 1");
    expect(() => checkXmlText("\uffff")).toThrow("U+FFFF");
  });
});
