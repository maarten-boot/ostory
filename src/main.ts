import { mount } from "svelte";
import { invoke, isTauri } from "@tauri-apps/api/core";
import App from "./App.svelte";
import { loadSettings } from "./lib/settings";
import { applyTheme, normalizeTheme, themeFor } from "./lib/theme";
import { installMenuGuard } from "./lib/contextmenu";

// S-UI-15: release builds block the webview's own right-click menu (except in editable places).
if (isTauri()) {
  invoke<boolean>("debug_build")
    .then((debug) => { if (!debug) installMenuGuard(document); })
    .catch(() => installMenuGuard(document));
}

// I-04: read settings and apply the saved theme before the first paint of the app (no AA flash).
loadSettings().then((initial) => {
  applyTheme(document.documentElement, themeFor(normalizeTheme(initial.settings.theme).config));
  mount(App, { target: document.getElementById("app")!, props: { initial } });
});
