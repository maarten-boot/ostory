<script lang="ts">
  // S-FUN-02/03: one notebook tab per type, tree left, content pane center.
  // S-UI-06..10: user-configurable tab order (drag, keyboard, settings.json) and hiding.
  import { onMount } from "svelte";
  import { ALL_TABS, UNHIDEABLE, moveTab, normalize, setHidden, shiftTab, visibleTabs, type TabConfig, type TabName, type RawTabConfig } from "./lib/tabs";
  import { loadSettings, saveSettings, settingsPath, type Settings } from "./lib/settings";

  let settings: Settings = {};
  let cfg: TabConfig = $state(normalize(undefined).config);
  let warnings: string[] = $state([]);
  let active: TabName = $state("Story");
  let dragging: TabName | null = $state(null);
  let showConfig = $state(false);
  let path = $state("");
  const tabs = $derived(visibleTabs(cfg));

  onMount(async () => {
    path = await settingsPath();
    const r = await loadSettings();
    settings = r.settings;
    const n = normalize(settings.tabs as RawTabConfig | undefined);
    cfg = n.config;
    warnings = r.error ? [`settings file ignored: ${r.error}`, ...n.warnings] : n.warnings;
    if (!visibleTabs(cfg).includes(active)) active = visibleTabs(cfg)[0];
  });

  async function update(next: TabConfig) {
    cfg = next;
    if (!visibleTabs(cfg).includes(active)) active = visibleTabs(cfg)[0];
    settings = { ...settings, tabs: { order: cfg.order, hidden: cfg.hidden } };
    try { await saveSettings(settings); } catch (e) { warnings = [...warnings, `could not save settings: ${e}`]; }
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
      active = n;
      document.getElementById(`tab-${n}`)?.focus();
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
          onclick={() => (active = t)}
          onkeydown={(e) => onKey(e, t)}
        >{t}</button>
      {/each}
    </div>
    <button class="cfg" aria-expanded={showConfig} aria-controls="tab-config" onclick={() => (showConfig = !showConfig)}>Tabs…</button>
  </div>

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
    <aside class="tree" aria-label="{active} tree"><p class="muted">(empty)</p></aside>
    <section class="content" aria-label="{active} content"><p class="muted">Select an item in the {active} tree.</p></section>
  </div>
</div>

<style>
  :global(html, body) { margin: 0; height: 100%; background: var(--bg); color: var(--fg); font-family: system-ui, sans-serif; }
  :global(#app) { height: 100%; }
  .app { display: flex; flex-direction: column; height: 100%; }
  .bar { display: flex; justify-content: space-between; border-bottom: 1px solid var(--border); background: var(--bg-panel); }
  .tabs { display: flex; gap: 2px; }
  button { background: var(--bg-panel); color: var(--fg); border: 1px solid var(--border); padding: 6px 14px; cursor: pointer; font: inherit; }
  .tabs button { border-bottom: none; }
  .tabs button.selected { background: var(--bg-selected); color: var(--fg-selected); }
  .tabs button.dragging { outline: 2px dashed var(--focus); }
  button:focus-visible, input:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  input[type="checkbox"] { accent-color: var(--accent); }
  label:has(input[aria-disabled="true"]) { color: var(--fg-disabled); }
  .panel { display: flex; gap: 16px; align-items: center; margin: 0; border: 0; border-bottom: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 8px; }
  .warn { border-bottom: 1px solid var(--border); padding: 6px 8px; background: var(--bg); color: var(--fg); }
  .body { flex: 1; display: grid; grid-template-columns: 260px 1fr; min-height: 0; }
  .tree { border-right: 1px solid var(--border); background: var(--bg-panel); padding: 8px; overflow: auto; }
  .content { padding: 12px; overflow: auto; }
  .muted { color: var(--fg-muted); }
</style>
