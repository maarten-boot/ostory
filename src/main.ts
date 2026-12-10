import { mount } from "svelte";
import App from "./App.svelte";
import { loadSettings } from "./lib/settings";
import { applyTheme, normalizeTheme, themeFor } from "./lib/theme";

// I-04: read settings and apply the saved theme before the first paint of the app (no AA flash).
loadSettings().then((initial) => {
  applyTheme(document.documentElement, themeFor(normalizeTheme(initial.settings.theme).config));
  mount(App, { target: document.getElementById("app")!, props: { initial } });
});
