// S-UI-16: per project, the active tab and the item open in each tab, kept in settings.json (`projectState`)
// so a restart continues where the user left off. Untrusted input: validated, invalid parts dropped with a warning.
import { ALL_TABS, type TabName } from "./tabs";

export const KIND_DIR: Record<TabName, string> = { Story: "story", Text: "text", Picture: "picture", Sheet: "sheet", Code: "code" };

export interface ProjectState { active: TabName | null; open: Partial<Record<TabName, string>> }

const isTab = (x: unknown): x is TabName => typeof x === "string" && (ALL_TABS as readonly string[]).includes(x);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Item path that belongs to tab `t`: inside its folder, plain segments only (backend checks again, S-FUN-31). */
export function itemOfTab(t: TabName, p: unknown): p is string {
  if (typeof p !== "string") return false;
  const segs = p.split("/");
  return segs.length >= 2 && segs[0] === KIND_DIR[t] && segs.every((s) => s !== "" && s !== "." && s !== ".." && !/[\\:\0]/.test(s));
}

/** State of project `root` from the raw `projectState` setting. */
export function readProjectState(raw: unknown, root: string): { state: ProjectState; warnings: string[] } {
  const state: ProjectState = { active: null, open: {} };
  const warnings: string[] = [];
  if (raw === undefined) return { state, warnings };
  if (!isObj(raw)) return { state, warnings: ["projectState is not an object; ignored"] };
  const e = raw[root];
  if (e === undefined) return { state, warnings };
  if (!isObj(e)) return { state, warnings: [`projectState for ${root} is not an object; ignored`] };
  if (e.active !== undefined) {
    if (isTab(e.active)) state.active = e.active;
    else warnings.push(`projectState: unknown active tab ignored: ${JSON.stringify(e.active)}`);
  }
  if (e.open !== undefined) {
    if (!isObj(e.open)) warnings.push("projectState: open is not an object; ignored");
    else for (const [k, v] of Object.entries(e.open)) {
      if (!isTab(k)) warnings.push(`projectState: unknown tab ignored: ${k}`);
      else if (!itemOfTab(k, v)) warnings.push(`projectState: invalid item for ${k} ignored: ${JSON.stringify(v)}`);
      else state.open[k] = v;
    }
  }
  return { state, warnings };
}

/** New `projectState` value: `root` set to `state`; entries of projects not in `keep` (recent list) dropped. */
export function writeProjectState(raw: unknown, root: string, state: ProjectState, keep: string[]): Record<string, ProjectState> {
  const out: Record<string, ProjectState> = {};
  if (isObj(raw)) for (const r of keep) if (r !== root && isObj(raw[r])) out[r] = raw[r] as unknown as ProjectState;
  out[root] = { active: state.active, open: { ...state.open } };
  return out;
}
