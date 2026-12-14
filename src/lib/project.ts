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
/** Tree item (S-FUN-56, Zim-style): `path` = its file if `file`, else its folder; `dir` = has sub-items in
 *  `folder` (`X.md` + `X/` are one item). */
export interface TreeNode { name: string; path: string; dir: boolean; file: boolean; folder: string | null; children: TreeNode[] }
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

// ---- item tree (S-FUN-56) ----

/** Node paths from the top down to the node that holds `path` (itself excluded); [] if not in the tree. */
export function ancestorPaths(nodes: TreeNode[], path: string): string[] {
  for (const n of nodes) {
    if (n.path === path) return [];
    if (n.folder && path.startsWith(n.folder + "/")) {
      const below = ancestorPaths(n.children, path);
      return [n.path, ...below];
    }
  }
  return [];
}
/** Path of the tree node above `path` (the item whose folder holds it); null at the top. */
export function parentNodePath(nodes: TreeNode[], path: string): string | null {
  return ancestorPaths(nodes, path).pop() ?? null;
}
/** "New item…": folder of the selected item (same level), or the tab folder when nothing is selected. */
export function siblingFolder(sel: TreeNode | null, tabDir: string): string {
  return sel ? sel.path.slice(0, sel.path.lastIndexOf("/")) : tabDir;
}
/** The nodes at the level of `path` (its siblings, itself included); [] if not found. */
export function siblingNodes(nodes: TreeNode[], path: string): TreeNode[] {
  if (nodes.some((n) => n.path === path)) return nodes;
  for (const n of nodes) {
    if (n.folder && path.startsWith(n.folder + "/")) return siblingNodes(n.children, path);
  }
  return [];
}
/** "New sub-item…": the item's folder; for a file without one, `<name without extension>` beside it.
 *  C13-22: refused when that folder already is a separate item (several files share its name). */
export function subFolder(sel: TreeNode, siblings: TreeNode[] = []): string | { error: string } {
  if (sel.folder) return sel.folder;
  const m = /^(.*\/)?([^/]+)\.[^./]+$/.exec(sel.path);
  if (!m || m[2].startsWith(".")) return { error: `"${sel.name}" has no extension, so it cannot have sub-items (its folder would have the same name)` };
  const folder = (m[1] ?? "") + m[2];
  if (siblings.some((x) => x !== sel && x.folder === folder)) {
    return { error: `ambiguous: several files are named "${m[2]}.*", so the folder "${m[2]}" belongs to none of them — rename one first` };
  }
  return folder;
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
/** Export target from the save dialog; `overwrite` only when the user confirmed exactly that name
 *  (C13-05: an added `.zip` was never confirmed). */
export function exportTarget(picked: string): { path: string; overwrite: boolean } {
  const path = archiveTarget(picked);
  return { path, overwrite: path === picked };
}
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
  return besideRoot(root, exportName(root));
}
/** `file` in the folder that holds the project folder (dialog start for exports, never inside the project). */
export function besideRoot(root: string, file: string): string {
  const cut = root.replace(/[\\/]+$/, "");
  const i = Math.max(cut.lastIndexOf("/"), cut.lastIndexOf("\\"));
  return i >= 0 ? cut.slice(0, i + 1) + file : file; // C14-20: `/book` → `/<file>`
}
/** S-FUN-14 save dialog start: `<item name>.pdf` next to the project folder; a file item's extension is
 *  replaced, a folder-only item keeps its whole name (C14-15: `v1.2` → `v1.2.pdf`). */
export function pdfDefaultPath(root: string, itemName: string, isFile = true): string {
  const base = (isFile ? itemName.replace(/(?<=.)\.[^.]*$/, "") : itemName) || "story";
  return besideRoot(root, `${base}.pdf`);
}
/** Native save dialog for the PDF. The dialog confirmed replacing exactly the returned name; when the
 *  backend appends `.pdf` it drops `overwrite` itself (`pdf::with_pdf_ext`). Null if cancelled or outside Tauri. */
export async function pickPdfTarget(defaultPath: string): Promise<{ path: string; overwrite: boolean } | null> {
  if (!isTauri()) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const r = await save({ title: "Export as PDF", defaultPath, filters: [{ name: "PDF document", extensions: ["pdf"] }] });
  return typeof r === "string" ? { path: r, overwrite: true } : null;
}

const ARCHIVE_FILTERS = [
  { name: "Zip archive", extensions: ["zip"] },
  { name: "tar.gz archive", extensions: ["tar.gz", "tgz"] },
];

/** Native save dialog for the export archive; null if cancelled or outside Tauri. */
export async function pickExportTarget(defaultPath: string): Promise<{ path: string; overwrite: boolean } | null> {
  if (!isTauri()) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const r = await save({ title: "Export project as archive", defaultPath, filters: ARCHIVE_FILTERS });
  return typeof r === "string" ? exportTarget(r) : null;
}
/** Native open dialog for an archive to import; null if cancelled or outside Tauri. */
export async function pickArchive(): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ title: "Import project from archive", multiple: false, directory: false,
    filters: [{ name: "Project archive", extensions: ["zip", "tar.gz", "tgz"] }, ...ARCHIVE_FILTERS] });
  return typeof r === "string" ? r : null;
}
export async function exportProject(target: string, overwrite: boolean): Promise<ArchiveReport> {
  needTauri(); return invoke<ArchiveReport>("project_export", { target, overwrite });
}
export async function importProject(archive: string, parent: string): Promise<{ root: string; report: ArchiveReport }> {
  needTauri(); return invoke<{ root: string; report: ArchiveReport }>("project_import", { archive, parent });
}

// ---- delete (S-FUN-57) ----

/** Number of sub-items below `n`, all levels. */
export function countSubItems(n: TreeNode): number {
  return n.children.reduce((k, c) => k + 1 + countSubItems(c), 0);
}
/** What a delete takes with it, from the backend (C13-15): parts, and everything below the folder. */
export interface DeletePreview { parts: string[]; files: number; folders: number; capped: boolean }
const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
/** Confirmation text for deleting `n`; with `pv` also the files and folders on disk (hidden ones too). */
export function deleteQuestion(n: TreeNode, pv?: DeletePreview): string {
  const k = countSubItems(n);
  let q = `Move “${n.name}” to the trash?`;
  if (k) q += ` Its ${plural(k, "sub-item")} go${k === 1 ? "es" : ""} with it.`;
  if (pv && pv.files + pv.folders > 0) {
    q += ` In all ${pv.capped ? "at least " : ""}${plural(pv.files, "file")} and ${plural(pv.folders, "folder")} in its folder, hidden ones included.`;
  }
  return q;
}
/** True when `path` is `n` itself or lies below it (its folder). */
export function isAtOrBelow(n: TreeNode, path: string | null | undefined): boolean {
  return !!path && (path === n.path || (!!n.folder && path.startsWith(n.folder + "/")));
}
export async function deletePreview(path: string): Promise<DeletePreview> {
  needTauri(); return invoke<DeletePreview>("project_delete_preview", { path });
}
/** Move item `path` (file and folder of sub-items) to the OS trash, if its parts are still `parts`;
 *  returns the paths moved. */
export async function deleteItem(path: string, parts: string[]): Promise<string[]> {
  needTauri(); return invoke<string[]>("project_delete", { path, parts });
}
