import { describe, expect, it } from "vitest";
import { PRESETS, clampRatio, contrastRatio, violations } from "./theme";

describe("theme (S-UI)", () => {
  it("T-UI-01 default is white bg, black text", () => {
    expect(PRESETS.AA.colors["--bg"]).toBe("#ffffff");
    expect(PRESETS.AA.colors["--fg"]).toBe("#000000");
  });
  it("contrast ratio black/white is 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
  it.each(Object.values(PRESETS))("T-UI-02/05 preset $name: all pairs meet minRatio", (t) => {
    expect(violations(t)).toEqual([]);
  });
  it("T-UI-06 custom ratio below 4.5 clamped", () => {
    expect(clampRatio(3)).toBe(4.5);
    expect(clampRatio(NaN)).toBe(4.5);
    expect(clampRatio(30)).toBe(21);
    expect(clampRatio(8)).toBe(8);
  });
});
