// S-FUN-14: story → Typst markup for PDF export. All user text (text runs, code, URLs, languages, error texts)
// becomes Typst string literals (`str`), so markdown can never call Typst functions, read files or import
// packages; only this module writes Typst code. Rust (`src-tauri/src/pdf.rs`) adds the page setup and compiles.
import type { Token } from "markdown-it";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { createMarkdown, embedFetch, embedTargets, extractMarker, SOURCE_KEY, TEXT_EMBED_DIRS, type Embed } from "./markdown";
import { isRaster, isSvg, rasterMime } from "./picture";
import { diagramKind, isDiagram, type DiagramKind } from "./diagram";
import type { TreeNode } from "./project";

/** Limits shared with Rust (`pdf.rs`). */
export const MAX_PICTURES = 4096;

// ---------- literals ----------

/** Typst string literal for any text: `\` `"` escaped, newline/tab as escapes, other control characters and
 *  lone surrogates dropped (a lone surrogate would also break the JSON request). */
export function str(s: string): string {
  let out = '"';
  for (const ch of s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")) {
    const c = ch.codePointAt(0)!;
    if (ch === "\\") out += "\\\\";
    else if (ch === '"') out += '\\"';
    else if (ch === "\n") out += "\\n";
    else if (ch === "\t") out += "\\t";
    else if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) continue;
    else if (c === 0x2028 || c === 0x2029) out += `\\u{${c.toString(16)}}`;
    else out += ch;
  }
  return out + '"';
}

/** Text in markup: a string expression, `;` ends it so nothing after it can extend the expression. */
const text = (s: string) => (s ? `#${str(s)};` : "");

