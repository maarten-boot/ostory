// Per-user settings (S-UI-06). Backed by settings.json via Tauri; in-memory fallback outside Tauri (tests, browser).
import { invoke, isTauri } from "@tauri-apps/api/core";

export type Settings = Record<string, unknown>;
let memory: Settings = {};

export async function loadSettings(): Promise<{ settings: Settings; error?: string }> {
  if (!isTauri()) return { settings: memory };
  try {
    return { settings: await invoke<Settings>("load_settings") };
  } catch (e) {
    return { settings: {}, error: String(e) };
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  if (!isTauri()) { memory = s; return; }
  await invoke("save_settings", { value: s });
}

export async function settingsPath(): Promise<string> {
  if (!isTauri()) return "(in memory — not running in Tauri)";
  try { return await invoke<string>("settings_path"); } catch (e) { return `(unknown: ${e})`; }
}
