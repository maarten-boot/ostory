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

// ---- text items (S-FUN-38) ----
export interface TextItem { path: string; content: string; rev: string }

export async function readText(path: string): Promise<TextItem> {
  needTauri(); return invoke<TextItem>("project_read_text", { path });
}
/** Raw bytes of an item (pictures, S-FUN-42), as binary IPC response. */
export async function readBytes(path: string): Promise<ArrayBuffer> {
  needTauri(); return invoke<ArrayBuffer>("project_read_bytes", { path });
}
/** rev = null creates a new file (must not exist). Returns the new rev. */
export async function writeText(path: string, content: string, rev: string | null): Promise<string> {
  needTauri(); return invoke<string>("project_write_text", { path, content, rev });
}

/** Path for a new item typed by the user, inside `folder` (tab folder or a sub-folder). `.md` added if no extension. */
export function newItemPath(folder: string, typed: string): string | { error: string } {
  const name = typed.trim();
  if (!name) return { error: "name is empty" };
  // Same reserved names as the tree filter (S-FUN-33, C3-07): hidden, _order, *.names.toml.
  if (/[\\/:\0]/.test(name) || name.startsWith(".") || name === "_order" || name.endsWith(".names.toml")) return { error: `invalid name: ${name}` };
  return `${folder}/${/\.[^.]+$/.test(name) ? name : `${name}.md`}`;
}

/** Folder of a new project: `<parent>/<name as folder name>` (S-FUN-34). Unsafe characters → "-"; empty → "new-story". */
export function newProjectFolder(parent: string, name: string): string {
  const folder = name.trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^[.\-]+|[.\-]+$/g, "") || "new-story";
  // C4-02: Windows device names cannot be folder names (also with an extension).
  const safe = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(folder) ? `${folder}-` : folder;
  const sep = parent.includes("\\") && !parent.includes("/") ? "\\" : "/";
  return parent.replace(/[\\/]+$/, "") + sep + safe;
}

/** Start folder for the Browse… dialog (C4-04): only absolute typed paths (no `~`); for New the parent part. */
export function dialogStart(typed: string, isNew: boolean): string | undefined {
  const t = typed.trim();
  if (!/^(\/|[A-Za-z]:[\\/]|\\\\)/.test(t)) return undefined;
  if (!isNew) return t;
  const cut = t.replace(/[\\/]+$/, "");
  const i = Math.max(cut.lastIndexOf("/"), cut.lastIndexOf("\\"));
  return i > 0 ? cut.slice(0, i + (/^[A-Za-z]:$/.test(cut.slice(0, i)) ? 1 : 0)) : cut.slice(0, 1) === "/" ? "/" : undefined;
}

/** Native folder picker (S-FUN-34); null if cancelled or outside Tauri. */
export async function pickFolder(title: string, defaultPath?: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ directory: true, multiple: false, title, defaultPath: defaultPath || undefined });
  return typeof r === "string" ? r : null;
}

// ---------- archive export / import (S-FUN-55) ----------

export interface ArchiveReport { files: number; folders: number; bytes: number; warnings: string[] }
const ARCHIVE_EXT = /\.(zip|tar\.gz|tgz)$/i;

/** Save-dialog result → archive path: a name without a known archive extension gets `.zip`. */
export function archiveTarget(path: string): string {
  return ARCHIVE_EXT.test(path) ? path : `${path}.zip`;
}
/** Suggested export file name: the project folder's name plus `.zip`. */
export function exportName(root: string): string {
  const base = root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "story";
  return `${base}.zip`;
}
export function isArchive(path: string): boolean { return ARCHIVE_EXT.test(path); }
/** Save dialog start: `<name>.zip` next to the project folder (never inside it, S-FUN-55). */
export function exportDefaultPath(root: string): string {
  const cut = root.replace(/[\\/]+$/, "");
  const i = Math.max(cut.lastIndexOf("/"), cut.lastIndexOf("\\"));
  return i > 0 ? cut.slice(0, i + 1) + exportName(root) : exportName(root);
}

const ARCHIVE_FILTERS = [
  { name: "Zip archive", extensions: ["zip"] },
  { name: "tar.gz archive", extensions: ["tar.gz", "tgz"] },
];

/** Native save dialog for the export archive; null if cancelled or outside Tauri. */
export async function pickExportTarget(defaultPath: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const r = await save({ title: "Export project as archive", defaultPath, filters: ARCHIVE_FILTERS });
  return typeof r === "string" ? archiveTarget(r) : null;
}
/** Native open dialog for an archive to import; null if cancelled or outside Tauri. */
export async function pickArchive(): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ title: "Import project from archive", multiple: false, directory: false,
    filters: [{ name: "Project archive", extensions: ["zip", "tar.gz", "tgz"] }, ...ARCHIVE_FILTERS] });
  return typeof r === "string" ? r : null;
}
export async function exportProject(target: string): Promise<ArchiveReport> {
  needTauri(); return invoke<ArchiveReport>("project_export", { target });
}
export async function importProject(archive: string, parent: string): Promise<{ root: string; report: ArchiveReport }> {
  needTauri(); return invoke<{ root: string; report: ArchiveReport }>("project_import", { archive, parent });
}