/** Code block language: kept only when it looks like a language name (the value is a literal anyway). */
const lang = (info: string) => {
  const l = info.trim().split(/\s+/)[0] ?? "";
  return /^[A-Za-z0-9_+#.-]{1,32}$/.test(l) ? l : "";
};
const rawBlock = (code: string, info = "") => {
  const l = lang(info);
  return `#raw(${str(code.replace(/\n$/, ""))}, block: true${l ? `, lang: ${str(l)}` : ""});\n`;
};

/** Links the PDF keeps (S-FUN-54 rules, simplified: the PDF viewer opens them, not the app). */
export function pdfLink(href: string): string | null {
  if (href.length > 2048 || !/^(https?:\/\/[^/?#\s]|mailto:[^\s])/i.test(href)) return null;
  if (!/^[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/.test(href) || /%(?![0-9A-Fa-f]{2})/.test(href)) return null;
  return href.replace(/^[A-Za-z]+/, (s) => s.toLowerCase());
}

// ---------- pictures ----------

/** Pictures put into the PDF, named `<n>.<ext>` as `pdf.rs` requires; the same embed path is stored once. */
export class Pictures {
  readonly files: { name: string; data: Uint8Array }[] = [];
  private byKey = new Map<string, string>();
  /** File name for `key`, or an error when over the limit. */
  add(key: string, ext: string, data: () => Uint8Array): string | { error: string } {
    const hit = this.byKey.get(key);
    if (hit) return hit;
    if (this.files.length >= MAX_PICTURES) return { error: `more than ${MAX_PICTURES} pictures` };
    const name = `${this.files.length}.${ext}`;
    this.files.push({ name, data: data() });
    this.byKey.set(key, name);
    return name;
  }
}

/** Fetched embed target for the PDF: text, raster bytes, a drawn diagram (SVG text), or an error. */
export type PdfSource = { content: string } | { bytes: Uint8Array } | { svg: string } | { error: string };

export interface Ctx {
  sources: ReadonlyMap<string, PdfSource>;
  pictures: Pictures;
  /** true inside an embedded markdown item: its embeds are not expanded (as in the preview). */
  nested?: boolean;
  /** Paths of the items the book prints anyway (tree walk): embeds of them are skipped (user 2026-12-15). */
  book?: ReadonlySet<string>;
  /** Item being converted, for warnings. */
  from?: string;
  /** Warnings for the export report (skipped embeds). */
  warnings?: string[];
}

const note = (s: string) => `#block(stroke: 0.5pt, inset: 4pt, width: 100%)[#emph[${text(s)}]];\n`;
const errorBox = (s: string) => note(`⚠ ${s}`);
const image = (name: string) => `#ost-image(${str("/" + name)});\n`;

/** Helper definitions at the top of every body (code written here, never from user text). Pictures keep
 *  their size unless wider or taller than the space they are in; then they are scaled down to fit (C14-16). */
export const PRELUDE = `#let ost-image(p) = layout(size => {
  let img = image(p)
  let m = measure(img)
  let s = if m.width > 0pt and m.height > 0pt { calc.min(1.0, size.width / m.width, size.height / m.height) } else { 1.0 }
  if s < 1.0 { image(p, width: m.width * s) } else { img }
})
`;

function embed(e: Embed | { error: string }, ctx: Ctx): string {
  if ("error" in e) return errorBox(e.error);
  const label = e.path + (e.name ? `#${e.name}` : "");
  if (ctx.book?.has(e.path)) {
    // the tree walk prints this item on its own: no second copy (user 2026-12-15)
    const w = `${ctx.from ?? "?"}: embed of ${label} skipped (printed as part of the book)`;
    if (ctx.warnings && !ctx.warnings.includes(w)) ctx.warnings.push(w);
    return "";
  }
  if (ctx.nested) return note(`⧉ ${label} — nested embed, not expanded`);
  const top = e.path.split("/")[0];
  const how = embedFetch(e.path);
  const picture = top === "picture" && (isSvg(e.path) || isRaster(e.path) || isDiagram(e.path));
  if (!TEXT_EMBED_DIRS.includes(top) && !picture) {
    const what = top === "picture" ? `.${e.path.split(".").pop()} pictures` : `${top} embeds`;
    return note(`⧉ ${label} — ${what} not rendered yet`);
  }
  const textOf = (key: string): string | { error: string } => {
    const s = ctx.sources.get(key);
    if (!s) return { error: "not read" };
    if ("error" in s) return s;
    if (!("content" in s)) return { error: "not a text item" };
    return e.name ? extractMarker(s.content, e.name) : s.content;
  };
  if (picture) {
    const showsCode = e.show === "code" || e.show === "both";
    if (isRaster(e.path) && showsCode) return errorBox(`${label}: raster pictures have no source to show (show=code|both)`);
    if (e.name && e.show !== "code") return errorBox(`${label}: markers (#name) on pictures only with show=code`);
    let out = "";
    if (e.show !== "code") {
      const s = ctx.sources.get(e.path);
      let r: string | { error: string };
      if (!s) r = { error: "not read" };
      else if ("error" in s) r = s;
      else if (how === "raster" && "bytes" in s) {
        const ext = rasterMime(e.path) === "image/jpeg" ? "jpg" : e.path.split(".").pop()!.toLowerCase();
        r = ctx.pictures.add(e.path, ext, () => s.bytes);
      } else if (how === "diagram" && "svg" in s) r = ctx.pictures.add(e.path, "svg", () => new TextEncoder().encode(s.svg));
      else if (how === "text" && isSvg(e.path) && "content" in s) r = ctx.pictures.add(e.path, "svg", () => new TextEncoder().encode(s.content));
      else r = { error: how === "diagram" ? "diagram not rendered" : "not a picture" };
      if (typeof r !== "string") {
        if (!showsCode) return errorBox(`${label}: ${r.error}`);
        out += errorBox(`${label}: ${r.error}`);
      } else out += image(r);
    }
    if (showsCode) {
      const part = textOf(SOURCE_KEY + e.path);
      if (typeof part !== "string") return out + errorBox(`${label}: ${part.error}`);
      out += rawBlock(part, e.path.split(".").pop());
    }
    return out;
  }
  const part = textOf(e.path);
  if (typeof part !== "string") return errorBox(`${label}: ${part.error}`);
  if (/\.(md|markdown)$/i.test(e.path) && e.show == null) return markdownToTypst(part, { ...ctx, nested: true });
  const show = e.show ?? "code";
  let out = show === "output" ? "" : rawBlock(part, e.path.split(".").pop());
  if (show !== "code") out += note("output: not available yet (code execution comes later)");
  return out;
}

// ---------- markdown ----------

const md = createMarkdown();

function inline(tokens: Token[]): string {
  let out = "";
  for (const t of tokens) {
    switch (t.type) {
      case "text": out += text(t.content); break;
      case "softbreak": out += text(" "); break;
      case "hardbreak": out += "#linebreak();"; break;
      case "code_inline": out += `#raw(${str(t.content)});`; break;
      case "em_open": out += "#emph["; break;
      case "strong_open": out += "#strong["; break;
      case "s_open": out += "#strike["; break;
      case "em_close": case "strong_close": case "s_close": out += "];"; break;
      case "link_open": {
        const href = pdfLink(String(t.attrGet("href") ?? ""));
        // children stay as text; a refused link is plain text
        out += href ? `#link(${str(href)})[` : "#[";
        break;
      }
      case "link_close": out += "];"; break;
      case "image": out += `#emph[${text(t.content ? `[picture: ${t.content}]` : "[picture]")}];`; break;
      default: if (t.content) out += text(t.content);
    }
  }
  return out;
}

/** Index of the token closing the block opened at `i`. */
function closeOf(tokens: Token[], i: number): number {
  let depth = 0;
  for (let k = i; k < tokens.length; k++) {
    depth += tokens[k].nesting;
    if (depth === 0) return k;
  }
  return tokens.length - 1;
}

function blocks(tokens: Token[], ctx: Ctx): string {
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    switch (t.type) {
      case "heading_open": {
        const end = closeOf(tokens, i);
        out += `#heading(level: ${Number(t.tag.slice(1))})[${inline(tokens[i + 1].children ?? [])}];\n`;
        i = end; break;
      }
      case "paragraph_open": {
        const end = closeOf(tokens, i);
        out += inline(tokens[i + 1].children ?? []) + (t.hidden ? "\n" : "#parbreak();\n");
        i = end; break;
      }
      case "bullet_list_open": case "ordered_list_open": {
        const end = closeOf(tokens, i);
        const items: string[] = [];
        let tight = true;
        for (let k = i + 1; k < end; k++) {
          if (tokens[k].type !== "list_item_open") continue;
          const ke = closeOf(tokens, k);
          const inner = tokens.slice(k + 1, ke);
          if (inner.some((x) => x.type === "paragraph_open" && !x.hidden)) tight = false;
          items.push(`[${blocks(inner, ctx).trimEnd()}]`);
          k = ke;
        }
        const start = Number(t.attrGet("start") ?? 1);
        const args = [`tight: ${tight}`];
        if (t.type === "ordered_list_open" && Number.isSafeInteger(start) && start !== 1) args.unshift(`start: ${start}`);
        out += `#${t.type === "bullet_list_open" ? "list" : "enum"}(${[...args, ...items].join(", ")});\n`;
        i = end; break;
      }
      case "blockquote_open": {
        const end = closeOf(tokens, i);
        out += `#quote(block: true)[${blocks(tokens.slice(i + 1, end), ctx).trimEnd()}];\n`;
        i = end; break;
      }
      case "fence": out += rawBlock(t.content, t.info); break;
      case "code_block": out += rawBlock(t.content); break;
      case "hr": out += "#line(length: 100%);\n"; break;
      case "table_open": {
        const end = closeOf(tokens, i);
        const head: string[] = [], body: string[] = [], align: string[] = [];
        let inHead = false;
        for (let k = i + 1; k < end; k++) {
          const x = tokens[k];
          if (x.type === "thead_open") inHead = true;
          else if (x.type === "thead_close") inHead = false;
          else if (x.type === "th_open" || x.type === "td_open") {
            const cell = `[${inline(tokens[k + 1].children ?? [])}]`;
            (inHead ? head : body).push(cell);
            if (inHead) align.push(/text-align:(left|center|right)/.exec(String(x.attrGet("style") ?? ""))?.[1] ?? "start");
            k += 2;
          }
        }
        const cols = Math.max(head.length, 1);
        const alignArg = align.length ? `(${align.join(", ")}${align.length === 1 ? "," : ""})` : "start";
        out += `#table(${[`columns: ${cols}`, `align: ${alignArg}`, `table.header(${head.join(", ")})`, ...body].join(", ")});\n`;
        i = end; break;
      }
      case "ost_embed": out += embed((t.meta as { embed: Embed | { error: string } }).embed, ctx); break;
      case "inline": out += inline(t.children ?? []); break;
      default: break;
    }
  }
  return out;
}

/** Markdown text → Typst markup (no prelude). */
export function markdownToTypst(src: string, ctx: Ctx): string {
  return blocks(md.parse(src, {}), ctx);
}

// ---------- book ----------

/** `chapter`: index of the direct sub-item of the exported item this item belongs to (-1: the item itself). */
export interface BookItem { path: string; name: string; depth: number; chapter: number }

/** The exported item and its sub-items, recursively in tree order (S-FUN-56 `_order`); folder-only items add
 *  only their sub-items. */
export function bookItems(node: TreeNode, depth = 0, chapter = -1): BookItem[] {
  const own = node.file ? [{ path: node.path, name: node.name, depth, chapter }] : [];
  return [...own, ...node.children.flatMap((c, i) => bookItems(c, depth + 1, depth === 0 ? i : chapter))];
}

const isMd = (p: string) => /\.(md|markdown)$/i.test(p);

/** Typst body for the book: prelude, then each item (markdown converted, other text as code). */
export function bookToTypst(items: { item: BookItem; content: string | { error: string } }[], ctx: Ctx): string {
  let out = PRELUDE;
  ctx.book = new Set(items.map(({ item }) => item.path));
  // Each direct sub-item (chapter) starts on a new page, also when it is a folder without own text (C14-13).
  items.forEach(({ item, content }, k) => {
    if (k > 0 && item.chapter !== items[k - 1].item.chapter) out += "#pagebreak(weak: true);\n";
    if (typeof content !== "string") out += errorBox(`${item.path}: ${content.error}`);
    else if (isMd(item.path)) out += markdownToTypst(content, { ...ctx, from: item.path });
    else out += rawBlock(content, item.path.split(".").pop());
  });
  return out;
}

/** What gathering needs from the app (injected, so it is tested without Tauri or the sandbox). */
export interface Io {
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<ArrayBuffer>;
  renderDiagram(kind: DiagramKind, text: string): Promise<string>;
}

const msg = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) });

/** Reads at once at most (C14-18: a big book must not start thousands of IPC calls together). */
export const READ_PARALLEL = 16;

/** `f` over `list` with at most `limit` running at a time; results in list order. */
export async function mapLimit<T, R>(list: readonly T[], limit: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  const worker = async () => { while (next < list.length) { const k = next++; out[k] = await f(list[k]); } };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

/** Read the book's items and their embeds (as the preview does: text fresh, diagrams drawn, raster bytes). */
export async function gatherBook(node: TreeNode, io: Io): Promise<{ items: { item: BookItem; content: string | { error: string } }[]; sources: Map<string, PdfSource> }> {
  const list = bookItems(node);
  const items = await mapLimit(list, READ_PARALLEL, async (item) => ({ item, content: await io.readText(item.path).catch(msg) }));
  const sources = new Map<string, PdfSource>();
  const targets = new Set<string>();
  const book = new Set(list.map((b) => b.path));
  for (const { item, content } of items) if (typeof content === "string" && isMd(item.path)) embedTargets(content).forEach((t) => { if (!book.has(t)) targets.add(t); });
  // Embedded markdown is converted with nested = true: its own embeds are not expanded, so not fetched.
  await mapLimit([...targets], READ_PARALLEL, async (t) => {
    let s: PdfSource;
    if (t.startsWith(SOURCE_KEY)) s = await io.readText(t.slice(SOURCE_KEY.length)).then((content) => ({ content }), msg);
    else {
      const how = embedFetch(t), kind = diagramKind(t);
      s = await (how === "raster" ? io.readBytes(t).then((b) => ({ bytes: new Uint8Array(b) }))
        : how === "diagram" && kind ? io.readText(t).then((x) => io.renderDiagram(kind, x)).then((svg) => ({ svg }))
          : io.readText(t).then((content) => ({ content }))).catch(msg);
    }
    sources.set(t, s);
  });
  return { items, sources };
}

// ---------- request ----------

/** Raw body for `pdf_export`: u32 LE header length, JSON header, picture bytes in order (see `pdf.rs`). */
export function pdfRequest(target: string, overwrite: boolean, source: string, pictures: Pictures): Uint8Array {
  const header = new TextEncoder().encode(JSON.stringify({
    target, overwrite, source, files: pictures.files.map((f) => ({ name: f.name, size: f.data.length })),
  }));
  const total = 4 + header.length + pictures.files.reduce((n, f) => n + f.data.length, 0);
  const body = new Uint8Array(total);
  new DataView(body.buffer).setUint32(0, header.length, true);
  body.set(header, 4);
  let at = 4 + header.length;
  for (const f of pictures.files) { body.set(f.data, at); at += f.data.length; }
  return body;
}

/** C14-12: a folder without text anywhere below it gives no PDF (checked before the save dialog). */
export const nothingToExport = (node: TreeNode) => `“${node.name}” has no text to export`;

export interface PdfReport { path: string; pages: number; bytes: number; warnings: string[] }

/** Whole export of `node` to `target`: gather, convert, compile in Rust. Returns the report and item count. */
export async function exportPdf(node: TreeNode, target: string, overwrite: boolean, io: Io): Promise<{ report: PdfReport; items: number }> {
  if (!isTauri()) throw new Error("PDF export needs the desktop app (not running in Tauri)");
  if (!bookItems(node).length) throw new Error(nothingToExport(node));
  const { items, sources } = await gatherBook(node, io);
  const pictures = new Pictures();
  const warnings: string[] = [];
  const source = bookToTypst(items, { sources, pictures, warnings });
  const report = await invoke<PdfReport>("pdf_export", pdfRequest(target, overwrite, source, pictures));
  return { report: { ...report, warnings: [...warnings, ...report.warnings] }, items: items.length };
}
