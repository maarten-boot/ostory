// S-FUN-47: the parts of wavedrom 3.11.1 (no bundled types) used by the diagram frame.
// Not declared on purpose: eva, evaSource, processAll, editorRefresh (they run WaveJSON as JavaScript or touch the DOM).
declare module "wavedrom" {
  /** onml tree: [tag, attributes?, ...children]. */
  export type Onml = [string, ...unknown[]];
  export type Skins = Record<string, Onml>;
  export function renderAny(index: number, source: object, waveSkin: Skins, notFirstSignal?: boolean, notFirstAssign?: boolean): Onml;
  export const waveSkin: Skins;
  export const onml: { stringify(tree: Onml, indentation?: number): string };
}
declare module "wavedrom/skins/*.js" {
  const skins: import("wavedrom").Skins;
  export default skins;
}
