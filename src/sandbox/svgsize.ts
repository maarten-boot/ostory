/** Give a rendered diagram a fixed size from its viewBox (Mermaid sets width="100%" + max-width style, which
 *  has no meaning inside an <img>). Only the root <svg> tag is changed. Graphviz gives width/height in pt with
 *  a viewBox in pt: shown at pt × 4/3 px (C6-05), like Graphviz's own SVG viewers. */
export function sizeSvg(svg: string): string {
  const m = /^<svg\b[^>]*>/.exec(svg);
  if (!m) return svg;
  const vb = /\sviewBox="\s*-?[\d.e+-]+[\s,]+-?[\d.e+-]+[\s,]+([\d.e+]+)[\s,]+([\d.e+]+)\s*"/.exec(m[0]);
  if (!vb) return svg;
  const scale = /\swidth="[\d.]+pt"/.test(m[0]) ? 4 / 3 : 1;
  const w = Math.ceil(Number(vb[1]) * scale), h = Math.ceil(Number(vb[2]) * scale);
  if (!(w > 0 && h > 0)) return svg;
  const tag = m[0].replace(/\s(width|height|style)="[^"]*"/g, "").replace(/^<svg/, `<svg width="${w}" height="${h}"`);
  return tag + svg.slice(m[0].length);
}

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
    if (/@import/i.test(css) || /url\(\s*["']?(?!#|data:)/i.test(css)) el.remove();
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
    }
  }
  return new XMLSerializer().serializeToString(root);
}

/** S-FUN-45: Pikchr reports an error as text (width < 0) instead of throwing → turn it into an Error. */
export function pikchrResult(r: { svg: string; width: number }): string {
  if (r.width === 0 && !r.svg.trimStart().startsWith("<svg")) throw new Error("empty Pikchr diagram");
  if (r.width < 0 || !r.svg.trimStart().startsWith("<svg")) throw new Error(r.svg.trim() || "Pikchr error");
  return r.svg;
}

const XML_ENTITIES = new Set(["amp", "lt", "gt", "quot", "apos"]);
/** S-FUN-45: Pikchr passes HTML entities in labels through (`&rarr;`, `&nbsp;`), but SVG shown through <img> is
 *  XML, which only knows the 5 XML entities: one `&nbsp;` would make the whole picture invalid. Named entities
 *  become numeric references; an unknown name is shown literally (`&amp;name;`). `decode` maps a name to its
 *  text or null (in the frame: the HTML parser). */
export function htmlEntitiesToXml(svg: string, decode: (name: string) => string | null): string {
  return svg.replace(/&([A-Za-z][A-Za-z0-9]{0,31});/g, (all, name: string) => {
    if (XML_ENTITIES.has(name)) return all;
    const s = decode(name);
    if (!s) return `&amp;${name};`;
    return Array.from(s, (c) => `&#${c.codePointAt(0)};`).join("");
  });
}
