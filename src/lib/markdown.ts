// S-FUN-04: markdown preview. S-FUN-35: `@embed` lines. Raw HTML disabled (untrusted content, S-FUN-26).
import MarkdownIt from "markdown-it";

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
  md.renderer.rules.ost_embed = (tokens, i) => {
    const e = (tokens[i].meta as { embed: Embed | { error: string } }).embed;
    const esc = md.utils.escapeHtml;
    if ("error" in e) return `<div class="embed embed-error" role="note">⚠ ${esc(e.error)}</div>\n`;
    const label = e.path + (e.name ? `#${e.name}` : "") + (e.show ? ` (${e.show})` : "");
    return `<div class="embed" role="note" data-path="${esc(e.path)}">⧉ embed: ${esc(label)} — not rendered yet</div>\n`;
  };
  return md;
}

const shared = createMarkdown();
export const renderMarkdown = (src: string): string => shared.render(src);
