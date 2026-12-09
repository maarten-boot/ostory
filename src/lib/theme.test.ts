import { describe, expect, it } from "vitest";
import { PAIRS, PRESETS, clampRatio, contrastRatio, violations } from "./theme";

describe("theme (S-UI)", () => {
  it("T-UI-01 default is white bg, black text", () => {
    expect(PRESETS.AA.colors["--bg"]).toBe("#ffffff");
    expect(PRESETS.AA.colors["--fg"]).toBe("#000000");
  });
  it("T-UI-14 contrast formula: black/white is 21, equal colours 1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
    expect(contrastRatio("#ffffff", "#767676")).toBeCloseTo(4.54, 2);
  });
  it.each(Object.values(PRESETS))("T-UI-02 preset $name defines every colour used in PAIRS", (t) => {
    for (const [fg, bg] of PAIRS) { expect(t.colors[fg]).toMatch(/^#[0-9a-f]{6}$/); expect(t.colors[bg]).toMatch(/^#[0-9a-f]{6}$/); }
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
