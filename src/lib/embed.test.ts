import { describe, expect, it } from "vitest";
import { embedFetch, embedTargets, extractMarker, renderMarkdown, type EmbedSource } from "./markdown";

const src = (o: Record<string, EmbedSource>) => ({ sources: new Map(Object.entries(o)) });
const PY = "import x\n# ost:begin plot\nplot(1)\n# ost:begin inner\ninner()\n# ost:end\nshow()\n# ost:end\nrest\n";

describe("T-EMB-01 markers (S-FUN-10)", () => {
  it("extracts a named part with any comment syntax, nested markers dropped", () => {
    expect(extractMarker(PY, "plot")).toBe("plot(1)\ninner()\nshow()");
    expect(extractMarker(PY, "inner")).toBe("inner()");
    expect(extractMarker("a\n// ost:begin f\nx\n// ost:end\n", "f")).toBe("x");
    expect(extractMarker("-- ost:begin q\nselect 1\n-- ost:end", "q")).toBe("select 1");
    expect(extractMarker("<!-- ost:begin s -->\ntext\n<!-- ost:end -->", "s")).toBe("text");
    expect(extractMarker("; ost:begin l\n(lisp)\n; ost:end", "l")).toBe("(lisp)");
    expect(extractMarker("% ost:begin t\n\\tex\n% ost:end", "t")).toBe("\\tex");
    expect(extractMarker("/* ost:begin c */\nint x;\n/* ost:end */", "c")).toBe("int x;");
    // C4-06: closer glued to the name
    expect(extractMarker("/*ost:begin c*/\nint y;\n/*ost:end*/", "c")).toBe("int y;");
    expect(extractMarker("<!--ost:begin s-->\nhi\n<!--ost:end-->", "s")).toBe("hi");
  });
  it("missing, unclosed, duplicate markers are errors", () => {
    expect(extractMarker(PY, "nope")).toEqual({ error: 'marker "nope" not found' });
    expect(extractMarker("# ost:begin a\nx\n", "a")).toEqual({ error: 'marker "a" has no ost:end' });
    expect(extractMarker("# ost:begin a\n# ost:end\n# ost:begin a\n# ost:end", "a")).toHaveProperty("error");
    expect(extractMarker("# ost:begin plotting\nx\n# ost:end", "plot")).toHaveProperty("error"); // whole name only
  });
});

describe("T-EMB-02 embed rendering (S-FUN-41)", () => {
  it("code embed: escaped code block with caption; marker part only", () => {
    const h = renderMarkdown("@embed code/a.py#plot\n", src({ "code/a.py": { content: PY } }));
    expect(h).toContain("embed-code");
    expect(h).toContain("<pre><code>plot(1)\ninner()\nshow()\n</code></pre>");
    expect(h).not.toContain("import x");
    const x = renderMarkdown("@embed code/x.js\n", src({ "code/x.js": { content: "<script>alert(1)</script>" } }));
    expect(x).not.toContain("<script>");
    expect(x).toContain("&lt;script&gt;");
  });
  it("markdown embed rendered as markdown, HTML still escaped, nested embeds not expanded", () => {
    const h = renderMarkdown("@embed text/n.md\n", src({ "text/n.md": { content: "# Inner\n\n<b>x</b>\n\n@embed text/n.md\n" } }));
    expect(h).toContain("<h1>Inner</h1>");
    expect(h).not.toContain("<b>");
    expect(h).toContain("nested embed, not expanded");
  });
  it("show option: markdown with show=code as source; output not available yet", () => {
    const md = renderMarkdown("@embed text/n.md show=code\n", src({ "text/n.md": { content: "# T\n" } }));
    expect(md).toContain("<pre><code># T\n</code></pre>");
    const out = renderMarkdown("@embed code/a.py show=output\n", src({ "code/a.py": { content: "x\n" } }));
    expect(out).not.toContain("<pre>");
    expect(out).toContain("output: not available yet");
    const both = renderMarkdown("@embed code/a.py show=both\n", src({ "code/a.py": { content: "x\n" } }));
    expect(both).toContain("<pre>");
    expect(both).toContain("output: not available yet");
  });
  it("loading, read error, marker error, picture/sheet placeholder", () => {
    expect(renderMarkdown("@embed code/a.py\n", src({}))).toContain("loading…");
    const err = renderMarkdown("@embed code/a.py\n", src({ "code/a.py": { error: "code/a.py: not found" } }));
    expect(err).toContain("embed-error");
    expect(err).toContain("not found");
    expect(renderMarkdown("@embed code/a.py#zz\n", src({ "code/a.py": { content: "x" } }))).toContain('marker &quot;zz&quot; not found');
    expect(renderMarkdown("@embed picture/d.drawio\n", src({}))).toContain(".drawio pictures not rendered yet");
    expect(renderMarkdown("@embed sheet/s.csv\n", src({}))).toContain("sheet embeds not rendered yet");
  });
  it("embedTargets lists unique text-type and image targets only", () => {
    expect(embedTargets("@embed code/a.py#x\ntext\n@embed code/a.py#y\n@embed picture/p.svg\n@embed picture/d.drawio\n@embed ../bad\n  @embed text/n.md\n@embed picture/i.png\n@embed picture/m.mmd\n@embed picture/g.dot\n@embed picture/h.gv\n"))
      .toEqual(["code/a.py", "picture/p.svg", "text/n.md", "picture/i.png", "picture/m.mmd", "picture/g.dot", "picture/h.gv"]);
  });
  it("embedTargets: embeds inside lists and quotes too, not inside code blocks (C14-17)", () => {
    expect(embedTargets("- item\n\n  @embed code/l.py\n\n> @embed code/q.py\n\n```\n@embed code/fenced.py\n```\n")).toEqual(["code/l.py", "code/q.py"]);
  });
});

