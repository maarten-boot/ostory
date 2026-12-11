// S-FUN-42: pictures. SVG and raster images are always shown through <img> (data:/blob: URL): the image is an
// isolated document, scripts in SVG never run, external resources are not loaded (S-FUN-26).

const RASTER: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const ext = (p: string) => (/\.([^./]+)$/.exec(p)?.[1] ?? "").toLowerCase();
export const rasterMime = (p: string): string | null => RASTER[ext(p)] ?? null;
export const isRaster = (p: string) => rasterMime(p) !== null;
export const isSvg = (p: string) => ext(p) === "svg";

/** data: URL for SVG source text (UTF-8, base64 so no escaping issues in HTML attributes). */
export function svgDataUrl(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}
