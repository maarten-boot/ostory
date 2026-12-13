<script lang="ts">
  // S-FUN-38: text item editor (CodeMirror 6) with autosave, conflict handling, markdown preview (S-FUN-04).
  // Colours only from theme variables (S-UI-02); native selection uses the checked --fg-selected/--bg-selected pair.
  import { onDestroy, untrack } from "svelte";
  import { EditorState } from "@codemirror/state";
  import { EditorView, keymap, lineNumbers } from "@codemirror/view";
  import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
  import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
  import { markdown } from "@codemirror/lang-markdown";
  import { tags as t } from "@lezer/highlight";
  import { readBytes, readText, writeText } from "../lib/project";
  import { isRaster, isSvg, rasterMime, svgDataUrl } from "../lib/picture";
  import { embedFetch, embedTargets, renderMarkdown, SOURCE_KEY, type EmbedSource } from "../lib/markdown";
  import { diagramKind, isRendered, onProbe, renderDiagram, type DiagramKind } from "../lib/diagram";
  import { linkOf, openLink } from "../lib/link";

  let { path }: { path: string } = $props();

  const AUTOSAVE_MS = 1500;
  let host: HTMLDivElement;
  let view: EditorView | null = null;
  let shadow: ShadowRoot | null = null;
  let rev: string | null = null;
  let loadedPath = $state("");
  let status: "loading" | "saved" | "modified" | "saving" | "conflict" | "error" = $state("loading");
  let message = $state("");
  let doc = $state("");
  let showPreview = $state(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const isMd = $derived(/\.(md|markdown)$/i.test(path));
  const isSvgItem = $derived(isSvg(path));
  const itemKind = $derived(diagramKind(path)); // S-FUN-43/44/45/46/47: Mermaid, Graphviz, Pikchr, nomnoml or WaveDrom item
  const hasPreview = $derived(isMd || isSvgItem || itemKind !== null);
  // S-FUN-41: embed targets are read fresh (debounced) on every edit and on load, so the preview shows
  // the current content of embedded items (live links, S-FUN-09).
  const EMBED_MS = 300;
  let sources: Map<string, EmbedSource> = $state(new Map());
  let embedTimer: ReturnType<typeof setTimeout> | undefined;
  let embedGen = 0;
  $effect(() => {
    // C4-05: cancel pending/in-flight reads first, also when the preview is off or has no embeds.
    clearTimeout(embedTimer);
    const gen = ++embedGen;
    if (!isMd || !showPreview || loadedPath !== path) return; // C5-04: doc must belong to this item
    const targets = embedTargets(doc);
    if (!targets.length) return;
    embedTimer = setTimeout(() => {
      // C5-02: each embed is shown as soon as it is ready (a slow diagram does not hold back text embeds).
      // Values of the previous run stay until replaced, so the preview does not flicker.
      const cur = new Map([...untrack(() => sources)].filter(([k]) => targets.includes(k)));
      for (const t of targets) {
        const how = embedFetch(t), kind = diagramKind(t);
        const got: Promise<EmbedSource> =
          t.startsWith(SOURCE_KEY) ? readText(t.slice(SOURCE_KEY.length)).then((it) => ({ content: it.content })) // S-FUN-48
          : how === "raster" ? rasterUrl(t).then((url) => ({ url }))
          : how === "diagram" && kind ? readText(t).then((it) => renderDiagram(kind, it.content)).then((svg) => ({ url: svgDataUrl(svg) }))
          : readText(t).then((it) => ({ content: it.content }));
        got.catch((e): EmbedSource => ({ error: String(e) })).then((v) => {
          if (gen !== embedGen) return; // newer edit meanwhile
          cur.set(t, v);
          sources = new Map(cur);
        });
      }
    }, EMBED_MS);
  });
  const preview = $derived(isMd && showPreview ? renderMarkdown(doc, { sources }) : "");

  // S-FUN-42: raster embeds read once per item as blob: URLs (cached; revoked on item load and destroy).
  const rasterCache = new Map<string, Promise<string>>();
  function rasterUrl(p: string): Promise<string> {
    let u = rasterCache.get(p);
    if (!u) {
      u = readBytes(p).then((b) => URL.createObjectURL(new Blob([b], { type: rasterMime(p) ?? "application/octet-stream" })));
      u.catch(() => rasterCache.delete(p)); // retry next time
      rasterCache.set(p, u);
    }
    return u;
  }
  function dropRasters() {
    for (const u of rasterCache.values()) u.then(URL.revokeObjectURL, () => {});
    rasterCache.clear();
  }

  // SVG item preview: <img> with data: URL (scripts in SVG never run), updated 300 ms after the last edit.
  let svgUrl = $state("");
  let svgTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    clearTimeout(svgTimer);
    if (!isSvgItem || !showPreview || loadedPath !== path) return; // C5-04
    const text = doc;
    svgTimer = setTimeout(() => (svgUrl = svgDataUrl(text)), untrack(() => svgUrl) ? EMBED_MS : 0);
  });

  // S-FUN-43/44/45/46/47: diagram item preview (Mermaid, Graphviz, Pikchr, nomnoml, WaveDrom), rendered in the sandbox 300 ms after the last edit. On a syntax error the
  // last good picture stays and the error is shown above it.
  let diagramError = $state("");
  let rendering: DiagramKind | null = $state(null);
  const KIND_NAME: Record<DiagramKind, string> = { mermaid: "Mermaid", graphviz: "Graphviz", pikchr: "Pikchr", nomnoml: "nomnoml", wavedrom: "WaveDrom", d2: "D2" };
  let diagramGen = 0;
  let diagramTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    clearTimeout(diagramTimer);
    const gen = ++diagramGen;
    rendering = null;
    const kind = itemKind;
    if (!kind || !showPreview || loadedPath !== path) return; // C5-04
    const text = doc;
    diagramTimer = setTimeout(async () => {
      // Feedback while drawing (user request 2026-12-11): shown and painted before the work starts, because a
      // large Graphviz layout may block the window for a moment (C6-09).
      if (!isRendered(kind, text)) {
        rendering = kind;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (gen !== diagramGen) return;
      }
      renderDiagram(kind, text).then(
        (svg) => { if (gen === diagramGen) { svgUrl = svgDataUrl(svg); diagramError = ""; } },
        (e) => { if (gen === diagramGen) diagramError = e instanceof Error ? e.message : String(e); })
        .finally(() => { if (gen === diagramGen) rendering = null; });
    }, untrack(() => svgUrl) ? EMBED_MS : 0);
  });
  // Spike: sandbox probe result (what the frame could reach), shown under Mermaid previews.
  let probe: Record<string, string> | null = $state(null);
  onDestroy(onProbe((p) => (probe = p)));

  const highlight = HighlightStyle.define([
    { tag: t.heading, fontWeight: "bold" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strong, fontWeight: "bold" },
    { tag: [t.link, t.url], color: "var(--accent)", textDecoration: "underline" },
    { tag: [t.monospace, t.comment, t.meta, t.processingInstruction], color: "var(--fg-muted)" },
  ]);
  const theme = EditorView.theme({
    "&": { color: "var(--fg)", backgroundColor: "var(--bg)", height: "100%" },
    "&.cm-focused": { outline: "2px solid var(--focus)", outlineOffset: "-2px" },
    ".cm-content": { caretColor: "var(--fg)", fontFamily: "ui-monospace, monospace" },
    ".cm-content ::selection": { backgroundColor: "var(--bg-selected)", color: "var(--fg-selected)" },
    ".cm-gutters": { backgroundColor: "var(--bg-panel)", color: "var(--fg-muted)", borderRight: "1px solid var(--border)" },
    ".cm-scroller": { overflow: "auto" },
  });

  function makeState(text: string) {
    return EditorState.create({
      doc: text,
      extensions: [
        lineNumbers(), history(), EditorView.lineWrapping, theme, syntaxHighlighting(highlight),
        ...(isMd ? [markdown()] : []),
        keymap.of([{ key: "Mod-s", run: () => { void save(); return true; } }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ "aria-label": `Editor: ${path}` }),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return;
          doc = u.state.doc.toString();
          if (status !== "conflict") { status = "modified"; schedule(); }
        }),
      ],
    });
  }

  function schedule() { clearTimeout(timer); timer = setTimeout(() => void save(), AUTOSAVE_MS); }

  async function load(p: string) {
    status = "loading"; message = "";
    try {
      const item = await readText(p);
      if (p !== path) return; // switched meanwhile
      rev = item.rev; loadedPath = p; sources = new Map(); dropRasters(); svgUrl = ""; diagramError = ""; doc = item.content;
      if (view) view.setState(makeState(item.content));
      else {
        // Shadow root: style-mod then uses constructable stylesheets instead of <style> tags,
        // which the production CSP (style-src 'self', no 'unsafe-inline') would block (S-FUN-26).
        shadow ??= host.attachShadow({ mode: "open" });
        view = new EditorView({ state: makeState(item.content), parent: shadow, root: shadow });
      }
      status = "saved";
    } catch (e) { status = "error"; message = String(e); loadedPath = ""; }
  }

  // Saves run one after another (C3-03): a save never starts with a rev that an earlier save will replace.
  let chain: Promise<void> = Promise.resolve();
  function save(force = false): Promise<void> {
    clearTimeout(timer);
    chain = chain.then(() => doSave(force));
    return chain;
  }

  /** Save current buffer; `force` overwrites a file changed or deleted outside the app (after explicit user choice). */
  async function doSave(force: boolean) {
    if (!view || !loadedPath || (status !== "modified" && !force)) return;
    const p = loadedPath, text = view.state.doc.toString();
    status = "saving";
    try {
      let base = rev;
      if (force) {
        // C3-04: file deleted outside → recreate it (rev null) instead of failing on the read.
        try { base = (await readText(p)).rev; } catch (e) { if (/: not found$/.test(String(e))) base = null; else throw e; }
      }
      const next = await writeText(p, text, base);
      if (loadedPath !== p) return; // item switched meanwhile (should not happen: switching waits for saves)
      rev = next;
      status = view.state.doc.toString() === text ? "saved" : "modified";
      message = "";
      if (status === "modified") schedule();
    } catch (e) {
      if (loadedPath !== p) return;
      message = String(e);
      status = /changed outside|deleted outside/.test(message) ? "conflict" : "error";
    }
  }

  /** Save pending changes now. true when nothing is left unsaved (C3-01/C3-02: callers keep the item if false). */
  export async function flush(): Promise<boolean> {
    if (status === "modified" || status === "saving") await save();
    if (status === "modified") await save(); // typed during the save
    return !view || !loadedPath || status === "saved";
  }

  async function reloadFromDisk() { await load(loadedPath); }

  // Switching items: save the old one first (Zim-style autosave), then load the new one.
  // If the save fails (conflict/error) the old buffer stays, with its message (C3-02).
  $effect(() => {
    const p = path;
    if (p === untrack(() => loadedPath)) return;
    (async () => { if (loadedPath && !(await flush())) return; if (p === path) await load(p); })();
  });

  onDestroy(() => { clearTimeout(linkNoteTimer); clearTimeout(embedTimer); clearTimeout(svgTimer); clearTimeout(diagramTimer); dropRasters(); if (status === "modified") void save(); clearTimeout(timer); view?.destroy(); });

  // S-FUN-54: links never navigate the app window; http/https/mailto open in the system browser / mail
  // client (checked by the backend), anything else gives a short note. Middle click (auxclick) the same.
  const LINK_NOTE_MS = 6000;
  let linkNote = $state("");
  let linkNoteTimer: ReturnType<typeof setTimeout> | undefined;
  function previewClick(e: MouseEvent) {
    const a = linkOf(e.target);
    if (!a) return;
    e.preventDefault();
    if (e.type === "auxclick" && e.button !== 1) return; // right click: context menu handling elsewhere
    void openLink(a.getAttribute("href")).then((note) => {
      clearTimeout(linkNoteTimer);
      linkNote = note ?? "";
      if (note) linkNoteTimer = setTimeout(() => (linkNote = ""), LINK_NOTE_MS);
    });
  }
