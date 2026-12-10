<script lang="ts">
  // S-FUN-02/03: one notebook tab per type, tree left, content pane center.
  // S-UI-06..10: user-configurable tab order (drag, keyboard, settings.json) and hiding.
  // S-UI-03/04: contrast preset selector (AA/AAA/Max/Custom ratio), stored as settings.theme.
  import { onMount } from "svelte";
  import { ALL_TABS, UNHIDEABLE, moveTab, normalize, setHidden, shiftTab, visibleTabs, type TabConfig, type TabName, type RawTabConfig } from "./lib/tabs";
  import { saveSettings, settingsPath, type Settings } from "./lib/settings";
  import { DEFAULT_THEME, MIN_RATIO_FLOOR, PRESET_NAMES, applyTheme, clampRatio, normalizeTheme, themeFor, type PresetName, type ThemeConfig } from "./lib/theme";

  // Settings are loaded once in main.ts (before mount, so the theme applies before first paint).
  let { initial }: { initial: { settings: Settings; error?: string } } = $props();
  let settings: Settings = {};
  let cfg: TabConfig = $state(normalize(undefined).config);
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
    cfg = n.config;
    const th = normalizeTheme(settings.theme);
    themeCfg = th.config;
    ratioInput = th.config.customRatio;
    warnings = [...(r.error ? [`settings file ignored: ${r.error}`] : []), ...n.warnings, ...th.warnings];
    if (!visibleTabs(cfg).includes(active)) active = visibleTabs(cfg)[0];
  });

  async function persist(patch: Settings) {
    settings = { ...settings, ...patch };
    try { await saveSettings(settings); } catch (e) { warnings = [...warnings, `could not save settings: ${e}`]; }
  }

  async function update(next: TabConfig) {
    cfg = next;
    if (!visibleTabs(cfg).includes(active)) active = visibleTabs(cfg)[0];
    await persist({ tabs: { order: cfg.order, hidden: cfg.hidden } });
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
    <div class="tools">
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
  .contrast { display: flex; align-items: center; gap: 6px; color: var(--fg); }
  select, input[type="number"] { background: var(--bg); color: var(--fg); border: 1px solid var(--border); font: inherit; padding: 3px 4px; }
  input[type="number"] { width: 5em; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  select:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  input[type="checkbox"] { accent-color: var(--accent); }
  label:has(input[aria-disabled="true"]) { color: var(--fg-disabled); }
  .panel { display: flex; gap: 16px; align-items: center; margin: 0; border: 0; border-bottom: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 8px; }
  .warn { border-bottom: 1px solid var(--border); padding: 6px 8px; background: var(--bg); color: var(--fg); }
  .body { flex: 1; display: grid; grid-template-columns: 260px 1fr; min-height: 0; }
  .tree { border-right: 1px solid var(--border); background: var(--bg-panel); padding: 8px; overflow: auto; }
  .content { padding: 12px; overflow: auto; }
  .muted { color: var(--fg-muted); }
</style>
