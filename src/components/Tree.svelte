<script lang="ts">
  // S-FUN-03/33: tree of one tab's items. WAI-ARIA tree pattern, flat rendering with aria-level.
  // Keys: Up/Down move, Right expand/first child, Left collapse/parent, Home/End, Enter/Space select or toggle.
  import { parentPath, visibleRows, type TreeNode } from "../lib/project";

  let { nodes, label, selected = null, onselect }:
    { nodes: TreeNode[]; label: string; selected?: string | null; onselect: (n: TreeNode) => void } = $props();

  let expanded = $state(new Set<string>());
  let focus: string | null = $state(null);
  const rows = $derived(visibleRows(nodes, expanded));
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

  function onKey(e: KeyboardEvent, n: TreeNode) {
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
        if (isOpen) toggle(n.path, false); else moveTo(parentPath(n.path));
        break;
      case "Enter": case " ":
        if (n.dir) toggle(n.path); else onselect(n);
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
        onclick={() => { focus = node.path; if (node.dir) toggle(node.path); else onselect(node); }}
        onkeydown={(e) => onKey(e, node)}
      ><span aria-hidden="true" class="icon">{node.dir ? (expanded.has(node.path) ? "▾" : "▸") : "·"}</span>{node.name}</div>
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
  .muted { color: var(--fg-muted); }
</style>