</script>

<div class="editor">
  <div class="toolbar">
    <code class="path">{loadedPath || path}</code>
    <span class="status" role="status">
      {status === "saved" ? "Saved" : status === "modified" ? "Modified" : status === "saving" ? "Saving…" : status === "loading" ? "Loading…" : status === "conflict" ? "Conflict" : "Error"}
    </span>
    <button onclick={() => save()} aria-disabled={status !== "modified"}>Save</button>
    {#if hasPreview}<button aria-pressed={showPreview} onclick={() => (showPreview = !showPreview)}>Preview</button>{/if}
  </div>
  {#if message}
    <div class="msg" role="alert">
      ⚠ {message}
      {#if status === "conflict"}
        <button onclick={reloadFromDisk}>Reload from disk (lose my changes)</button>
        <button onclick={() => save(true)}>Overwrite with my version</button>
      {/if}
    </div>
  {/if}
  <div class="panes" class:split={hasPreview && showPreview}>
    <div class="cm" bind:this={host}></div>
    {#if isMd && showPreview}
      <!-- markdown-it with html:false: raw HTML escaped (T-TXT-02) -->
      <!-- click handler only handles links (S-FUN-54); keyboard activation of links also fires click -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="preview" onclick={previewClick} onauxclick={previewClick} ondragstart={(e) => { if (linkOf(e.target)) e.preventDefault(); }}>
        {#if linkNote}<div class="link-note" role="status">⚠ {linkNote}</div>{/if}
        <article aria-label="Preview">{@html preview}</article>
      </div>
    {:else if isSvgItem && showPreview}
      <div class="preview svg">{#if svgUrl}<img src={svgUrl} alt="SVG preview of {path}" />{/if}</div>
    {:else if itemKind && showPreview}
      <div class="preview svg">
        {#if rendering}<div class="rendering" role="status">Rendering {KIND_NAME[rendering]} diagram…</div>{/if}
        {#if diagramError}<div class="diagram-error" role="alert">⚠ {diagramError}</div>{/if}
        {#if svgUrl}<img src={svgUrl} alt="Diagram preview of {path}" />{/if}
        {#if probe}
          <details class="probe"><summary>Sandbox probe (spike)</summary>
            <ul>{#each Object.entries(probe) as [k, v]}<li><code>{k}</code>: {v}</li>{/each}</ul>
          </details>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .editor { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .toolbar { display: flex; gap: 10px; align-items: center; padding: 4px 0 6px; }
  .path { color: var(--fg); }
  .status { color: var(--fg-muted); margin-left: auto; }
  .msg { border: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 6px; margin-bottom: 6px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .link-note { position: sticky; top: 0; border: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 4px 6px; margin-top: 6px; overflow-wrap: anywhere; }
  .panes { flex: 1; display: grid; grid-template-columns: 1fr; min-height: 0; gap: 8px; }
  .panes.split { grid-template-columns: 1fr 1fr; }
  .cm { min-height: 0; border: 1px solid var(--border); overflow: hidden; }
  .preview { overflow: auto; border: 1px solid var(--border); padding: 0 12px; color: var(--fg); background: var(--bg); }
  .preview :global(a) { color: var(--accent); }
  .preview :global(code), .preview :global(pre) { background: var(--bg-panel); color: var(--fg); }
  .preview :global(pre) { padding: 6px; overflow: auto; }
  .preview :global(blockquote) { border-left: 3px solid var(--border); margin-left: 0; padding-left: 10px; }
  .preview :global(.embed) { border: 1px dashed var(--border); background: var(--bg-panel); color: var(--fg); padding: 6px; margin: 8px 0; }
  .preview :global(.embed-error) { border-style: solid; }
  .preview :global(.embed-caption) { color: var(--fg-muted); font-size: 0.9em; margin-bottom: 4px; }
  .preview :global(.embed-output) { color: var(--fg-muted); font-style: italic; }
  .preview :global(.embed pre) { margin: 0; }
  .preview :global(img) { max-width: 100%; height: auto; }
  .preview.svg { padding: 8px; }
  .diagram-error { border: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 6px; margin-bottom: 8px; white-space: pre-wrap; font-family: ui-monospace, monospace; }
  .probe { margin-top: 12px; color: var(--fg); }
  .rendering { color: var(--fg-muted); font-style: italic; margin-bottom: 8px; }
  button[aria-disabled="true"] { color: var(--fg-disabled); cursor: default; }
</style>
