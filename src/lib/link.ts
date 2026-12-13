// S-FUN-54: preview links open in the system browser / mail client. The Rust command `open_link`
// decides what may be opened (http, https, mailto only); this module only forwards and words the result.
import { invoke, isTauri } from "@tauri-apps/api/core";

/** Open `href` outside the app. Resolves to null when handed to the system, else a message for the user. */
export async function openLink(href: string | null): Promise<string | null> {
  if (!href) return "Link not opened: it has no target";
  if (!isTauri()) return `Link not opened (not running in the desktop app): ${href}`;
  try {
    await invoke("open_link", { url: href });
    return null;
  } catch (e) {
    return `Link not opened: ${String(e)}`;
  }
}

type Closest = { closest(sel: string): Element | null };
type Target = Partial<Closest> & { parentElement?: (Partial<Closest> & object) | null };

/** The link a preview click/auxclick lands on, if any (also when the target is a text node inside the link).
 *  Duck-typed (no DOM classes needed), so it is unit-tested without a DOM. */
export function linkOf(target: EventTarget | Target | null): Element | null {
  let t = target as Target | null;
  if (t && typeof t.closest !== "function") t = t.parentElement ?? null;
  return t && typeof t.closest === "function" ? t.closest("a") : null;
}
