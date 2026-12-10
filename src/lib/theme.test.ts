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

import { customTheme, normalizeTheme, themeFor, PRESET_NAMES } from "./theme";

describe("custom ratio and theme settings (S-UI-03/04/05)", () => {
  const ratios = [4.5, 5, 6, 7, 8, 10, 12.5, 15, 18, 19, 20, 20.5, 21];
  it.each(ratios)("T-UI-16 customTheme(%s): all pairs meet ratio, white bg, black text", (r) => {
    const t = customTheme(r);
    expect(t.minRatio).toBe(r);
    expect(t.colors["--bg"]).toBe("#ffffff");
    expect(t.colors["--fg"]).toBe("#000000");
    for (const [fg, bg] of PAIRS) { expect(t.colors[fg]).toMatch(/^#[0-9a-f]{6}$/); expect(t.colors[bg]).toMatch(/^#[0-9a-f]{6}$/); }
    expect(violations(t)).toEqual([]);
  });
  it("T-UI-16 customTheme(21) is pure black/white", () => {
    const c = customTheme(21).colors;
    for (const v of Object.values(c)) expect(["#000000", "#ffffff"]).toContain(v);
  });
  it("T-UI-06 customTheme clamps below 4.5 and above 21", () => {
    expect(customTheme(2).minRatio).toBe(4.5);
    expect(customTheme(99).minRatio).toBe(21);
    expect(violations(customTheme(2))).toEqual([]);
  });
  it("T-UI-04 normalizeTheme: valid config", () => {
    expect(normalizeTheme({ preset: "AAA" })).toEqual({ config: { preset: "AAA", customRatio: 4.5 }, warnings: [] });
    expect(normalizeTheme({ preset: "Custom", customRatio: 9 })).toEqual({ config: { preset: "Custom", customRatio: 9 }, warnings: [] });
    expect(normalizeTheme(undefined)).toEqual({ config: { preset: "AA", customRatio: 4.5 }, warnings: [] });
  });
  it("T-UI-04 normalizeTheme: invalid input → defaults/clamp + warnings", () => {
    const a = normalizeTheme({ preset: "Dark", customRatio: 3 });
    expect(a.config).toEqual({ preset: "AA", customRatio: 4.5 });
    expect(a.warnings).toHaveLength(2);
    expect(normalizeTheme({ customRatio: "high" }).warnings).toHaveLength(1);
    expect(normalizeTheme([]).warnings).toEqual(["theme is not an object; using default"]);
    expect(normalizeTheme({ preset: "Custom", customRatio: 30 }).config.customRatio).toBe(21);
  });
  it.each(PRESET_NAMES)("T-UI-04 themeFor(%s) valid", (p) => {
    expect(violations(themeFor({ preset: p, customRatio: 11 }))).toEqual([]);
  });
});
