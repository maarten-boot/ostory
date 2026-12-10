// S-UI-01..05: white background, black text, WCAG contrast >= 4.5:1, presets.

export type Rgb = [number, number, number];

export interface Theme {
  name: string;
  minRatio: number;
  colors: Record<string, string>; // CSS var name -> #rrggbb
}

/** Foreground/background pairs that must meet minRatio (S-UI-02). */
export const PAIRS: [fg: string, bg: string][] = [
  ["--fg", "--bg"],
  ["--fg-muted", "--bg"],
  ["--fg", "--bg-panel"],
  ["--fg-muted", "--bg-panel"],
  ["--accent", "--bg"],
  ["--border", "--bg"],
  ["--focus", "--bg"],
  ["--fg-selected", "--bg-selected"],
  ["--border", "--bg-panel"],
  ["--accent", "--bg-panel"],
  ["--focus", "--bg-panel"],
  ["--fg-disabled", "--bg"],
  ["--fg-disabled", "--bg-panel"],
];

export const MIN_RATIO_FLOOR = 4.5; // S-UI-05

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Clamp a user-supplied custom ratio to [4.5, 21] (S-UI-05). */
export function clampRatio(r: number): number {
  if (!Number.isFinite(r)) return MIN_RATIO_FLOOR;
  return Math.min(21, Math.max(MIN_RATIO_FLOOR, r));
}

export const PRESETS: Record<"AA" | "AAA" | "Max", Theme> = {
  AA: {
    name: "AA",
    minRatio: 4.5,
    colors: {
      "--bg": "#ffffff",
      "--bg-panel": "#f3f3f3",
      "--fg": "#000000",
      "--fg-muted": "#595959",
      "--accent": "#0050a0",
      "--border": "#6e6e6e",
      "--focus": "#000000",
      "--fg-disabled": "#595959",
      "--bg-selected": "#0050a0",
      "--fg-selected": "#ffffff",
    },
  },
  AAA: {
    name: "AAA",
    minRatio: 7,
    colors: {
      "--bg": "#ffffff",
      "--bg-panel": "#f7f7f7",
      "--fg": "#000000",
      "--fg-muted": "#3d3d3d",
      "--accent": "#003a75",
      "--border": "#3d3d3d",
      "--focus": "#000000",
      "--fg-disabled": "#3d3d3d",
      "--bg-selected": "#003a75",
      "--fg-selected": "#ffffff",
    },
  },
  Max: {
    name: "Max",
    minRatio: 21,
    colors: {
      "--bg": "#ffffff",
      "--bg-panel": "#ffffff",
      "--fg": "#000000",
      "--fg-muted": "#000000",
      "--accent": "#000000",
      "--border": "#000000",
      "--focus": "#000000",
      "--fg-disabled": "#000000",
      "--bg-selected": "#000000",
      "--fg-selected": "#ffffff",
    },
  },
};

/** Returns pairs that fail the theme's minRatio. Empty = valid. */
export function violations(t: Theme): { pair: [string, string]; ratio: number }[] {
  return PAIRS.map((pair) => ({ pair, ratio: contrastRatio(t.colors[pair[0]], t.colors[pair[1]]) }))
    .filter((v) => v.ratio + 1e-9 < Math.max(t.minRatio, MIN_RATIO_FLOOR));
}

export function applyTheme(el: HTMLElement, t: Theme): void {
  for (const [k, v] of Object.entries(t.colors)) el.style.setProperty(k, v);
}

// ---- Custom ratio (S-UI-04) and theme settings (S-UI-03) ----

const toHex = (c: Rgb) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
const minContrast = (hex: string, against: string[]) => Math.min(...against.map((b) => contrastRatio(hex, b)));

/** Lightest shade of `hex` (scaled toward black, floor-rounded) with contrast >= r against every colour in `against`. */
export function darkenToRatio(hex: string, against: string[], r: number): string {
  const base = hexToRgb(hex);
  const shade = (k: number) => toHex(base.map((v) => Math.floor(v * k)) as Rgb);
  if (minContrast(shade(1), against) >= r) return shade(1);
  let lo = 0, hi = 1; // lo always passes (black vs light backgrounds)
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (minContrast(shade(mid), against) >= r) lo = mid; else hi = mid;
  }
  return shade(lo);
}

/** Darkest grey >= `start` lightness so that black text on it reaches ratio r (ceil-rounded toward white). */
export function lightenToRatio(hex: string, r: number): string {
  const base = hexToRgb(hex);
  const tint = (k: number) => toHex(base.map((v) => Math.min(255, Math.ceil(v + (255 - v) * k))) as Rgb);
  if (contrastRatio(tint(0), "#000000") >= r) return tint(0);
  let lo = 0, hi = 1; // hi always passes (white)
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(tint(mid), "#000000") >= r) hi = mid; else lo = mid;
  }
  return tint(hi);
}

/** Theme meeting a custom minimum ratio (clamped to 4.5..21). Same palette as AA, darkened as needed. */
export function customTheme(ratio: number): Theme {
  const r = clampRatio(ratio);
  const bg = "#ffffff";
  const panel = lightenToRatio(PRESETS.AA.colors["--bg-panel"], r);
  const both = [bg, panel];
  const grey = (h: string) => darkenToRatio(h, both, r);
  const accent = darkenToRatio(PRESETS.AA.colors["--accent"], [...both, "#ffffff"], r);
  return {
    name: "Custom",
    minRatio: r,
    colors: {
      "--bg": bg,
      "--bg-panel": panel,
      "--fg": "#000000",
      "--fg-muted": grey("#767676"),
      "--accent": accent,
      "--border": grey("#767676"),
      "--focus": "#000000",
      "--fg-disabled": grey("#767676"),
      "--bg-selected": accent,
      "--fg-selected": "#ffffff",
    },
  };
}

export const PRESET_NAMES = ["AA", "AAA", "Max", "Custom"] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export interface ThemeConfig {
  preset: PresetName;
  customRatio: number;
}

export const DEFAULT_THEME: ThemeConfig = { preset: "AA", customRatio: 4.5 };

/** Tolerant parse of settings.theme (S-UI-03/05): unknown preset -> AA, ratio clamped, warnings emitted. */
export function normalizeTheme(raw: unknown): { config: ThemeConfig; warnings: string[] } {
  const warnings: string[] = [];
  if (raw === undefined) return { config: { ...DEFAULT_THEME }, warnings };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { config: { ...DEFAULT_THEME }, warnings: ["theme is not an object; using default"] };
  }
  const o = raw as { preset?: unknown; customRatio?: unknown };
  let preset: PresetName = DEFAULT_THEME.preset;
  if (o.preset !== undefined) {
    if ((PRESET_NAMES as readonly unknown[]).includes(o.preset)) preset = o.preset as PresetName;
    else warnings.push(`unknown theme.preset ignored: ${JSON.stringify(o.preset)}; using AA`);
  }
  let customRatio = DEFAULT_THEME.customRatio;
  if (o.customRatio !== undefined) {
    if (typeof o.customRatio !== "number" || !Number.isFinite(o.customRatio)) {
      warnings.push(`theme.customRatio is not a number: ${JSON.stringify(o.customRatio)}; using 4.5`);
    } else {
      customRatio = clampRatio(o.customRatio);
      if (customRatio !== o.customRatio) warnings.push(`theme.customRatio ${o.customRatio} out of range 4.5..21; using ${customRatio}`);
    }
  }
  return { config: { preset, customRatio }, warnings };
}

export function themeFor(c: ThemeConfig): Theme {
  return c.preset === "Custom" ? customTheme(c.customRatio) : PRESETS[c.preset];
}
