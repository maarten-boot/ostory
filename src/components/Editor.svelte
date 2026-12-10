<script lang="ts">
  // S-FUN-38: text item editor (CodeMirror 6) with autosave, conflict handling, markdown preview (S-FUN-04).
  // Colours only from theme variables (S-UI-02); native selection uses the checked --fg-selected/--bg-selected pair.
  import { onDestroy } from "svelte";
  import { EditorState } from "@codemirror/state";
  import { EditorView, keymap, lineNumbers } from "@codemirror/view";
  import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
  import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
  import { markdown } from "@codemirror/lang-markdown";
  import { tags as t } from "@lezer/highlight";
  import { readText, writeText } from "../lib/project";
  import { renderMarkdown } from "../lib/markdown";

  let { path }: { path: string } = $props();

  const AUTOSAVE_MS = 1500;
  let host: HTMLDivElement;
  let view: EditorView | null = null;
  let shadow: ShadowRoot | null = null;
  let rev: string | null = null;
  let loadedPath = "";
  let status: "loading" | "saved" | "modified" | "saving" | "conflict" | "error" = $state("loading");
  let message = $state("");
  let doc = $state("");
  let showPreview = $state(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const isMd = $derived(/\.(md|markdown)$/i.test(path));
  const preview = $derived(isMd && showPreview ? renderMarkdown(doc) : "");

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
      rev = item.rev; loadedPath = p; doc = item.content;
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

  /** Save current buffer; `force` overwrites a file changed outside the app (after explicit user choice). */
  async function save(force = false) {
    clearTimeout(timer);
    if (!view || !loadedPath || (status !== "modified" && !force)) return;
    const p = loadedPath, text = view.state.doc.toString();
    status = "saving";
    try {
      const base = force ? (await readText(p)).rev : rev;
      rev = await writeText(p, text, base);
      if (loadedPath === p) status = view.state.doc.toString() === text ? "saved" : "modified";
      message = "";
    } catch (e) {
      message = String(e);
      status = /changed outside|deleted outside/.test(message) ? "conflict" : "error";
    }
  }

  async function reloadFromDisk() { await load(loadedPath); }

  // Switching items: save the old one first (Zim-style autosave), then load the new one.
  $effect(() => {
    const p = path;
    if (p === loadedPath) return;
    (async () => { if (status === "modified") await save(); await load(p); })();
  });

  onDestroy(() => { if (status === "modified") void save(); clearTimeout(timer); view?.destroy(); });

  function previewClick(e: MouseEvent) {
    // Links must not navigate the app window; opening in the system browser comes later.
    if ((e.target as HTMLElement).closest("a")) e.preventDefault();
  }
</script>

<div class="editor">
  <div class="toolbar">
    <code class="path">{path}</code>
    <span class="status" role="status">
      {status === "saved" ? "Saved" : status === "modified" ? "Modified" : status === "saving" ? "Saving…" : status === "loading" ? "Loading…" : status === "conflict" ? "Conflict" : "Error"}
    </span>
    <button onclick={() => save()} aria-disabled={status !== "modified"}>Save</button>
    {#if isMd}<button aria-pressed={showPreview} onclick={() => (showPreview = !showPreview)}>Preview</button>{/if}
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
  <div class="panes" class:split={isMd && showPreview}>
    <div class="cm" bind:this={host}></div>
    {#if isMd && showPreview}
      <!-- markdown-it with html:false: raw HTML escaped (T-TXT-02) -->
      <!-- click handler only blocks link navigation; keyboard activation of links also fires click -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="preview" onclick={previewClick}><article aria-label="Preview">{@html preview}</article></div>
    {/if}
  </div>
</div>

<style>
  .editor { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .toolbar { display: flex; gap: 10px; align-items: center; padding: 4px 0 6px; }
  .path { color: var(--fg); }
  .status { color: var(--fg-muted); margin-left: auto; }
  .msg { border: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 6px; margin-bottom: 6px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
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
  button[aria-disabled="true"] { color: var(--fg-disabled); cursor: default; }
</style>