describe("T-PIC-02 picture embeds (S-FUN-42)", () => {
  it("SVG embed → <img> with base64 data URL; script inside stays inert text in the URL", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const h = renderMarkdown("@embed picture/p.svg\n", src({ "picture/p.svg": { content: svg } }));
    expect(h).toMatch(/<img src="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+" alt="picture\/p.svg">/);
    expect(h).not.toContain("<script");
    expect(h).not.toContain("<svg");
  });
  it("raster embed uses the blob: URL; other URL schemes refused", () => {
    expect(renderMarkdown("@embed picture/i.png\n", src({ "picture/i.png": { url: "blob:http://x/1" } }))).toContain('<img src="blob:http://x/1"');
    const bad = renderMarkdown("@embed picture/i.png\n", src({ "picture/i.png": { url: "javascript:alert(1)" } }));
    expect(bad).toContain("invalid image source");
    expect(bad).not.toContain("<img");
  });
  it("#name on a picture is an error; read error shown", () => {
    expect(renderMarkdown("@embed picture/p.svg#x\n", src({}))).toContain("markers (#name) on pictures only with show=code");
    expect(renderMarkdown("@embed picture/i.png\n", src({ "picture/i.png": { error: "picture/i.png: not found" } }))).toContain("not found");
  });
  it("T-EMB-04 (S-FUN-48): picture source as code with show=code|both, no copy in code/", () => {
    const SRC = "// ost:begin part\ngraph TD; A--><b>B</b>\n// ost:end\n";
    const URL = "data:image/svg+xml;base64,PHN2Zy8+";
    expect(embedTargets("@embed picture/m.mmd show=code\n")).toEqual(["src:picture/m.mmd"]); // not drawn
    expect(embedTargets("@embed picture/m.mmd show=both\n")).toEqual(["picture/m.mmd", "src:picture/m.mmd"]);
    expect(embedTargets("@embed picture/m.mmd show=output\n@embed picture/m.mmd\n")).toEqual(["picture/m.mmd"]);
    expect(embedTargets("@embed picture/i.png show=code\n")).toEqual([]);
    const code = renderMarkdown("@embed picture/m.mmd show=code\n", src({ ["src:picture/m.mmd"]: { content: SRC } }));
    expect(code).toContain("<pre><code>// ost:begin part\ngraph TD; A--&gt;&lt;b&gt;B&lt;/b&gt;");
    expect(code).not.toContain("<img");
    const part = renderMarkdown("@embed picture/m.mmd#part show=code\n", src({ ["src:picture/m.mmd"]: { content: SRC } }));
    expect(part).toContain("<pre><code>graph TD; A--&gt;&lt;b&gt;B&lt;/b&gt;\n</code></pre>");
    const both = renderMarkdown("@embed picture/m.mmd show=both\n", src({ "picture/m.mmd": { url: URL }, ["src:picture/m.mmd"]: { content: SRC } }));
    expect(both).toContain(`<img src="${URL}"`);
    expect(both).toContain("<pre><code>");
    expect(both.indexOf("<img")).toBeLessThan(both.indexOf("<pre>"));
    expect(renderMarkdown("@embed picture/m.mmd show=both\n", src({ "picture/m.mmd": { url: URL } }))).toContain("loading…");
    // C9-05: picture fails → error, source still below it with show=both; picture-only embeds show just the error.
    const bad = renderMarkdown("@embed picture/m.mmd show=both\n", src({ "picture/m.mmd": { error: "Parse error on line 1" }, ["src:picture/m.mmd"]: { content: SRC } }));
    expect(bad).toContain("embed-error");
    expect(bad).toContain("Parse error on line 1");
    expect(bad).toContain("<pre><code>// ost:begin part");
    expect(bad.indexOf("Parse error")).toBeLessThan(bad.indexOf("<pre>"));
    const badD2 = renderMarkdown("@embed picture/t.d2 show=both\n", src({ "picture/t.d2": { content: "a -> b" }, ["src:picture/t.d2"]: { content: "a -> b" } }));
    expect(badD2).toContain("diagram not rendered");
    expect(badD2).toContain("<pre><code>a -&gt; b");
    const only = renderMarkdown("@embed picture/m.mmd\n", src({ "picture/m.mmd": { error: "Parse error on line 1" } }));
    expect(only).toContain("Parse error on line 1");
    expect(only).not.toContain("<pre>");
    expect(renderMarkdown("@embed picture/m.mmd show=output\n", src({ "picture/m.mmd": { url: URL } }))).toContain("<img");
    const svg = renderMarkdown("@embed picture/p.svg show=code\n", src({ ["src:picture/p.svg"]: { content: "<svg onload=x/>" } }));
    expect(svg).toContain("&lt;svg onload=x/&gt;");
    const d2code = renderMarkdown("@embed picture/t.d2 show=code\n", src({ ["src:picture/t.d2"]: { content: "a -> b: <x>" } })); // C9-08
    expect(d2code).toContain("<pre><code>a -&gt; b: &lt;x&gt;");
    expect(d2code).not.toContain("<img");
    expect(embedTargets("@embed picture/t.d2 show=both\n")).toEqual(["picture/t.d2", "src:picture/t.d2"]);
    expect(renderMarkdown("@embed picture/w.wavedrom show=code\n", src({ ["src:picture/w.wavedrom"]: { error: "picture/w.wavedrom: not found" } }))).toContain("not found");
    expect(renderMarkdown("@embed picture/i.png show=code\n", src({}))).toContain("raster pictures have no source to show");
    expect(renderMarkdown("@embed picture/m.mmd#part show=both\n", src({}))).toContain("markers (#name) on pictures only with show=code");
    expect(renderMarkdown("@embed picture/m.mmd#nope show=code\n", src({ ["src:picture/m.mmd"]: { content: SRC } }))).toContain("embed-error");
  });
  it("T-PIC-06 Mermaid embed (S-FUN-43): only a rendered data: URL is shown, never the source as SVG", () => {
    const ok = renderMarkdown("@embed picture/m.mmd\n", src({ "picture/m.mmd": { url: "data:image/svg+xml;base64,PHN2Zy8+" } }));
    expect(ok).toContain('<img src="data:image/svg+xml;base64,PHN2Zy8+" alt="picture/m.mmd">');
    const raw = renderMarkdown("@embed picture/m.mmd\n", src({ "picture/m.mmd": { content: "graph TD; A-->B" } }));
    expect(raw).toContain("diagram not rendered");
    expect(raw).not.toContain("<img");
    expect(renderMarkdown("@embed picture/m.mmd\n", src({ "picture/m.mmd": { error: "Parse error on line 1" } }))).toContain("Parse error on line 1");
    // S-FUN-44: Graphviz the same way.
    expect(renderMarkdown("@embed picture/g.dot\n", src({ "picture/g.dot": { content: "digraph { a -> b }" } }))).toContain("diagram not rendered");
    expect(renderMarkdown("@embed picture/g.gv\n", src({ "picture/g.gv": { url: "data:image/svg+xml;base64,PHN2Zy8+" } }))).toContain("<img src=");
  });
  it("C6-01: only picture/ diagrams are rendered; code/*.dot and story/*.mmd stay text", () => {
    expect(embedFetch("picture/g.dot")).toBe("diagram");
    expect(embedFetch("picture/m.mmd")).toBe("diagram");
    expect(embedFetch("picture/k.pikchr")).toBe("diagram"); // S-FUN-45
    expect(embedFetch("code/k.pic")).toBe("text");
    expect(embedFetch("picture/u.nomnoml")).toBe("diagram"); // S-FUN-46
    expect(embedFetch("code/u.nomnoml")).toBe("text");
    expect(embedFetch("picture/u.wavedrom")).toBe("diagram"); // S-FUN-47
    expect(embedFetch("picture/u.wavejson")).toBe("diagram");
    expect(embedFetch("picture/U.NOMNOML")).toBe("diagram"); // C8-08
    expect(embedFetch("picture/t.d2")).toBe("diagram"); // S-FUN-49, C9-08
    expect(embedFetch("picture/T.D2")).toBe("diagram");
    expect(embedFetch("code/t.d2")).toBe("text");
    expect(embedFetch("picture/i.png")).toBe("raster");
    expect(embedFetch("picture/p.svg")).toBe("text");
    expect(embedFetch("code/graph.dot")).toBe("text");
    expect(embedFetch("story/x.mmd")).toBe("text");
    const h = renderMarkdown("@embed code/graph.dot\n", src({ "code/graph.dot": { content: "digraph { a -> b }" } }));
    expect(h).toContain("<pre><code>digraph { a -&gt; b }");
  });
});
