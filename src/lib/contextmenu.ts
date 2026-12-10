// S-UI-15: in release builds the webview's own right-click menu (Reload, Back, Inspect…) is blocked,
// except in editable places, where Cut/Copy/Paste stay. Dev and debug builds keep the full menu.

/** Minimal shape of an element on the event path (keeps this testable without a DOM). */
export interface PathEntry {
  tagName?: string;
  isContentEditable?: boolean;
  readOnly?: boolean;
  type?: string;
}

const TEXT_INPUTS = new Set(["", "text", "search", "url", "email", "tel", "password", "number"]);

/** True when the event path contains an editable element (text field, textarea, contenteditable). */
export function allowNativeMenu(path: readonly PathEntry[]): boolean {
  return path.some((el) => {
    if (el.isContentEditable) return true;
    const tag = el.tagName?.toUpperCase();
    if (tag === "TEXTAREA") return !el.readOnly;
    if (tag === "INPUT") return !el.readOnly && TEXT_INPUTS.has((el.type ?? "").toLowerCase());
    return false;
  });
}

/** Install the guard. composedPath() reaches into the editor's shadow root. */
export function installMenuGuard(target: Pick<Document, "addEventListener">): void {
  target.addEventListener("contextmenu", (e) => {
    if (!allowNativeMenu(e.composedPath() as PathEntry[])) e.preventDefault();
  });
}
