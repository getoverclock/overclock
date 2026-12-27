/**
 * Submitting from VS Code with the cph-ng extension, in the full build only. The router that cph-ng starts on this
 * computer hands the code to the service worker (`keeper.ts`), a card on the problem page asks the person
 * (`editor-request-card.ts`), and the submit box sends it. docs/features.md describes it, D209 decides it.
 */
import { browser } from 'wxt/browser';

/**
 * The key in `storage.local`. Not a synced setting and not part of a backup: the editor and its port belong to one
 * computer. It is not in `STORAGE_KEYS`, because the store build must not hold it.
 */
export const EDITOR_SUBMIT_KEY = 'editorSubmit';

/** The port cph-ng listens on unless its settings say otherwise. */
export const DEFAULT_ROUTER_PORT = 27121;

export interface EditorSubmitOptions {
  readonly on: boolean;
  readonly port: number;
}

/** True for a port a program of the person can listen on. */
export const isRouterPort = (port: unknown): port is number =>
  typeof port === 'number' && Number.isInteger(port) && port >= 1024 && port <= 65_535;

/** The options in a stored value of any shape. Everything but a clear yes is off. */
export function editorSubmitOptionsFrom(stored: unknown): EditorSubmitOptions {
  const { on, port } = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<EditorSubmitOptions>;
  return { on: on === true, port: isRouterPort(port) ? port : DEFAULT_ROUTER_PORT };
}

export async function readEditorSubmitOptions(): Promise<EditorSubmitOptions> {
  return editorSubmitOptionsFrom(
    (await browser.storage.local.get<Record<string, unknown>>(EDITOR_SUBMIT_KEY))[EDITOR_SUBMIT_KEY],
  );
}

export function saveEditorSubmitOptions(options: EditorSubmitOptions): Promise<void> {
  return browser.storage.local.set({ [EDITOR_SUBMIT_KEY]: options });
}

/** Calls `onChange` with the options each time they change in any page or in the popup. */
export function onEditorSubmitOptionsChanged(onChange: (options: EditorSubmitOptions) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[EDITOR_SUBMIT_KEY];
    if (area === 'local' && change) onChange(editorSubmitOptionsFrom(change.newValue));
  });
}
