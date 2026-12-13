<script lang="ts">
  // S-FUN-03/33/56: tree of one tab's items (Zim-style: an item may have its own text and sub-items).
  // WAI-ARIA tree pattern, flat rendering with aria-level. Every row can be selected (a folder-only item too,
  // so sub-items can be added under it); the triangle toggles. Keys: Up/Down move, Right expand/first child,
  // Left collapse/parent, Home/End, Enter/Space select (and toggle an item without own text).
  import { untrack } from "svelte";
  import { ancestorPaths, parentNodePath, visibleRows, type TreeNode } from "../lib/project";

  let { nodes, label, selected = null, onselect, onmenu }:
    { nodes: TreeNode[]; label: string; selected?: string | null; onselect: (n: TreeNode) => void;
      /** S-FUN-57: context menu for a row (right click, Menu key, Shift+F10) at window position x, y;
       *  the parent selects the row first and opens the menu only if that worked (C13-19) */
      onmenu?: (n: TreeNode, x: number, y: number) => void } = $props();

  let expanded = $state(new Set<string>());
  let focus: string | null = $state(null);
  const rows = $derived(visibleRows(nodes, expanded));
  // reveal the selected item (e.g. a new sub-item, or the item restored on start)
  // C13-12: runs when the selection or the tree changes, not when the user collapses a row
  $effect(() => {
    if (!selected) return;
    const up = ancestorPaths(nodes, selected);
    untrack(() => {
      if (up.some((p) => !expanded.has(p))) expanded = new Set([...expanded, ...up]);
    });
  });
  const focusPath = $derived(rows.some((r) => r.node.path === focus) ? focus : rows[0]?.node.path ?? null);

  function toggle(p: string, open?: boolean) {
    const next = new Set(expanded);
    if (open ?? !next.has(p)) next.add(p); else next.delete(p);
    expanded = next;
  }
  function moveTo(p: string | null | undefined) {
    if (!p) return;
    focus = p;
    queueMicrotask(() => document.getElementById(rowId(p))?.focus());
  }
  const rowId = (p: string) => `tree-${label}-${p}`.replace(/[^\w-]/g, "_");

  function menuAt(e: MouseEvent, n: TreeNode) {
    e.preventDefault();
    e.stopPropagation(); // not the empty-area menu
    focus = n.path;
    onmenu?.(n, e.clientX, e.clientY);
  }
  function onKey(e: KeyboardEvent, n: TreeNode) {
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      onmenu?.(n, r.left + 16, r.bottom);
      return;
    }
    const i = rows.findIndex((r) => r.node.path === n.path);
    const isOpen = n.dir && expanded.has(n.path);
    switch (e.key) {
      case "ArrowDown": moveTo(rows[i + 1]?.node.path); break;
      case "ArrowUp": moveTo(rows[i - 1]?.node.path); break;
      case "Home": moveTo(rows[0]?.node.path); break;
      case "End": moveTo(rows[rows.length - 1]?.node.path); break;
      case "ArrowRight":
        if (n.dir && !isOpen) toggle(n.path, true);
        else if (isOpen) moveTo(n.children[0]?.path);
        break;
      case "ArrowLeft":
        if (isOpen) toggle(n.path, false); else moveTo(parentNodePath(nodes, n.path));
        break;
      case "Enter": case " ":
        onselect(n);
        if (n.dir && !n.file) toggle(n.path);
        break;
      default: return;
    }
    e.preventDefault();
  }
</script>

{#if rows.length === 0}
  <p class="muted">(empty)</p>
{:else}
  <div role="tree" aria-label={label} class="tree">
    {#each rows as { node, depth } (node.path)}
      <div
        id={rowId(node.path)} role="treeitem" aria-level={depth + 1}
        aria-expanded={node.dir ? expanded.has(node.path) : undefined}
        aria-selected={selected === node.path}
        tabindex={focusPath === node.path ? 0 : -1}
        class:selected={selected === node.path}
        style:padding-left="{depth * 1.1 + 0.3}em"
        onclick={() => { focus = node.path; onselect(node); if (node.dir && !node.file) toggle(node.path); }}
        onkeydown={(e) => onKey(e, node)}
        oncontextmenu={(e) => menuAt(e, node)}
      ><!-- triangle: mouse shortcut for Right/Left; keyboard users expand with the arrow keys -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <span aria-hidden="true" class="icon" class:toggle={node.dir}
          onclick={(e) => { if (node.dir && node.file) { e.stopPropagation(); focus = node.path; toggle(node.path); } }}
        >{node.dir ? (expanded.has(node.path) ? "▾" : "▸") : "·"}</span><span class:nofile={!node.file}>{node.name}</span>{#if !node.file}<span class="sr-only">, no text of its own, only sub-items</span>{/if}</div>
    {/each}
  </div>
{/if}

<style>
  .tree { display: flex; flex-direction: column; }
  [role="treeitem"] { padding: 2px 4px; cursor: pointer; color: var(--fg); white-space: nowrap; }
  [role="treeitem"].selected { background: var(--bg-selected); color: var(--fg-selected); }
  [role="treeitem"]:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  /* on the selected row the ring uses --fg-selected (pair --fg-selected/--bg-selected is checked) */
  [role="treeitem"].selected:focus-visible { outline-color: var(--fg-selected); }
  .icon { display: inline-block; width: 1.1em; }
  .icon.toggle { cursor: pointer; }
  .nofile { font-style: italic; } /* item without own text: folder of sub-items only */
  .muted { color: var(--fg-muted); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
