<script module lang="ts">
  export interface MenuItem { label: string; run: () => void; disabled?: boolean }
</script>

<script lang="ts">
  // S-FUN-57: context menu of the item tree (own HTML menu: the webview's menu stays blocked, S-UI-15).
  // WAI-ARIA menu: Up/Down/Home/End move, Enter/Space run, Escape/Tab close; focus returns to the opener.
  // Disabled entries stay focusable (APG default: screen reader users learn they exist), never run (C14-22).
  import { onMount, tick } from "svelte";

  let { items, x, y, label, onclose }: { items: MenuItem[]; x: number; y: number; label: string; onclose: () => void } = $props();

  let menu: HTMLDivElement;
  let index = $state(0);
  const opener = document.activeElement as HTMLElement | null;
  let pos = $state({ left: 0, top: 0 });
  let placed = $state(false); // hidden until positioned (C13-23)

  function close() { onclose(); opener?.focus?.(); }
  function run(i: number) {
    const it = items[i];
    if (!it || it.disabled) return;
    onclose();
    it.run();
  }
  async function focusItem(i: number) {
    index = (i + items.length) % items.length;
    await tick();
    (menu?.querySelectorAll<HTMLElement>('[role="menuitem"]')[index])?.focus();
  }
  function onKey(e: KeyboardEvent) {
    switch (e.key) {
      case "ArrowDown": void focusItem(index + 1); break;
      case "ArrowUp": void focusItem(index - 1); break;
      case "Home": void focusItem(0); break;
      case "End": void focusItem(items.length - 1); break;
      case "Enter": case " ": run(index); break;
      case "Escape": case "Tab": close(); break;
      default: return;
    }
    e.preventDefault();
  }
  onMount(() => {
    // keep the menu inside the window
    const r = menu.getBoundingClientRect();
    pos = { left: Math.max(0, Math.min(x, innerWidth - r.width - 4)), top: Math.max(0, Math.min(y, innerHeight - r.height - 4)) };
    placed = true;
    void focusItem(items.findIndex((i) => !i.disabled));
    const outside = (e: PointerEvent) => { if (!menu.contains(e.target as Node)) close(); };
    addEventListener("pointerdown", outside, true);
    addEventListener("blur", close);
    return () => { removeEventListener("pointerdown", outside, true); removeEventListener("blur", close); };
  });
</script>

<div bind:this={menu} class="menu" role="menu" aria-label={label} tabindex="-1" style:left="{pos.left}px" style:top="{pos.top}px" style:visibility={placed ? "visible" : "hidden"}
  onkeydown={onKey} oncontextmenu={(e) => e.preventDefault()}>
  {#each items as it, i}
    <div role="menuitem" tabindex="-1" aria-disabled={it.disabled ? "true" : undefined}
      class:disabled={it.disabled} onclick={() => run(i)} onkeydown={() => {}} onpointerenter={() => { if (!it.disabled) void focusItem(i); }}
      title={it.label}>{it.label}</div>
  {/each}
</div>

<style>
  .menu { position: fixed; z-index: 10; min-width: 12em; max-width: min(40em, 90vw); padding: 3px 0; background: var(--bg-panel); color: var(--fg); border: 1px solid var(--border); box-shadow: 0 2px 6px rgb(0 0 0 / 25%); }
  [role="menuitem"] { padding: 4px 12px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  [role="menuitem"]:focus { outline: none; background: var(--bg-selected); color: var(--fg-selected); }
  [role="menuitem"].disabled { color: var(--fg-muted); cursor: default; }
</style>
