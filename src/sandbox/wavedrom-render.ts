// S-FUN-47: WaveDrom pipeline, without DOM so unit tests can run it with the real package. The frame passes the
// lazily loaded modules in. WaveJSON is parsed as data with JSON5, never run as JavaScript (wavedrom's own
// eva/evaSource use `new Function`, F-17 review). Rich-text labels (onml arrays) reach the SVG after wavedrom's
// blocklist sanitiser; cleanSvg/sizeSvg in the frame do the rest.
import type { Onml, Skins } from "wavedrom";
import { checkXmlText, wavedromResult, wavedromSource } from "./svgsize";

export type WaveDromLib = { renderAny(index: number, source: object, skins: Skins): Onml; onml: { stringify(tree: Onml): string } };

/** Skins in an object without prototype: `config.skin: "constructor"` must not find Object.prototype members. */
export function skinTable(...sets: Skins[]): Skins {
  return Object.assign(Object.create(null) as Skins, ...sets);
}

export function wavedromSvg(text: string, wd: WaveDromLib, skins: Skins, parse: (t: string) => unknown): string {
  checkXmlText(text);
  const source = wavedromSource(parse(text));
  let svg: string;
  try { svg = wd.onml.stringify(wd.renderAny(0, source, skins)); }
  catch (e) {
    if (e instanceof TypeError) throw new Error(`WaveDrom error (unexpected value in the diagram?): ${e.message}`);
    throw e;
  }
  checkXmlText(svg, false); // JSON5 escapes ("\u0001") become real characters after the source check
  return wavedromResult(svg);
}
