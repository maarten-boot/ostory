import { describe, expect, it } from "vitest";
import { isRaster, isSvg, rasterMime, svgDataUrl } from "./picture";

describe("T-PIC-01 picture helpers (S-FUN-42)", () => {
  it("types by extension", () => {
    expect(rasterMime("picture/a.PNG")).toBe("image/png");
    expect(rasterMime("picture/a.jpeg")).toBe("image/jpeg");
    expect(isRaster("picture/a.webp")).toBe(true);
    expect(isRaster("picture/a.svg")).toBe(false);
    expect(isSvg("picture/d.svg")).toBe(true);
    expect(isRaster("picture/png")).toBe(false);
  });
  it("svgDataUrl is base64 UTF-8 and round-trips", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>héllo "x" <</text></svg>';
    const u = svgDataUrl(svg);
    expect(u.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect(u).not.toMatch(/["<> ]/);
    const bin = atob(u.split(",")[1]);
    expect(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))).toBe(svg);
    expect(svgDataUrl("x".repeat(100000)).length).toBeGreaterThan(100000);
  });
});
