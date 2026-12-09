import { mount } from "svelte";
import App from "./App.svelte";
import { applyTheme, PRESETS } from "./lib/theme";

applyTheme(document.documentElement, PRESETS.AA);
export default mount(App, { target: document.getElementById("app")! });
