// S-UI-06..10: configurable top-level tab order and visibility.

export const ALL_TABS = ["Story", "Text", "Picture", "Sheet", "Code"] as const;
export type TabName = (typeof ALL_TABS)[number];
export const DEFAULT_ORDER: TabName[] = [...ALL_TABS]; // S-UI-09
export const UNHIDEABLE: TabName = "Story"; // S-UI-08

export interface TabConfig {
  order: TabName[];
  hidden: TabName[];
}

export interface RawTabConfig {
  order?: unknown;
  hidden?: unknown;
}

const isTab = (x: unknown): x is TabName => typeof x === "string" && (ALL_TABS as readonly string[]).includes(x);

/** S-UI-10: drop unknown/duplicate names, append missing tabs, never hide Story. */
export function normalize(raw: RawTabConfig | undefined): { config: TabConfig; warnings: string[] } {
  const warnings: string[] = [];
  const order: TabName[] = [];
  const rawOrder = Array.isArray(raw?.order) ? raw!.order : raw?.order === undefined ? [] : (warnings.push("tabs.order is not a list; using default"), []);
  for (const x of rawOrder as unknown[]) {
    if (!isTab(x)) warnings.push(`unknown tab in tabs.order ignored: ${JSON.stringify(x)}`);
    else if (order.includes(x)) warnings.push(`duplicate tab in tabs.order ignored: ${x}`);
    else order.push(x);
  }
  for (const t of DEFAULT_ORDER) {
    if (!order.includes(t)) {
      if (rawOrder.length) warnings.push(`tab missing from tabs.order, appended: ${t}`);
      order.push(t);
    }
  }
  const hidden: TabName[] = [];
  const rawHidden = Array.isArray(raw?.hidden) ? raw!.hidden : [];
  for (const x of rawHidden as unknown[]) {
    if (!isTab(x)) warnings.push(`unknown tab in tabs.hidden ignored: ${JSON.stringify(x)}`);
    else if (x === UNHIDEABLE) warnings.push(`${UNHIDEABLE} tab cannot be hidden`);
    else if (!hidden.includes(x)) hidden.push(x);
  }
  return { config: { order, hidden }, warnings };
}

/** Move tab `name` to the position of `target` (S-UI-06, drag and drop / keyboard). */
export function moveTab(order: TabName[], name: TabName, target: TabName): TabName[] {
  if (name === target) return order;
  const out = order.filter((t) => t !== name);
  const at = out.indexOf(target);
  const from = order.indexOf(name), to = order.indexOf(target);
  out.splice(from < to ? at + 1 : at, 0, name);
  return out;
}

/** Move tab one step left (-1) or right (+1) past the next *visible* tab (B-01). */
export function shiftTab(order: TabName[], name: TabName, dir: -1 | 1, hidden: TabName[] = []): TabName[] {
  const i = order.indexOf(name);
  if (i < 0) return order;
  let j = i + dir;
  while (j >= 0 && j < order.length && hidden.includes(order[j])) j += dir;
  if (j < 0 || j >= order.length) return order;
  const out = order.filter((t) => t !== name);
  const at = out.indexOf(order[j]);
  out.splice(dir > 0 ? at + 1 : at, 0, name);
  return out;
}

export function setHidden(cfg: TabConfig, name: TabName, hide: boolean): TabConfig {
  if (name === UNHIDEABLE) return cfg;
  const hidden = hide ? [...new Set([...cfg.hidden, name])] : cfg.hidden.filter((t) => t !== name);
  return { ...cfg, hidden };
}

export function visibleTabs(cfg: TabConfig): TabName[] {
  return cfg.order.filter((t) => !cfg.hidden.includes(t));
}
