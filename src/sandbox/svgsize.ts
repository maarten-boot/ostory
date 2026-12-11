/** Give a rendered diagram a fixed size from its viewBox (Mermaid sets width="100%" + max-width style, which
 *  has no meaning inside an <img>). Only the root <svg> tag is changed. */
export function sizeSvg(svg: string): string {
  const m = /^<svg\b[^>]*>/.exec(svg);
  if (!m) return svg;
  const vb = /\sviewBox="\s*-?[\d.e+-]+[\s,]+-?[\d.e+-]+[\s,]+([\d.e+]+)[\s,]+([\d.e+]+)\s*"/.exec(m[0]);
  if (!vb) return svg;
  const w = Math.ceil(Number(vb[1])), h = Math.ceil(Number(vb[2]));
  if (!(w > 0 && h > 0)) return svg;
  const tag = m[0].replace(/\s(width|height|style)="[^"]*"/g, "").replace(/^<svg/, `<svg width="${w}" height="${h}"`);
  return tag + svg.slice(m[0].length);
}
