// S-FUN-04: markdown preview. S-FUN-35: `@embed` lines. Raw HTML disabled (untrusted content, S-FUN-26).
import MarkdownIt from "markdown-it";
import { isRaster, isSvg, svgDataUrl } from "./picture";
import { isDiagram } from "./diagram";

export interface Embed { path: string; name: string | null; show: "code" | "output" | "both" | null }

const KIND_DIRS = ["story", "text", "picture", "sheet", "code"];
const SEG = /^[^\\:\0/]+$/;

/** Parse an `@embed <tab-folder>/<path>[#name] [show=code|output|both]` line; null if not a valid embed. */
export function parseEmbed(line: string): Embed | { error: string } | null {
  const m = /^@embed(?:\s+(.*))?$/.exec(line.trim());
  if (!m) return null;
  const parts = (m[1] ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { error: "@embed needs a path" };
  const [target, ...opts] = parts;
  const hashes = target.split("#");
  if (hashes.length > 2) return { error: `more than one # in embed target: ${target}` }; // C3-08
  const [path, name = null] = hashes as [string, string?];
  const segs = path.split("/");
  if (segs.length < 2 || !KIND_DIRS.includes(segs[0]) || segs.some((s) => s === "." || s === ".." || !SEG.test(s))) {
    return { error: `invalid embed path: ${path}` };
  }
  let show: Embed["show"] = null;
  for (const o of opts) {
    const sm = /^show=(code|output|both)$/.exec(o);
    if (!sm) return { error: `unknown embed option: ${o}` };
    show = sm[1] as Embed["show"];
  }
  return { path, name: name || null, show };
}

export function createMarkdown() {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
  // Block rule: a paragraph line starting with @embed becomes an embed placeholder (rendered later by the embed feature).
  md.block.ruler.before("paragraph", "ost_embed", (state, startLine, _endLine, silent) => {
    const pos = state.bMarks[startLine] + state.tShift[startLine];
    const line = state.src.slice(pos, state.eMarks[startLine]);
    if (!line.startsWith("@embed")) return false;
    const e = parseEmbed(line);
    if (!e) return false;
    if (silent) return true;
    const tok = state.push("ost_embed", "div", 0);
    tok.meta = { embed: e };
    tok.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  }, { alt: ["paragraph"] }); // C3-08: an @embed line also ends a running paragraph
  md.renderer.rules.ost_embed = (tokens, i, _opts, env) => {
    const e = (tokens[i].meta as { embed: Embed | { error: string } }).embed;
    return renderEmbed(md, e, (env ?? {}) as RenderEnv);
  };
  return md;
}

// ---------- embed rendering (S-FUN-41) ----------

/** Content of an embed target as fetched by the caller (Editor) before rendering: text content, an image URL
 *  (raster: blob:, Mermaid: rendered SVG as data:), or a read/render error. */
export type EmbedSource = { content: string } | { url: string } | { error: string };
export interface RenderEnv {
  [key: PropertyKey]: unknown;
  /** path → fetched content; missing path = still loading. */
  sources?: ReadonlyMap<string, EmbedSource>;
  /** true while rendering an embedded markdown item: its own embeds are not expanded (depth 1). */
  nested?: boolean;
}

/** Folders whose items are shown as text (markdown or code). Pictures: isImage below; sheets later. */
export const TEXT_EMBED_DIRS = ["story", "text", "code"];
/** Picture embeds shown as images (S-FUN-42, diagrams S-FUN-43..47); other picture formats (draw.io) later. */
const isImage = (p: string) => p.startsWith("picture/") && (isSvg(p) || isRaster(p) || isDiagram(p));
/** S-FUN-48: a text picture (SVG, diagram source) embedded with `show=code|both` also needs its source text. Its
 *  sources entry is keyed `src:<path>` (paths cannot hold ":"), next to the `<path>` entry of the drawn picture. */
export const SOURCE_KEY = "src:";
const pictureShowsCode = (e: Embed) => e.show === "code" || e.show === "both";
const pictureShowsImage = (e: Embed) => e.show !== "code";

/** How the Editor fetches an embed target (C6-01): raster bytes, diagram rendered in the sandbox (only under
 *  `picture/` — `code/graph.dot` stays code), or text. */
export function embedFetch(p: string): "raster" | "diagram" | "text" {
  if (!isImage(p)) return "text";
  if (isRaster(p)) return "raster";
  return isDiagram(p) ? "diagram" : "text";
}
const isMdPath = (p: string) => /\.(md|markdown)$/i.test(p);

const BEGIN = /^\s*(?:#|\/\/|--|;|%|\/\*|<!--)\s*ost:begin\s+(\S+)/;
const END = /^\s*(?:#|\/\/|--|;|%|\/\*|<!--)\s*ost:end\b/;

/**
 * Part of a text between `<comment> ost:begin <name>` and its `<comment> ost:end` (S-FUN-10), marker lines excluded.
 * Any common line-comment start works (#, //, --, ;, %, /*, <!--). Markers may nest; other markers inside are dropped.
 */
export function extractMarker(text: string, name: string): string | { error: string } {
  const lines = text.split("\n");
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = BEGIN.exec(lines[i]);
    // C4-06: `/*ost:begin x*/`, `<!--ost:begin x-->` — closer glued to the name is not part of it.
    if (m && m[1].replace(/(\*\/|-->)$/, "") === name) {
      if (start >= 0) return { error: `marker "${name}" defined more than once` };
      start = i;
    }
  }
  if (start < 0) return { error: `marker "${name}" not found` };
  const out: string[] = [];
  let depth = 0;
  for (let i = start + 1; i < lines.length; i++) {
    if (BEGIN.test(lines[i])) { depth++; continue; }
    if (END.test(lines[i])) {
      if (depth === 0) return out.join("\n");
      depth--; continue;
    }
    out.push(lines[i]);
  }
  return { error: `marker "${name}" has no ost:end` };
}

/** The parts of a markdown-it instance renderEmbed needs. */
interface Md { render(src: string, env?: RenderEnv): string; utils: { escapeHtml(s: string): string } }

function renderEmbed(md: Md, e: Embed | { error: string }, env: RenderEnv): string {
  const esc = md.utils.escapeHtml;
  const box = (cls: string, body: string, path?: string) =>
    `<div class="embed${cls}" role="note"${path ? ` data-path="${esc(path)}"` : ""}>${body}</div>\n`;
  if ("error" in e) return box(" embed-error", `⚠ ${esc(e.error)}`);
  const label = esc(e.path + (e.name ? `#${e.name}` : ""));
  const top = e.path.split("/")[0];
  if (env.nested) return box("", `⧉ ${label} — nested embed, not expanded`, e.path);
  const image = isImage(e.path);
  if (!TEXT_EMBED_DIRS.includes(top) && !image) {
    const what = top === "picture" ? `.${e.path.split(".").pop()} pictures` : `${top} embeds`;
    return box("", `⧉ ${label} — ${esc(what)} not rendered yet`, e.path);
  }
  const caption = `<div class="embed-caption">⧉ ${label}</div>`;
  const codeBlock = (part: string) => `<pre><code>${esc(part.endsWith("\n") ? part : part + "\n")}</code></pre>`;
  if (image) {
    // S-FUN-48: show=code → source as code block (markers allowed), show=both → picture + source, else picture.
    if (isRaster(e.path) && pictureShowsCode(e)) return box(" embed-error", `⚠ ${label}: raster pictures have no source to show (show=code|both)`, e.path);
    if (e.name && e.show !== "code") return box(" embed-error", `⚠ ${label}: markers (#name) on pictures only with show=code`, e.path);
    let img = "", code = "", imgError = "";
    if (pictureShowsImage(e)) {
      const src = env.sources?.get(e.path);
      if (!src) return box("", `⧉ ${label} — loading…`, e.path);
      // Diagrams: the Editor renders them in the sandbox and passes a data: URL; source text is never shown as SVG.
      const url = "error" in src || (!("url" in src) && isDiagram(e.path)) ? "" : "url" in src ? src.url : svgDataUrl(src.content);
      if ("error" in src) imgError = src.error;
      else if (!url) imgError = "diagram not rendered";
      // blob: URLs come from the Editor (createObjectURL); data: from svgDataUrl. Anything else is refused.
      else if (!/^(blob:|data:image\/svg\+xml;base64,)/.test(url)) imgError = "invalid image source";
      else img = `<img src="${esc(url)}" alt="${label}">`;
      // C9-05: with show=both the source is still shown below the error (that is when it helps most).
      if (imgError && !pictureShowsCode(e)) return box(" embed-error", `⚠ ${label}: ${esc(imgError)}`, e.path);
    }
    if (pictureShowsCode(e)) {
      const src = env.sources?.get(SOURCE_KEY + e.path);
      if (!src) return box("", `⧉ ${label} — loading…`, e.path);
      if ("error" in src) return box(" embed-error", `⚠ ${label}: ${esc(src.error)}`, e.path);
      if (!("content" in src)) return box(" embed-error", `⚠ ${label}: not a text item`, e.path);
      const part = e.name ? extractMarker(src.content, e.name) : src.content;
      if (typeof part !== "string") return box(" embed-error", `⚠ ${label}: ${esc(part.error)}`, e.path);
      code = codeBlock(part);
    }
    if (imgError) return box(" embed-error embed-code", `<div class="embed-caption">⚠ ${label}: ${esc(imgError)}</div>` + code, e.path);
    return box(code ? (img ? " embed-img embed-code" : " embed-code") : " embed-img", caption + img + code, e.path);
  }
  const src = env.sources?.get(e.path);
  if (!src) return box("", `⧉ ${label} — loading…`, e.path);
  if ("error" in src) return box(" embed-error", `⚠ ${label}: ${esc(src.error)}`, e.path);
  if (!("content" in src)) return box(" embed-error", `⚠ ${label}: not a text item`, e.path);
  const part = e.name ? extractMarker(src.content, e.name) : src.content;
  if (typeof part !== "string") return box(" embed-error", `⚠ ${label}: ${esc(part.error)}`, e.path);
  if (isMdPath(e.path) && e.show == null) {
    return box(" embed-md", caption + md.render(part, { ...env, nested: true }), e.path);
  }
  // Code (or text shown as code). Output needs code execution (S-FUN-12, later).
  const show = e.show ?? "code";
  const code = show === "output" ? "" : codeBlock(part);
  const out = show === "code" ? "" : `<div class="embed-output">output: not available yet (code execution comes later)</div>`;
  return box(" embed-code", caption + code + out, e.path);
}

const targetsMd = createMarkdown();

/** Embed targets of a document to fetch before rendering: item paths, and `src:<path>` for the source text of
 *  a text picture shown with show=code|both (S-FUN-48; a picture only shown as code is not drawn). */
export function embedTargets(src: string): string[] {
  const out = new Set<string>();
  // C14-17: from the parsed tokens, so embeds inside lists and quotes are fetched too (same rule as rendering)
  for (const t of targetsMd.parse(src, {})) {
    if (t.type !== "ost_embed") continue;
    const e = (t.meta as { embed: Embed | { error: string } }).embed;
    if ("error" in e) continue;
    if (TEXT_EMBED_DIRS.includes(e.path.split("/")[0])) out.add(e.path);
    else if (isImage(e.path)) {
      if (pictureShowsImage(e)) out.add(e.path);
      if (pictureShowsCode(e) && !isRaster(e.path)) out.add(SOURCE_KEY + e.path);
    }
  }
  return [...out];
}

const shared = createMarkdown();
export const renderMarkdown = (src: string, env: RenderEnv = {}): string => shared.render(src, env as Record<PropertyKey, unknown>);
