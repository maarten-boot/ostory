<script lang="ts">
  // S-FUN-02/03: one notebook tab per type, tree left, content pane center.
  // S-UI-06..10: user-configurable tab order (drag, keyboard, settings.json) and hiding.
  // S-UI-03/04: contrast preset selector (AA/AAA/Max/Custom ratio), stored as settings.theme.
  // S-FUN-16/29..35: open/create project, per-tab trees, per-project tab override in ostory.toml (S-UI-07).
  import { onMount, tick } from "svelte";
  import { ALL_TABS, UNHIDEABLE, moveTab, normalize, setHidden, shiftTab, visibleTabs, type TabConfig, type TabName, type RawTabConfig } from "./lib/tabs";
  import { saveSettings, settingsPath, type Settings } from "./lib/settings";
  import { addRecent, recentList, closeProject, createProject, newItemPath, newProjectFolder, dialogStart, openProject, pickFolder, projectTree, siblingFolder, siblingNodes, subFolder, deleteQuestion, deletePreview, isAtOrBelow, deleteItem, parentNodePath, type DeletePreview, pickExportTarget, pickArchive, exportProject, importProject, exportDefaultPath, pdfDefaultPath, pickPdfTarget, readBytes, readText, saveProjectTabs, writeText, type ProjectInfo, type TreeNode } from "./lib/project";
  import Tree from "./components/Tree.svelte";
  import TreeMenu, { type MenuItem } from "./components/TreeMenu.svelte";
  import { KIND_DIR, readProjectState, writeProjectState } from "./lib/session";
  import Editor from "./components/Editor.svelte";
  import ImageView from "./components/ImageView.svelte";
  import { isRaster } from "./lib/picture";
  import { bookItems, exportPdf, nothingToExport } from "./lib/typst";
  import { renderDiagram } from "./lib/diagram";
  import { DEFAULT_THEME, MIN_RATIO_FLOOR, PRESET_NAMES, applyTheme, clampRatio, normalizeTheme, themeFor, type PresetName, type ThemeConfig } from "./lib/theme";

  // Settings are loaded once in main.ts (before mount, so the theme applies before first paint).
  let { initial }: { initial: { settings: Settings; error?: string } } = $props();
  let settings: Settings = {};
  let userCfg: TabConfig = $state(normalize(undefined).config);
  let projTabs: TabConfig | null = $state(null); // per-project override (ostory.toml [tabs])
  const cfg: TabConfig = $derived(projTabs ?? userCfg);
  let project: ProjectInfo | null = $state(null);
  let showProject: "open" | "new" | null = $state(null);
  let projDir = $state("");
  let projName = $state("");
  let newParent: string | null = null; // parent picked with Browse… for New; folder follows the name

  /** Browse… (S-FUN-34): Open → pick the project folder and open it; New → pick the parent folder. */
  async function browse() {
    const isNew = showProject === "new";
    let p: string | null;
    const start = isNew && newParent ? newParent : dialogStart(projDir, isNew);
    try { p = await pickFolder(isNew ? "Parent folder for the new project" : "Open project folder", start); }
    catch (e) { warn(`folder dialog failed: ${e}`); return; }
    if (!p) return;
    if (isNew) { newParent = p; projDir = newProjectFolder(p, projName); }
    else { newParent = null; projDir = p; await submitProject(); }
  }
  /** Open…/New… panel; switching mode forgets a parent picked for New (C4-03). */
  function setPanel(mode: "open" | "new" | null) { showProject = mode; newParent = null; }
  let treeNodes: TreeNode[] = $state([]);
  let selected: string | null = $state(null);
  let recent: string[] = $state([]);
  let newName = $state("");
  let showNew = $state(false);
  let treeTick = $state(0); // bump to reload the tree
  let warnings: string[] = $state([]);
  let active: TabName = $state("Story");
  let dragging: TabName | null = $state(null);
  let showConfig = $state(false);
  let path = $state("");
  let themeCfg: ThemeConfig = $state({ ...DEFAULT_THEME });
  let ratioInput: number | null = $state(DEFAULT_THEME.customRatio); // bind:value on type=number yields number | null
  const tabs = $derived(visibleTabs(cfg));

  $effect(() => applyTheme(document.documentElement, themeFor(themeCfg)));

  onMount(async () => {
    path = await settingsPath();
    const r = initial;
    settings = r.settings;
    const n = normalize(settings.tabs as RawTabConfig | undefined);
    userCfg = n.config;
    const th = normalizeTheme(settings.theme);
    themeCfg = th.config;
    ratioInput = th.config.customRatio;
    warnings = [...(r.error ? [`settings file ignored: ${r.error}`] : []), ...n.warnings, ...th.warnings];
    recent = recentList(settings.recentProjects);
    if (!visibleTabs(cfg).includes(active)) { setActive(visibleTabs(cfg)[0]); void saveSession(); } // C4-07
    if (typeof settings.lastProject === "string" && settings.lastProject) {
      try { await useProject(await openProject(settings.lastProject)); }
      catch (e) { warn(`could not reopen last project: ${e}`); }
    }
  });

  function warn(...ws: string[]) {
    const add = ws.filter((w) => !warnings.includes(w));
    if (add.length) warnings = [...warnings, ...add];
  }

  // Tree of the active tab; reloads on project or tab change.
  $effect(() => {
    const kind = active, p = project;
    void treeTick;
    treeNodes = [];
    if (!p) return;
    projectTree(kind).then((t) => { if (project === p && active === kind) { treeNodes = t.nodes; warn(...t.warnings); } })
      .catch((e) => warn(`${kind} tree: ${e}`));
  });

  // C3-01/C3-02: pending editor changes are saved before anything unmounts or switches the editor.
  let editor: ReturnType<typeof Editor> | undefined = $state();
  async function editorFlushed(): Promise<boolean> {
    if (!editor || (await editor.flush())) return true;
    warn(`Unsaved changes in ${selected}: resolve the problem shown above the editor first.`);
    return false;
  }
  /** True when `p` is selected afterwards (false: the open editor could not be saved). */
  async function selectItem(p: string | null): Promise<boolean> {
    if (p === selected) return true;
    if (!(await editorFlushed())) return false;
    selected = p; await saveSession(); return true;
  }
  async function selectTab(t: TabName) { if (t !== active && (await editorFlushed())) { resetTreeUi(); setActive(t); await saveSession(); } }

  async function saveSession() {
    if (!project) return;
    if (isOpenFile(selected)) lastByTab[active] = selected; // folder row selected → keep the last file (C4-08)
    await persist({ projectState: writeProjectState(settings.projectState, project.root, { active, open: lastByTab }, recent) });
  }

  // S-UI-16: each tab remembers its open item; saved per project in settings.json, restored on open.
  let lastByTab: Partial<Record<TabName, string>> = {};
  /** Only files of the active tab are remembered, not folder rows (C4-08). */
  function isOpenFile(sel: string | null): sel is string {
    return !!sel && sel.startsWith(KIND_DIR[active] + "/") && treeNodesFind(sel)?.file !== false;
  }
  function setActive(t: TabName) {
    if (isOpenFile(selected)) lastByTab[active] = selected;
    active = t;
    selected = lastByTab[t] ?? null;
  }

  async function useProject(info: ProjectInfo) {
    resetTreeUi();
    project = info;
    selected = null; lastByTab = {};
    setPanel(null);
    const n = info.manifest.tabs == null ? null : normalize(info.manifest.tabs as RawTabConfig);
    projTabs = n?.config ?? null;
    warn(...info.warnings, ...(n?.warnings ?? []).map((w) => `ostory.toml: ${w}`));
    const st = readProjectState(settings.projectState, info.root);
    warn(...st.warnings);
    lastByTab = { ...st.state.open };
    const tab = st.state.active && visibleTabs(cfg).includes(st.state.active) ? st.state.active : visibleTabs(cfg).includes(active) ? active : visibleTabs(cfg)[0];
    active = tab;
    selected = lastByTab[tab] ?? null;
    recent = addRecent(recent, info.root);
    await persist({ recentProjects: recent, lastProject: info.root });
    await saveSession();
  }

  async function submitProject() {
    if (!(await editorFlushed())) return;
    try {
      await useProject(showProject === "new" ? await createProject(projDir, projName) : await openProject(projDir));
    } catch (e) { warn(`${showProject === "new" ? "create" : "open"} project failed: ${e}`); }
  }


  /** S-FUN-56: "New item…" at the selected item's level (or the tab folder); "New sub-item…" under the
   *  selected item (its folder, created with the first file: `Ch1.md` → `Ch1/`). */
  let newMode: "here" | "below" | "top" = $state("here");
  let newInput: HTMLInputElement | undefined = $state();
  function openNew(mode: "here" | "below" | "top", toggle = true) {
    if (toggle && showNew && newMode === mode) { showNew = false; return; }
    newMode = mode; showNew = true; pendingDelete = null;
    void tick().then(() => newInput?.focus());
  }
  async function createItem() {
    const sel = selected && selected.startsWith(KIND_DIR[active] + "/") ? treeNodesFind(selected) ?? null : null;
    let folder: string;
    if (newMode === "below") {
      if (!sel) { warn("select an item first: the new item goes below it"); return; }
      const f = subFolder(sel, siblingNodes(treeNodes, sel.path));
      if (typeof f !== "string") { warn(f.error); return; }
      folder = f;
    } else folder = newMode === "top" ? KIND_DIR[active] : siblingFolder(sel, KIND_DIR[active]);
    const p = newItemPath(folder, newName);
    if (typeof p !== "string") { warn(p.error); return; }
    try {
      await writeText(p, "", null);
      newName = ""; showNew = false; treeTick++;
      await selectItem(p);
    } catch (e) { warn(`create item failed: ${e}`); }
  }
  // S-FUN-57: delete (to the OS trash) with confirmation; context menu on tree rows and the empty tree area.
  // C13-14: the question belongs to one project and tab; C13-15: it names what is on disk and the
  // delete goes ahead only if the item's parts are unchanged.
  type PendingDelete = { node: TreeNode; pv: DeletePreview; root: string; tab: TabName };
  let pendingDelete: PendingDelete | null = $state(null);
  let deleteButton: HTMLButtonElement | undefined = $state();
  let deleteBar: HTMLButtonElement | undefined = $state();
  function resetTreeUi() { pendingDelete = null; showNew = false; menu = null; }
  /** C13-20: focus back on the selected tree row, else on the Delete… button. */
  function focusTree() {
    void tick().then(() => {
      const row = document.querySelector<HTMLElement>('.tree [role="treeitem"][aria-selected="true"]');
      (row ?? deleteBar)?.focus();
    });
  }
  async function askDelete(n: TreeNode | null | undefined) {
    if (!n || !project) { warn("select an item to delete"); return; }
    if (!(await editorFlushed())) return;
    const root = project.root, tab = active;
    let pv: DeletePreview;
    try { pv = await deletePreview(n.path); } catch (e) { warn(`delete: ${e}`); treeTick++; return; }
    if (project?.root !== root || active !== tab) return;
    showNew = false; pendingDelete = { node: n, pv, root, tab };
    void tick().then(() => deleteButton?.focus());
  }
  function cancelDelete() { pendingDelete = null; focusTree(); }
  async function confirmDelete() {
    const pd = pendingDelete;
    pendingDelete = null;
    if (!pd || project?.root !== pd.root || active !== pd.tab) return;
    const n = pd.node;
    // close the editor on an item that goes (saved above); then nothing can write it back
    const affected = isAtOrBelow(n, selected);
    if (affected) { if (!(await editorFlushed())) return; selected = null; }
    try {
      await deleteItem(n.path, pd.pv.parts);
      if (isAtOrBelow(n, lastByTab[active])) delete lastByTab[active];
      if (affected) selected = parentNodePath(treeNodes, n.path);
      await saveSession(); // C13-21: also when the open item stayed
    } catch (e) {
      warn(`delete failed: ${e}`);
      if (affected) selected = n.path;
    } finally {
      treeTick++; // C13-16: also after a partial failure
      focusTree();
    }
  }
  let menu: { items: MenuItem[]; x: number; y: number } | null = $state(null);
  /** C13-19: select the row first; no menu if that failed (its actions work on the selection). */
  async function itemMenu(n: TreeNode, x: number, y: number) {
    if (menu) return; // C13-23: one menu at a time (Windows may send a second contextmenu)
    if (!(await selectItem(n.path))) return;
    const sub = subFolder(n, siblingNodes(treeNodes, n.path));
    const why = typeof sub === "string" ? "" : sub.error.startsWith("ambiguous") ? " (ambiguous name)" : " (no extension)";
    menu = { x, y, items: [
      { label: "New item here…", run: () => openNew("here", false) },
      { label: `New sub-item…${why}`, run: () => openNew("below", false), disabled: !!why },
      ...(PDF_TABS.includes(active) ? [{ label: `Export “${n.name}” as PDF…`, run: () => void exportPdfOf(n), disabled: !!busy }] : []),
      { label: `Delete “${n.name}”…`, run: () => void askDelete(n) },
    ] };
  }
  function emptyMenu(e: MouseEvent) {
    if (!project || (e.target as HTMLElement).closest('[role="treeitem"], .menu, .confirm, form, button, input')) return;
    e.preventDefault();
    menu = { x: e.clientX, y: e.clientY, items: [{ label: "New item at top level…", run: () => openNew("top", false) }] };
  }

  function treeNodesFind(path: string, nodes: TreeNode[] = treeNodes): TreeNode | undefined {
    for (const n of nodes) { if (n.path === path) return n; const c = treeNodesFind(path, n.children); if (c) return c; }
  }

  // S-FUN-55: export the open project as .zip/.tar.gz; import an archive into a new folder and open it.
  let busy: "" | "Exporting…" | "Importing…" | "Exporting PDF…" = $state("");
  let notice = $state("");
  // C14-14: `busy` is set before saving and the dialogs, so a second click or key press cannot start another job.
  async function exportArchive() {
    if (!project || busy) return;
    busy = "Exporting…";
    try {
      if (!(await editorFlushed())) return;
      let target: { path: string; overwrite: boolean } | null;
      try { target = await pickExportTarget(exportDefaultPath(project.root)); }
      catch (e) { warn(`save dialog failed: ${e}`); return; }
      if (!target) return;
      notice = "";
      const r = await exportProject(target.path, target.overwrite);
      notice = `Exported ${r.files} files (${formatBytes(r.bytes)}) to ${target.path}`;
      warn(...r.warnings.map((w) => `export: ${w}`));
    } catch (e) { warn(`export failed: ${e}`); }
    finally { busy = ""; }
  }
  async function importArchive() {
    if (busy) return;
    busy = "Importing…";
    try {
      if (!(await editorFlushed())) return;
      let archive: string | null, parent: string | null;
      try {
        archive = await pickArchive();
        if (!archive) return;
        parent = await pickFolder("Folder to import the project into (a new folder is created in it)");
      } catch (e) { warn(`dialog failed: ${e}`); return; }
      if (!parent) return;
      notice = "";
      let r: Awaited<ReturnType<typeof importProject>>;
      try { r = await importProject(archive, parent); } catch (e) { warn(`import failed: ${e}`); return; }
      warn(...r.report.warnings.map((w) => `import: ${w}`));
      notice = `Imported ${r.report.files} files into ${r.root}`;
      // C13-04: the import worked even if opening the result does not
      try { await useProject(await openProject(r.root)); }
      catch (e) { warn(`Imported into ${r.root}, but it could not be opened: ${e}`); }
    } finally { busy = ""; }
  }
  // S-FUN-14: the selected item and its sub-items (tree order) as one PDF; Story and Text tabs.
  const PDF_TABS: TabName[] = ["Story", "Text"];
  async function exportPdfOf(n: TreeNode | null | undefined) {
    if (!project || busy) return;
    if (!n) { warn("select an item to export as PDF"); return; }
    if (!bookItems(n).length) { warn(nothingToExport(n)); return; } // C14-12
    busy = "Exporting PDF…";
    try {
      if (!(await editorFlushed())) return;
      let target: { path: string; overwrite: boolean } | null;
      try { target = await pickPdfTarget(pdfDefaultPath(project.root, n.name, n.file)); }
      catch (e) { warn(`save dialog failed: ${e}`); return; }
      if (!target) return;
      notice = "";
      warnings = warnings.filter((w) => !w.startsWith("PDF")); // C14-19: messages of an earlier export
      const io = { readText: async (p: string) => (await readText(p)).content, readBytes, renderDiagram };
      const { report, items } = await exportPdf(n, target.path, target.overwrite, io);
      notice = `Exported ${items} item${items === 1 ? "" : "s"}, ${report.pages} page${report.pages === 1 ? "" : "s"} (${formatBytes(report.bytes)}) to ${report.path}`;
      warn(...report.warnings.map((w) => `PDF: ${w}`));
    } catch (e) {
      // one line per Typst error (pdf.rs joins them with newlines)
      const lines = String(e instanceof Error ? e.message : e).split("\n").filter((l) => l.trim());
      warn(`PDF export failed: ${lines[0] ?? "unknown error"}`, ...lines.slice(1).map((l) => `PDF: ${l}`));
    } finally { busy = ""; }
  }
  function formatBytes(n: number): string {
    return n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KiB` : `${(n / 1024 ** 2).toFixed(1)} MiB`;
  }

  async function close() {
    if (!(await editorFlushed())) return;
    await closeProject();
    resetTreeUi();
    project = null; projTabs = null; selected = null; lastByTab = {}; treeNodes = [];
    const { lastProject: _drop, ...rest } = settings;
    settings = rest;
    await persist({});
    if (!visibleTabs(cfg).includes(active)) { setActive(visibleTabs(cfg)[0]); void saveSession(); } // C4-07
  }

  async function setProjectOverride(on: boolean) {
    projTabs = on ? { order: [...userCfg.order], hidden: [...userCfg.hidden] } : null;
    try { await saveProjectTabs(projTabs); } catch (e) { warn(`could not save ostory.toml: ${e}`); }
    if (!visibleTabs(cfg).includes(active)) { setActive(visibleTabs(cfg)[0]); void saveSession(); } // C4-07
  }

  async function persist(patch: Settings) {
    settings = { ...settings, ...patch };
    try { await saveSettings(settings); } catch (e) { warnings = [...warnings, `could not save settings: ${e}`]; }
  }

  async function update(next: TabConfig) {
    if (projTabs) {
      projTabs = next;
      try { await saveProjectTabs(next); } catch (e) { warn(`could not save ostory.toml: ${e}`); }
    } else {
      userCfg = next;
      await persist({ tabs: { order: next.order, hidden: next.hidden } });
    }
    if (!visibleTabs(cfg).includes(active)) { setActive(visibleTabs(cfg)[0]); void saveSession(); } // C4-07
  }

  async function setTheme(next: ThemeConfig) {
    themeCfg = next;
    ratioInput = next.customRatio;
    await persist({ theme: { preset: next.preset, customRatio: next.customRatio } });
  }

  function commitRatio() {
    const v = clampRatio(ratioInput ?? NaN); // empty/invalid -> 4.5 (S-UI-05)
    setTheme({ ...themeCfg, customRatio: v });
  }

  function onKey(e: KeyboardEvent, t: TabName) {
    const i = tabs.indexOf(t);
    if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      update({ ...cfg, order: shiftTab(cfg.order, t, e.key === "ArrowLeft" ? -1 : 1, cfg.hidden) });
      queueMicrotask(() => document.getElementById(`tab-${t}`)?.focus());
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const n = tabs[(i + (e.key === "ArrowLeft" ? -1 : 1) + tabs.length) % tabs.length];
      void selectTab(n).then(() => document.getElementById(`tab-${active}`)?.focus());
    }
  }
</script>

<div class="app">
  <div class="bar">
    <div class="tabs" role="tablist" aria-label="Content types (Alt+Arrow to reorder, drag to move)">
      {#each tabs as t (t)}
        <button
          id="tab-{t}" role="tab" aria-selected={active === t} tabindex={active === t ? 0 : -1}
          class:selected={active === t} class:dragging={dragging === t}
          draggable="true"
          ondragstart={(e) => { dragging = t; e.dataTransfer?.setData("text/plain", t); }}
          ondragend={() => (dragging = null)}
          ondragover={(e) => e.preventDefault()}
          ondrop={(e) => { e.preventDefault(); if (dragging) update({ ...cfg, order: moveTab(cfg.order, dragging, t) }); dragging = null; }}
          onclick={() => selectTab(t)}
          onkeydown={(e) => onKey(e, t)}
        >{t}</button>
      {/each}
    </div>
    <div class="tools">
      <span class="proj">{project ? project.manifest.name : "No project"}</span>
      <button aria-expanded={showProject === "open"} aria-controls="project-panel" onclick={() => setPanel(showProject === "open" ? null : "open")}>Open…</button>
      <button aria-expanded={showProject === "new"} aria-controls="project-panel" onclick={() => setPanel(showProject === "new" ? null : "new")}>New…</button>
      {#if project}<button onclick={close}>Close</button>{/if}
      {#if project}<button onclick={exportArchive} aria-disabled={!!busy} title="Export the project as .zip or .tar.gz">Export…</button>{/if}
      <button onclick={importArchive} aria-disabled={!!busy} title="Import a project from a .zip or .tar.gz archive">Import…</button>
      {#if busy || notice}<span class="muted" role="status">{busy || notice}</span>{/if}
      <label class="contrast">Contrast
        <select value={themeCfg.preset}
          onchange={(e) => setTheme({ ...themeCfg, preset: (e.currentTarget as HTMLSelectElement).value as PresetName })}>
          {#each PRESET_NAMES as p}
            <option value={p}>{p === "AA" ? "AA (4.5:1)" : p === "AAA" ? "AAA (7:1)" : p === "Max" ? "Max (21:1)" : "Custom…"}</option>
          {/each}
        </select>
      </label>
      {#if themeCfg.preset === "Custom"}
        <label class="contrast">Min ratio
          <input type="number" min={MIN_RATIO_FLOOR} max="21" step="0.5" inputmode="decimal" size="4"
            bind:value={ratioInput} onchange={commitRatio}
            onkeydown={(e) => { if (e.key === "Enter") commitRatio(); }}
            aria-describedby="ratio-hint" />:1
        </label>
        <span id="ratio-hint" class="sr-only">4.5 to 21; lower values are raised to 4.5</span>
      {/if}
    <button class="cfg" aria-expanded={showConfig} aria-controls="tab-config" onclick={() => (showConfig = !showConfig)}>Tabs…</button>
    </div>
  </div>

  {#if showProject}
    <form id="project-panel" class="panel" onsubmit={(e) => { e.preventDefault(); submitProject(); }}>
      <label>Folder <input type="text" size="40" bind:value={projDir} required placeholder="~/stories/my-story" oninput={() => (newParent = null)} /></label>
      <button type="button" onclick={browse}>Browse…</button>
      {#if showProject === "new"}<label>Name <input type="text" size="20" bind:value={projName} required
        oninput={() => { if (newParent) projDir = newProjectFolder(newParent, projName); }} /></label>{/if}
      <button type="submit">{showProject === "new" ? "Create" : "Open"}</button>
      {#if showProject === "open" && recent.length}
        <span class="muted">Recent:</span>
        {#each recent as r}<button type="button" onclick={() => { newParent = null; projDir = r; submitProject(); }}>{r}</button>{/each}
      {/if}
    </form>
  {/if}

  {#if showConfig}
    <fieldset id="tab-config" class="panel">
      <legend>Visible tabs</legend>
      {#each ALL_TABS as t}
        <label>
          <input type="checkbox" checked={!cfg.hidden.includes(t)} aria-disabled={t === UNHIDEABLE}
            onclick={(e) => { if (t === UNHIDEABLE) e.preventDefault(); }}
            onchange={(e) => update(setHidden(cfg, t, !(e.currentTarget as HTMLInputElement).checked))} />
          {t}{t === UNHIDEABLE ? " (always shown)" : ""}
        </label>
      {/each}
      <button onclick={() => update(normalize(undefined).config)}>Reset order and visibility</button>
      {#if project}
        <label><input type="checkbox" checked={projTabs !== null}
          onchange={(e) => setProjectOverride((e.currentTarget as HTMLInputElement).checked)} />
          Only for this project (saved in ostory.toml)</label>
      {/if}
      <span class="muted">Settings file: <code>{path}</code></span>
    </fieldset>
  {/if}

  {#if warnings.length}
    <div class="warn" role="status">
      {#each warnings as w}<div>⚠ {w}</div>{/each}
      <button onclick={() => (warnings = [])}>Dismiss</button>
    </div>
  {/if}

  <div class="body" role="tabpanel" tabindex="-1" aria-labelledby="tab-{active}">
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <aside class="tree" aria-label="{active} tree" oncontextmenu={emptyMenu}>
      {#if project}
        <div class="treebar">
          <button aria-expanded={showNew && newMode === "here"} aria-controls="new-item" onclick={() => openNew("here")}
            title="New item at the level of the selected item">New item…</button>
          <button aria-expanded={showNew && newMode === "below"} aria-controls="new-item" onclick={() => openNew("below")}
            aria-disabled={!selected} title="New item below the selected item (sub-item)">New sub-item…</button>
          <button bind:this={deleteBar} onclick={() => askDelete(treeNodesFind(selected ?? ""))} aria-disabled={!selected}
            title="Move the selected item (and its sub-items) to the trash">Delete…</button>
          {#if PDF_TABS.includes(active)}<button onclick={() => exportPdfOf(treeNodesFind(selected ?? ""))} aria-disabled={!selected || !!busy}
            title="Export the selected item and its sub-items as one PDF">Export PDF…</button>{/if}
          <button onclick={() => treeTick++} title="Reload tree from disk">Refresh</button>
        </div>
        {#if pendingDelete}
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <div class="confirm" role="alertdialog" tabindex="-1" aria-label="Delete item" aria-describedby="del-q"
            onkeydown={(e) => { if (e.key === "Escape") { e.preventDefault(); cancelDelete(); } }}>
            <span id="del-q">{deleteQuestion(pendingDelete.node, pendingDelete.pv)}</span>
            <button bind:this={deleteButton} onclick={confirmDelete}>Move to trash</button>
            <button onclick={cancelDelete}>Cancel</button>
          </div>
        {/if}
        {#if showNew}
          <form id="new-item" class="newitem" onsubmit={(e) => { e.preventDefault(); createItem(); }}>
            <span class="muted">{newMode === "top" ? "Top level" : newMode === "below" ? `Below ${treeNodesFind(selected ?? "")?.name ?? "(select an item)"}` : `Next to ${selected ? treeNodesFind(selected)?.name ?? "selection" : "top level"}`}</span>
            <label>Name <input bind:this={newInput} type="text" size="14" bind:value={newName} required placeholder="notes.md"
              onkeydown={(e) => { if (e.key === "Escape") showNew = false; }} /></label>
            <button type="submit">Create</button>
          </form>
        {/if}
        <Tree nodes={treeNodes} label="{active} items" {selected} onselect={(n) => selectItem(n.path)} onmenu={itemMenu} />
        {#if menu}<TreeMenu items={menu.items} x={menu.x} y={menu.y} label="{active} item actions" onclose={() => (menu = null)} />{/if}
      {:else}
        <p class="muted">No project open.</p>
      {/if}
    </aside>
    <section class="content" aria-label="{active} content">
      {#if selected && treeNodesFind(selected)?.file !== false && selected.startsWith(KIND_DIR[active] + "/")}
        {#if isRaster(selected)}<ImageView path={selected} />{:else}<Editor bind:this={editor} path={selected} />{/if}
      {:else if selected && selected.startsWith(KIND_DIR[active] + "/")}
        <p class="muted">“{treeNodesFind(selected)?.name}” has no text of its own, only sub-items. Use “New sub-item…” to add one.</p>
      {:else}<p class="muted">Select an item in the {active} tree.</p>{/if}
    </section>
  </div>
</div>

<style>
  /* S-FUN-43: diagram sandbox frame — laid out (Mermaid measures text) but off-screen and invisible. */
  :global(iframe.diagram-sandbox) { position: fixed; left: -20000px; top: 0; width: 1600px; height: 1200px; border: 0; visibility: hidden; pointer-events: none; }
  :global(:root) { color-scheme: light; } /* I-05: native controls (select popup, spinners) drawn light */
  :global(html, body) { margin: 0; height: 100%; background: var(--bg); color: var(--fg); font-family: system-ui, sans-serif; }
  :global(#app) { height: 100%; }
  .app { display: flex; flex-direction: column; height: 100%; }
  .bar { display: flex; justify-content: space-between; border-bottom: 1px solid var(--border); background: var(--bg-panel); }
  .tabs { display: flex; gap: 2px; }
  button { background: var(--bg-panel); color: var(--fg); border: 1px solid var(--border); padding: 6px 14px; cursor: pointer; font: inherit; }
  .tabs button { border-bottom: none; }
  .tabs button.selected { background: var(--bg-selected); color: var(--fg-selected); }
  .tabs button.dragging { outline: 2px dashed var(--focus); }
  .tools { display: flex; align-items: center; gap: 12px; padding: 0 0 0 8px; }
  .proj { font-weight: 600; color: var(--fg); }
  input[type="text"] { background: var(--bg); color: var(--fg); border: 1px solid var(--border); font: inherit; padding: 3px 4px; }
  .contrast { display: flex; align-items: center; gap: 6px; color: var(--fg); }
  select, input[type="number"] { background: var(--bg); color: var(--fg); border: 1px solid var(--border); font: inherit; padding: 3px 4px; }
  input[type="number"] { width: 5em; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  select:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  input[type="checkbox"] { accent-color: var(--accent); }
  label:has(input[aria-disabled="true"]) { color: var(--fg-disabled); }
  .panel { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; margin: 0; border: 0; border-bottom: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 8px; }
  .warn { border-bottom: 1px solid var(--border); padding: 6px 8px; background: var(--bg); color: var(--fg); }
  .body { flex: 1; display: grid; grid-template-columns: 260px 1fr; min-height: 0; }
  .tree { border-right: 1px solid var(--border); background: var(--bg-panel); padding: 8px; overflow: auto; }
  .content { padding: 8px 12px; overflow: hidden; display: flex; flex-direction: column; min-height: 0; }
  .treebar, .newitem, .confirm { display: flex; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; align-items: center; }
  .confirm { border: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 6px; }
  .muted { color: var(--fg-muted); }
</style>
