/** C7-07: longest side of a rendered diagram in px. */
export const MAX_SIDE = 20000;

/** Give a rendered diagram a fixed size from its viewBox (Mermaid sets width="100%" + max-width style, which
 *  has no meaning inside an <img>). Only the root <svg> tag is changed. Graphviz gives width/height in pt with
 *  a viewBox in pt: shown at pt × 4/3 px (C6-05), like Graphviz's own SVG viewers. */
export function sizeSvg(svg: string): string {
  const m = /^<svg\b[^>]*>/.exec(svg);
  if (!m) return svg;
  const vb = /\sviewBox="\s*-?[\d.e+-]+[\s,]+-?[\d.e+-]+[\s,]+([\d.e+]+)[\s,]+([\d.e+]+)\s*"/.exec(m[0]);
  if (!vb) return svg;
  const scale = /\swidth="[\d.]+pt"/.test(m[0]) ? 4 / 3 : 1;
  let w = Number(vb[1]) * scale, h = Number(vb[2]) * scale;
  if (!(w > 0 && h > 0)) return svg;
  // C7-07: huge coordinates would give a huge image; keep the ratio, longest side at most MAX_SIDE px.
  const shrink = Math.min(1, MAX_SIDE / Math.max(w, h));
  w = Math.max(1, Math.ceil(w * shrink)); h = Math.max(1, Math.ceil(h * shrink));
  const tag = m[0].replace(/\s(width|height|style)="[^"]*"/g, "").replace(/^<svg/, `<svg width="${w}" height="${h}"`);
  return tag + svg.slice(m[0].length);
}

/** CSS text that loads something: @import, or url(…) other than a same-document (#id) or data: reference. */
const loadsCss = (css: string) => /@import/i.test(css) || /url\(\s*["']?(?!#|data:)/i.test(css);

/** Defence in depth for renderer output (S-FUN-44): parse as SVG, drop scripts, HTML islands, embedded images,
 *  loading stylesheets, link/handler animations, event handlers, and every link except same-document
 *  references (`#id`). Returns the root <svg> element as text
 *  (no XML prolog or DOCTYPE). Throws if the output is not well-formed SVG. Needs DOMParser (frame only). */
export function cleanSvg(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.getElementsByTagName("parsererror").length) throw new Error("renderer output is not valid SVG");
  for (const el of Array.from(root.querySelectorAll("script, foreignObject, iframe, object, embed, image"))) el.remove();
  // C6-04: stylesheets that load anything (other than same-document or data: references) …
  for (const el of Array.from(root.querySelectorAll("style"))) {
    const css = el.textContent ?? "";
    if (loadsCss(css)) el.remove();
  }
  // … and animations that would change links or event handlers.
  for (const el of Array.from(root.querySelectorAll("animate, set, animateTransform, animateMotion, discard"))) {
    const target = (el.getAttribute("attributeName") ?? "").toLowerCase();
    if (target === "href" || target.endsWith(":href") || target.startsWith("on")) el.remove();
  }
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const a of Array.from(el.attributes)) {
      const name = a.name.toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(a.name);
      else if ((name === "href" || name.endsWith(":href")) && !a.value.trim().startsWith("#")) el.removeAttribute(a.name);
      // C7-05: presentation attributes and style="" that load something (fill="url(https://…)", @import).
      // C8-01: fill/stroke become "none" (removed, the shape would inherit the parent's paint: dark or black).
      else if (loadsCss(a.value)) {
        if (name === "fill" || name === "stroke") el.setAttribute(a.name, "none");
        else el.removeAttribute(a.name);
      }
    }
  }
  return new XMLSerializer().serializeToString(root);
}

/** S-FUN-45: Pikchr reports an error as text (width < 0) instead of throwing → turn it into an Error.
 *  `print` output comes before the <svg> (C7-01) and is not shown. */
export function pikchrResult(r: { svg: string; width: number }): string {
  const at = r.svg.indexOf("<svg");
  if (r.width === 0 && at < 0) throw new Error("empty Pikchr diagram");
  if (r.width < 0 || at < 0) throw new Error(r.svg.trim() || "Pikchr error");
  return r.svg.slice(at);
}

/** S-FUN-46: nomnoml draws an empty diagram (no nodes) as a 0-wide SVG → an Error instead of an invisible picture.
 *  C8-02: the viewBox holds raw JS numbers (`4e+300` for huge sizes) → parsed as numbers, not digits. */
export function nomnomlResult(svg: string): string {
  const vb = /^<svg\b[^>]*\sviewBox="\s*\S+\s+\S+\s+(\S+)\s+(\S+)\s*"/.exec(svg);
  const w = Number(vb?.[1]), h = Number(vb?.[2]);
  if (w === Infinity || h === Infinity) throw new Error("nomnoml diagram too large"); // huge finite sizes: sizeSvg caps them
  if (!(w > 0 && h > 0)) throw new Error("empty nomnoml diagram");
  return svg;
}

/** C8-03: a character XML does not allow (control characters, lone surrogates) anywhere in the source would make the
 *  output invalid (nomnoml copies the source into <desc>) → clear error with code point and line instead. */
export function checkXmlText(text: string): void {
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text.codePointAt(i)!;
    if (c > 0xffff) i++;
    if (c === 0xa) line++;
    else if (!xmlChar(c)) throw new Error(`invalid character in diagram (U+${c.toString(16).toUpperCase().padStart(4, "0")}, line ${line})`);
  }
}

const XML_ENTITIES = new Set(["amp", "lt", "gt", "quot", "apos"]);
/** XML 1.0 Char production. */
const xmlChar = (c: number) =>
  c === 0x9 || c === 0xa || c === 0xd || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || (c >= 0x10000 && c <= 0x10ffff);
/** S-FUN-45: Pikchr passes HTML entities in labels through (`&rarr;`, `&nbsp;`), but SVG shown through <img> is
 *  XML, which only knows the 5 XML entities: one `&nbsp;` would make the whole picture invalid. Named entities
 *  become numeric references; an unknown name (any length, C7-03) and a numeric reference to a character XML
 *  does not allow (`&#11;`, `&#55296;`, C7-02) are shown literally (`&amp;…;`). `decode` maps a name to its text
 *  or null (in the frame: the HTML parser). */
export function htmlEntitiesToXml(svg: string, decode: (name: string) => string | null): string {
  return svg.replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/g, (all, ref: string) => {
    if (ref.startsWith("#")) {
      const hex = ref[1] === "x" || ref[1] === "X";
      const digits = ref.slice(hex ? 2 : 1);
      const c = digits.length > 8 ? NaN : parseInt(digits, hex ? 16 : 10);
      return xmlChar(c) ? all : `&amp;${ref};`;
    }
    if (XML_ENTITIES.has(ref)) return all;
    const s = decode(ref);
    const cps = s ? Array.from(s, (ch) => ch.codePointAt(0) ?? -1) : [];
    if (!cps.length || !cps.every(xmlChar)) return `&amp;${ref};`;
    return cps.map((c) => `&#${c};`).join("");
  });
}
