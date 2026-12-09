<script lang="ts">
  // S-FUN-02/03: one notebook tab per type, tree left, content pane center.
  const TABS = ["Story", "Text", "Picture", "Sheet", "Code"] as const;
  type Tab = (typeof TABS)[number];
  let active: Tab = $state("Story");
</script>

<div class="app">
  <div class="tabs" role="tablist">
    {#each TABS as t}
      <button role="tab" aria-selected={active === t} class:selected={active === t} onclick={() => (active = t)}>{t}</button>
    {/each}
  </div>
  <main class="body">
    <aside class="tree" aria-label="{active} tree"><p class="muted">(empty)</p></aside>
    <section class="content" aria-label="{active} content"><p class="muted">Select an item in the {active} tree.</p></section>
  </main>
</div>

<style>
  :global(html, body) { margin: 0; height: 100%; background: var(--bg); color: var(--fg); font-family: system-ui, sans-serif; }
  :global(#app) { height: 100%; }
  .app { display: flex; flex-direction: column; height: 100%; }
  .tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--border); background: var(--bg-panel); }
  .tabs button { background: var(--bg-panel); color: var(--fg); border: 1px solid var(--border); border-bottom: none; padding: 6px 14px; cursor: pointer; }
  .tabs button.selected { background: var(--bg-selected); color: var(--fg-selected); }
  .tabs button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .body { flex: 1; display: grid; grid-template-columns: 260px 1fr; min-height: 0; }
  .tree { border-right: 1px solid var(--border); background: var(--bg-panel); padding: 8px; overflow: auto; }
  .content { padding: 12px; overflow: auto; }
  .muted { color: var(--fg-muted); }
</style>
