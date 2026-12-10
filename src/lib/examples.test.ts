// X-01/X-02: Spec examples E-01, E-03, E-04 are read from Spec.md itself, so doc and code cannot drift.
import { describe, expect, it } from "vitest";
import { normalize, visibleTabs, type RawTabConfig } from "./tabs";
import { normalizeTheme } from "./theme";

const spec = Object.values(
  import.meta.glob<string>("../../architecture/Spec.md", { query: "?raw", import: "default", eager: true }),
)[0];

/** First ```json block after the line containing `label`. */
function example(label: string): Record<string, unknown> {
  const at = spec.indexOf(label);
  if (at < 0) throw new Error(`example ${label} not found in Spec.md`);
  const m = /```json\n([\s\S]*?)```/.exec(spec.slice(at));
  if (!m) throw new Error(`no json block after ${label}`);
  return JSON.parse(m[1]);
}

describe("Spec examples", () => {
  it("E-01 tabs with errors → documented order, hidden, 6 warnings", () => {
    const n = normalize(example("(E-01)").tabs as RawTabConfig);
    expect(n.config.order).toEqual(["Code", "Story", "Text", "Picture", "Sheet"]);
    expect(n.config.hidden).toEqual(["Sheet"]);
    expect(n.warnings).toHaveLength(6);
  });
  it("E-03 settings.json example → order, hidden Sheet, Custom 9, no warnings", () => {
    const ex = example("(E-03");
    const n = normalize(ex.tabs as RawTabConfig);
    expect(visibleTabs(n.config)).toEqual(["Story", "Code", "Text", "Picture"]);
    expect(n.config.hidden).toEqual(["Sheet"]);
    expect(n.warnings).toEqual([]);
    expect(normalizeTheme(ex.theme)).toEqual({ config: { preset: "Custom", customRatio: 9 }, warnings: [] });
  });
  it("E-04 invalid theme → AA, 4.5, documented warnings", () => {
    const t = normalizeTheme(example("(E-04").theme);
    expect(t.config).toEqual({ preset: "AA", customRatio: 4.5 });
    expect(t.warnings).toEqual([
      'unknown theme.preset ignored: "Dark"; using AA',
      "theme.customRatio 3 out of range 4.5..21; using 4.5",
    ]);
    for (const w of t.warnings) expect(spec).toContain(`- ${w}`);
  });
});
