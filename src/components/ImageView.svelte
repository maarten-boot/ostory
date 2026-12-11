<script lang="ts">
  // S-FUN-42: raster picture view (read-only). Bytes → blob: URL → <img>; URL revoked on change/destroy.
  import { onDestroy, untrack } from "svelte";
  import { readBytes } from "../lib/project";
  import { rasterMime } from "../lib/picture";

  let { path }: { path: string } = $props();
  let url = $state("");
  let info = $state("");
  let error = $state("");
  let gen = 0;

  $effect(() => {
    const p = path, g = ++gen;
    error = ""; info = "Loading…";
    // C5-05: no old picture under the new name while loading.
    if (untrack(() => url)) { URL.revokeObjectURL(untrack(() => url)); url = ""; }
    readBytes(p).then((buf) => {
      if (g !== gen) return;
      url = URL.createObjectURL(new Blob([buf], { type: rasterMime(p) ?? "application/octet-stream" }));
      info = `${(buf.byteLength / 1024).toFixed(1)} KiB`;
    }).catch((e) => { if (g === gen) { error = String(e); info = ""; } });
  });
  onDestroy(() => { gen++; if (url) URL.revokeObjectURL(url); });
</script>

<div class="imageview">
  <div class="toolbar"><code>{path}</code><span class="info" role="status">{info}</span></div>
  {#if error}<div class="msg" role="alert">⚠ {error}</div>
  {:else if url}<div class="frame"><img src={url} alt={path} onerror={() => { error = "cannot display this image (damaged file or format not supported by this system)"; info = ""; }} /></div>{/if}
</div>

<style>
  .imageview { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .toolbar { display: flex; gap: 10px; align-items: center; padding: 4px 0 6px; color: var(--fg); }
  .info { color: var(--fg-muted); margin-left: auto; }
  .msg { border: 1px solid var(--border); background: var(--bg-panel); color: var(--fg); padding: 6px; }
  .frame { flex: 1; overflow: auto; border: 1px solid var(--border); background: var(--bg); padding: 8px; }
  img { max-width: 100%; height: auto; }
</style>
