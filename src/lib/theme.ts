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
