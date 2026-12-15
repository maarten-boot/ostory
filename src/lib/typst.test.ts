import { describe, expect, it } from "vitest";
import { bookItems, bookToTypst, gatherBook, mapLimit, markdownToTypst, nothingToExport, pdfLink, pdfRequest, Pictures, PRELUDE, str, type Ctx, type Io, type PdfSource } from "./typst";
import type { TreeNode } from "./project";

const ctx = (sources: Record<string, PdfSource> = {}): Ctx => ({ sources: new Map(Object.entries(sources)), pictures: new Pictures() });
const conv = (src: string, sources: Record<string, PdfSource> = {}) => markdownToTypst(src, ctx(sources));

describe("T-PDF-01 Typst string literals (S-FUN-14)", () => {
  it("escapes backslash and quote, newline/tab as escapes, drops control characters and lone surrogates", () => {
    expect(str('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(str("x\ny\tz\r\u0000\u0007\u007f\u0085")).toBe('"x\\ny\\tz"');
    expect(str("  ")).toBe('"\\u{2028}\\u{2029}"');
    expect(str("a\uD800b\uDC00c😀")).toBe('"abc😀"');
    expect(str("")).toBe('""');
  });
  it("Typst syntax in story text stays text", () => {
    for (const evil of ['#read("/etc/passwd")', '#import "@preview/x:1.0": *', '"); #eval("1") //', "]; #panic() #[", "$x$ @label <l> = h"]) {
      // the whole text is one literal: nothing in it is parsed as Typst
      expect(conv(evil)).toBe(`#${str(evil)};#parbreak();\n`);
    }
  });
});

/** The markup with every string literal removed: what Typst parses as code. */
const codeOnly = (out: string) => out.replace(/"(?:[^"\\]|\\.)*"/g, '""');

describe("T-PDF-01 user text never becomes Typst code (C14-23)", () => {
  const evil = 'EVIL #read("/etc/passwd") ]; #panic() #[ $x$ @l <l> \\ " \u2028 `';
  const cases: Record<string, string> = {
    heading: `## ${evil}`,
    "heading with marks": `# *${evil}* **${evil}**`,
    "link text and target": `[${evil}](https://e.org/EVIL") [x](https://e.org/a"EVIL)`,
    "table cells": `| ${evil} | b |\n|:-|-:|\n| ${evil} | EVIL\u2028x |`,
    "code info string": "```EVIL\" lang\n" + evil + "\n```",
    "code info like a language": "```EVIL\n" + evil + "\n```",
    "nested lists and quotes": `- > - ${evil}\n  > 1. ${evil}`,
    "inline code": "`" + evil.replace(/`/g, "") + "`",
    "raw html": `<div onclick="EVIL">${evil}</div>`,
    "embed errors": "@embed ../EVIL\n\n@embed code/EVIL.py#EVIL show=output",
  };
  for (const [name, src] of Object.entries(cases)) {
    it(name, () => {
      const out = conv(src, { "code/EVIL.py": { content: "EVIL" } });
      expect(out).toContain("EVIL");
      expect(codeOnly(out), out).not.toContain("EVIL");
    });
  }
  it("U+2028 in a table cell is an escape inside the literal", () => {
    expect(conv("| a\u2028b |\n|-|\n| c |")).toContain('"a\\u{2028}b"');
  });
});

describe("T-PDF-01 markdown → Typst mapping", () => {
  it("headings, paragraphs, emphasis, strong, strike, inline code, breaks", () => {
    expect(conv("## Title *x*")).toBe('#heading(level: 2)[#"Title ";#emph[#"x";];];\n');
    expect(conv("a **b** ~~c~~ `d`\ne  \nf")).toBe('#"a ";#strong[#"b";];#" ";#strike[#"c";];#" ";#raw("d");#" ";#"e";#linebreak();#"f";#parbreak();\n');
  });
  it("lists (tight/loose, ordered start), quotes, code, rule", () => {
    expect(conv("- a\n- b")).toBe('#list(tight: true, [#"a";], [#"b";]);\n');
    expect(conv("3. a\n\n4. b")).toBe('#enum(start: 3, tight: false, [#"a";#parbreak();], [#"b";#parbreak();]);\n');
    expect(conv("> q")).toBe('#quote(block: true)[#"q";#parbreak();];\n');
    expect(conv("```rust ignored\nfn x() {}\n```")).toBe('#raw("fn x() {}", block: true, lang: "rust");\n');
    expect(conv("```a\"b\nx\n```")).toBe('#raw("x", block: true);\n');
    expect(conv("    indented")).toBe('#raw("indented", block: true);\n');
    expect(conv("---")).toBe("#line(length: 100%);\n");
  });
  it("tables with alignment", () => {
    expect(conv("| a | b |\n|:-|:-:|\n| 1 | 2 |")).toBe('#table(columns: 2, align: (left, center), table.header([#"a";], [#"b";]), [#"1";], [#"2";]);\n');
    expect(conv("| a |\n|---|")).toBe('#table(columns: 1, align: (start,), table.header([#"a";]));\n');
  });
  it("links: allowed ones kept (scheme lowercased), others plain text; pictures by markdown as text", () => {
    expect(conv("[x](HTTPS://e.org/a?b=1)")).toBe('#link("https://e.org/a?b=1")[#"x";];#parbreak();\n');
    expect(conv("[m](mailto:a@b.c)")).toContain('#link("mailto:a@b.c")');
    expect(conv("[x](javascript:alert(1))")).toBe('#"[x](javascript:alert(1))";#parbreak();\n'); // markdown-it refuses it
    expect(conv("[x](ftp://h/f)")).toBe('#[#"x";];#parbreak();\n');
    expect(conv("[x](file:///etc/passwd)")).not.toContain("#link");
    expect(conv("![alt](pic.png)")).toBe('#emph[#"[picture: alt]";];#parbreak();\n');
    expect(conv("![](https://e.org/p.png)")).toBe('#emph[#"[picture]";];#parbreak();\n'); // C14-21: no URL
    expect(pdfLink("https://e.org/%zz")).toBeNull();
    expect(pdfLink("https://e.org/a b")).toBeNull();
    expect(pdfLink("http:///x")).toBeNull();
    expect(pdfLink("https://" + "a".repeat(2050))).toBeNull();
  });
});

describe("T-PDF-01 embeds as in the preview (S-FUN-13, S-FUN-41..48)", () => {
  it("code: show=code/output/both, markers; markdown embed converted, its embeds not expanded", () => {
    const s = { "code/a.py": { content: "x\n# ost:begin f\nf()\n# ost:end\n" }, "story/s.md": { content: "*hi*\n\n@embed code/a.py" } };
    expect(conv("@embed code/a.py#f", s)).toBe('#raw("f()", block: true, lang: "py");\n');
    expect(conv("@embed code/a.py show=output", s)).toContain("output: not available yet");
    expect(conv("@embed code/a.py show=both", s)).toMatch(/^#raw\(.*\n#block.*output: not available/s);
    const nested = conv("@embed story/s.md", s);
    expect(nested).toContain('#emph[#"hi";]');
    expect(nested).toContain("nested embed, not expanded");
    expect(conv("@embed code/missing.py", s)).toContain("⚠ code/missing.py: not read");
    expect(conv("@embed code/a.py#nope", s)).toContain('marker \\"nope\\" not found');
    expect(conv("@embed ../x")).toContain("⚠ invalid embed path");
    expect(conv("@embed sheet/s.csv")).toContain("sheet embeds not rendered yet");
  });
  it("pictures: raster bytes, SVG text and drawn diagrams become numbered files, once per path", () => {
    const c = ctx({
      "picture/a.png": { bytes: new Uint8Array([1, 2]) }, "picture/b.svg": { content: "<svg/>" },
      "picture/c.mmd": { svg: "<svg>m</svg>" }, "src:picture/c.mmd": { content: "graph TD" },
      "picture/d.JPEG": { bytes: new Uint8Array([3]) }, "picture/e.mmd": { error: "parse error" },
    });
    const out = markdownToTypst("@embed picture/a.png\n\n@embed picture/b.svg\n\n@embed picture/c.mmd show=both\n\n@embed picture/a.png\n\n@embed picture/d.JPEG\n\n@embed picture/e.mmd", c);
    expect(out).toContain('#ost-image("/0.png");');
    expect(out).toContain('#ost-image("/1.svg");');
    expect(out).toContain('#ost-image("/2.svg");\n#raw("graph TD", block: true, lang: "mmd");');
    expect(out).toContain('#ost-image("/3.jpg");');
    expect(out).toContain("⚠ picture/e.mmd: parse error");
    expect(c.pictures.files.map((f) => f.name)).toEqual(["0.png", "1.svg", "2.svg", "3.jpg"]);
    expect(new TextDecoder().decode(c.pictures.files[2].data)).toBe("<svg>m</svg>");
    expect(markdownToTypst("@embed picture/a.png show=code", c)).toContain("raster pictures have no source");
    expect(markdownToTypst("@embed picture/c.mmd#x", c)).toContain("markers (#name) on pictures only with show=code");
  });
  it("picture limit", () => {
    const p = new Pictures();
    for (let i = 0; i < 4096; i++) expect(p.add(`k${i}`, "png", () => new Uint8Array())).toBe(`${i}.png`);
    expect(p.add("one more", "png", () => new Uint8Array())).toEqual({ error: "more than 4096 pictures" });
    expect(p.add("k7", "png", () => new Uint8Array())).toBe("7.png");
  });
});

const node = (path: string, children: TreeNode[] = [], file = true): TreeNode =>
  ({ name: path.split("/").pop()!, path, dir: children.length > 0, file, folder: children.length ? path.replace(/\.[^./]+$/, "") : null, children });
const BOOK = node("story/Book.md", [
  node("story/Book/Ch1.md", [node("story/Book/Ch1/p1.md"), node("story/Book/Ch1/p2.txt")]),
  node("story/Book/Part", [node("story/Book/Part/Ch2.md")], false),
  node("story/Book/Ch3.md"),
]);

describe("T-PDF-01 book in tree order (S-FUN-56)", () => {
  it("item and sub-items recursively; folder-only items add only their sub-items", () => {
    expect(bookItems(BOOK).map((b) => `${b.depth}:${b.path}`)).toEqual([
      "0:story/Book.md", "1:story/Book/Ch1.md", "2:story/Book/Ch1/p1.md", "2:story/Book/Ch1/p2.txt", "2:story/Book/Part/Ch2.md", "1:story/Book/Ch3.md",
    ]);
  });
  it("page break before direct sub-items, non-markdown as code, read errors shown", () => {
    const items = bookItems(BOOK).map((item) => ({ item, content: item.path.endsWith("Ch3.md") ? { error: "gone" } : `# ${item.name}` }));
    const out = bookToTypst(items, ctx());
    expect(out.startsWith(PRELUDE)).toBe(true);
    // before Ch1, before Ch2 (its folder-only chapter "Part" has no text, C14-13), before Ch3
    expect(out.match(/#pagebreak\(weak: true\);/g)).toHaveLength(3);
    expect(out).toMatch(/#pagebreak\(weak: true\);\n#heading\(level: 1\)\[#"Ch2.md";\];/);
    expect(out).toContain('#raw("# p2.txt", block: true, lang: "txt");');
    expect(out).toContain("⚠ story/Book/Ch3.md: gone");
  });
  it("embeds of items the book prints anyway are skipped with a warning (user 2026-12-15)", () => {
    const warnings: string[] = [];
    const c = { ...ctx({ "story/s.md": { content: "S\n\n@embed story/Book/Ch3.md" } }), warnings };
    const text: Record<string, string> = {
      "story/Book.md": "# Book\n\n@embed story/Book/Ch1.md\n\n@embed story/Book/Ch1/p1.md#part\n\n@embed story/s.md\n\n@embed story/Book/Ch1.md",
      "story/Book/Ch1.md": "# Ch1\n\n@embed story/Book.md",
    };
    const items = bookItems(BOOK).map((item) => ({ item, content: text[item.path] ?? `# ${item.name}` }));
    const out = bookToTypst(items, c);
    expect(out.match(/#heading\(level: 1\)\[#"Ch1";\];/g)).toHaveLength(1); // printed once, as a chapter
    expect(out).not.toContain("nested embed, not expanded");
    expect(warnings).toEqual([
      "story/Book.md: embed of story/Book/Ch1.md skipped (printed as part of the book)",
      "story/Book.md: embed of story/Book/Ch1/p1.md#part skipped (printed as part of the book)",
      "story/Book.md: embed of story/Book/Ch3.md skipped (printed as part of the book)",
      "story/Book/Ch1.md: embed of story/Book.md skipped (printed as part of the book)",
    ]);
    expect(out).toContain('#"S";'); // other embeds still expanded
  });
  it("a folder without text below it has nothing to export (C14-12)", () => {
    const empty = node("story/Empty", [node("story/Empty/Sub", [], false)], false);
    expect(bookItems(empty)).toEqual([]);
    expect(nothingToExport(empty)).toBe("“Empty” has no text to export");
  });
  it("page break before the first text of each direct sub-item, also below a folder-only one (C14-13)", () => {
    expect(bookItems(BOOK).map((b) => b.chapter)).toEqual([-1, 0, 0, 0, 1, 2]);
    const folderRoot = node("story/Book", [node("story/Book/A.md"), node("story/Book/B.md")], false);
    const out = bookToTypst(bookItems(folderRoot).map((item) => ({ item, content: "x" })), ctx());
    expect(out.match(/#pagebreak/g)).toHaveLength(1); // before B, none before the first text
  });
  it("reads at most READ_PARALLEL at a time, results in order (C14-18)", async () => {
    let running = 0, most = 0;
    const r = await mapLimit([...Array(50).keys()], 16, async (x) => {
      running++; most = Math.max(most, running);
      await new Promise((res) => setTimeout(res, 1));
      running--; return x * 2;
    });
    expect(most).toBe(16);
    expect(r).toEqual([...Array(50).keys()].map((x) => x * 2));
    expect(await mapLimit([], 16, async (x) => x)).toEqual([]);
  });
  it("gathers items and embeds through the injected io (diagram drawn, raster as bytes, source text)", async () => {
    const files: Record<string, string> = {
      "story/Book.md": "@embed picture/g.dot show=both\n\n@embed picture/r.png\n\n@embed code/x.py\n\n@embed story/s.md",
      "story/Book/Ch1.md": "@embed code/x.py", "story/Book/Ch1/p1.md": "", "story/Book/Ch1/p2.txt": "", "story/Book/Part/Ch2.md": "",
      "story/Book/Ch3.md": "", "picture/g.dot": "digraph{}", "code/x.py": "1", "story/s.md": "@embed code/never.py",
    };
    const reads: string[] = [];
    const io: Io = {
      readText: async (p) => { reads.push(p); if (!(p in files)) throw new Error("no such item"); return files[p]; },
      readBytes: async () => new Uint8Array([9]).buffer,
      renderDiagram: async (kind, t) => `<svg>${kind}:${t}</svg>`,
    };
    const { items, sources } = await gatherBook(BOOK, io);
    expect(items).toHaveLength(6);
    expect(sources.get("picture/g.dot")).toEqual({ svg: "<svg>graphviz:digraph{}</svg>" });
    expect(sources.get("src:picture/g.dot")).toEqual({ content: "digraph{}" });
    expect(sources.get("picture/r.png")).toEqual({ bytes: new Uint8Array([9]) });
    expect(sources.get("story/s.md")).toEqual({ content: "@embed code/never.py" });
    expect(reads).not.toContain("code/never.py");
    // embeds of book items are not read again (Book.md embeds nothing of the book here; Ch1 → x.py only)
    expect(reads.filter((p) => p === "story/Book/Ch1.md")).toHaveLength(1);
    expect(reads.filter((p) => p === "code/x.py")).toHaveLength(1);
  });
});

describe("T-PDF-01 request body (pdf.rs format)", () => {
  it("u32 LE header length, JSON header, picture bytes in order", () => {
    const p = new Pictures();
    p.add("a", "png", () => new Uint8Array([1, 2, 3]));
    p.add("b", "svg", () => new Uint8Array([4]));
    const body = pdfRequest("/x/b.pdf", true, "#\"ü\";", p);
    const len = new DataView(body.buffer).getUint32(0, true);
    const h = JSON.parse(new TextDecoder().decode(body.subarray(4, 4 + len)));
    expect(h).toEqual({ target: "/x/b.pdf", overwrite: true, source: "#\"ü\";", files: [{ name: "0.png", size: 3 }, { name: "1.svg", size: 1 }] });
    expect([...body.subarray(4 + len)]).toEqual([1, 2, 3, 4]);
  });
});

// Golden sample: the cargo test `pdf::tests::frontend_sample_compiles` compiles exactly this output with the Typst
// library, so the generated markup is checked end to end. Regenerate with UPDATE_PDF_SAMPLE=1 after a change.
// The project has no @types/node: the few Node calls used here are typed locally.
interface Fs {
  existsSync(p: string): boolean; readdirSync(p: string): string[]; readFileSync(p: string): Uint8Array;
  mkdirSync(p: string, o: { recursive: boolean }): void; rmSync(p: string, o: { recursive: boolean; force: boolean }): void;
  writeFileSync(p: string, d: string | Uint8Array): void;
}
declare const process: { env: Record<string, string | undefined> };
const NODE_FS = "node:fs";
const { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as Fs;
const join = (...p: string[]) => p.join("/");
const SAMPLE_DIR = decodeURIComponent(new URL("../../src-tauri/testdata/pdf-sample", import.meta.url).pathname);
const PNG_1PX = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const SAMPLE_MD = `# The Book

Plain *em* **strong** ~~gone~~ \`code\` "quotes" \\\\ back\\slash and Typst-looking text: #read("/etc/passwd") $x$ @ref <lab> = not a heading.
Line two with a hard break\\
after it, a [link](https://example.org/a?b=1&c=%20) and a [bad link](javascript:x).

## Lists

- one
- two
  1. nested
  2. ordered

5. five

6. six

> A quote
> > nested quote

| Left | Centre | Right |
|:-----|:------:|------:|
| a    | b      | c     |

\`\`\`rust
fn main() { println!("hi \\"there\\""); }
\`\`\`

---

@embed picture/pixel.png

@embed picture/box.svg show=both

@embed picture/flow.mmd

@embed code/run.py#part show=both

@embed story/other.md

@embed sheet/nums.csv
`;

describe("T-PDF-01 golden sample for the Rust compile test", () => {
  it("matches src-tauri/testdata/pdf-sample", () => {
    const c = ctx({
      "picture/pixel.png": { bytes: PNG_1PX },
      "picture/box.svg": { content: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#888"/></svg>' },
      "src:picture/box.svg": { content: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#888"/></svg>' },
      "picture/flow.mmd": { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="100"><text x="10" y="50">wide</text></svg>' },
      "picture/tall.svg": { content: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="6000"><rect width="60" height="6000" fill="#888"/></svg>' },
      "code/run.py": { content: "import x\n# ost:begin part\nprint('part')\n# ost:end\n" },
      "story/other.md": { content: "Embedded *markdown*.\n\n@embed code/run.py" },
    });
    const items = [
      { item: { path: "story/Book.md", name: "Book.md", depth: 0, chapter: -1 }, content: SAMPLE_MD },
      { item: { path: "story/Book/Ch.md", name: "Ch.md", depth: 1, chapter: 0 }, content: "# Chapter\n\nText.\n\n@embed picture/tall.svg" },
      { item: { path: "story/Book/notes.txt", name: "notes.txt", depth: 1, chapter: 1 }, content: "plain\ttext\n" },
    ];
    const source = bookToTypst(items, c);
    const files = Object.fromEntries(c.pictures.files.map((f) => [f.name, f.data]));
    if (process.env.UPDATE_PDF_SAMPLE) {
      rmSync(SAMPLE_DIR, { recursive: true, force: true });
      mkdirSync(SAMPLE_DIR, { recursive: true });
      writeFileSync(join(SAMPLE_DIR, "body.typ"), source);
      for (const [n, d] of Object.entries(files)) writeFileSync(join(SAMPLE_DIR, n), d);
    }
    expect(existsSync(SAMPLE_DIR), "run with UPDATE_PDF_SAMPLE=1 to create the sample").toBe(true);
    expect(new TextDecoder().decode(readFileSync(join(SAMPLE_DIR, "body.typ"))), "sample out of date: run with UPDATE_PDF_SAMPLE=1").toBe(source);
    expect(readdirSync(SAMPLE_DIR).filter((n: string) => n !== "body.typ").sort()).toEqual(Object.keys(files).sort());
    for (const [n, d] of Object.entries(files)) expect(new Uint8Array(readFileSync(join(SAMPLE_DIR, n)))).toEqual(d);
  });
});
