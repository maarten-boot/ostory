// S-FUN-16, S-FUN-29..35: project open/create/tree via Tauri; pure helpers are unit-tested.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { TabName } from "./tabs";

export interface Manifest {
  format: number;
  name: string;
  tabs: unknown | null; // raw [tabs] table, normalised with tabs.normalize (S-UI-07/10)
  run: { timeout_s: number; network: boolean };
  vcs: { autocommit_min: number };
}
export interface ProjectInfo { root: string; manifest: Manifest; warnings: string[] }
export interface TreeNode { name: string; path: string; dir: boolean; children: TreeNode[] }
export interface TreeInfo { nodes: TreeNode[]; warnings: string[] }

const needTauri = () => { if (!isTauri()) throw new Error("projects need the desktop app (not running in Tauri)"); };

export async function createProject(dir: string, name: string): Promise<ProjectInfo> {
  needTauri(); return invoke<ProjectInfo>("project_create", { dir, name });
}
export async function openProject(dir: string): Promise<ProjectInfo> {
  needTauri(); return invoke<ProjectInfo>("project_open", { dir });
}
export async function closeProject(): Promise<void> {
  if (isTauri()) await invoke("project_close");
}
export async function projectTree(kind: TabName): Promise<TreeInfo> {
  needTauri(); return invoke<TreeInfo>("project_tree", { kind });
}
/** null removes the per-project override. */
export async function saveProjectTabs(tabs: { order: string[]; hidden: string[] } | null): Promise<void> {
  needTauri(); await invoke("project_save_tabs", { tabs: tabs ? [tabs.order, tabs.hidden] : null });
}

export const RECENT_MAX = 8;

/** Clean a stored recent list: strings only, no duplicates, capped. */
export function recentList(list: unknown, max = RECENT_MAX): string[] {
  const xs = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && x !== "") : [];
  return [...new Set(xs)].slice(0, max);
}

/** Most-recent-first list without duplicates, capped (S-FUN-34). Non-string entries dropped. */
export function addRecent(list: unknown, root: string, max = RECENT_MAX): string[] {
  return [root, ...recentList(list, max).filter((x) => x !== root)].slice(0, max);
}

/** Tree rows currently visible (expanded folders open), depth-first — for keyboard navigation. */
export function visibleRows(nodes: TreeNode[], expanded: Set<string>, depth = 0): { node: TreeNode; depth: number }[] {
  const out: { node: TreeNode; depth: number }[] = [];
  for (const n of nodes) {
    out.push({ node: n, depth });
    if (n.dir && expanded.has(n.path)) out.push(...visibleRows(n.children, expanded, depth + 1));
  }
  return out;
}

/** Parent path of a project-relative path ("story/a/b.md" → "story/a"); top-level → null. */
export function parentPath(path: string): string | null {
  const i = path.lastIndexOf("/");
  const p = i > 0 ? path.slice(0, i) : null;
  return p && p.includes("/") ? p : null; // kind folder itself (e.g. "story") is not a row
}
