/**
 * Keeps what a person writes in a tab whose script lost the extension, until the page is loaded again. Only the page's
 * own storage of this tab is left then. A script of the page can read it, as it can read the open field (D111). Never
 * for private messages (D262).
 */
export type ReloadKind = 'code' | 'note' | 'comment' | 'timer';

/** The kinds that a person wrote. */
const KINDS: readonly ReloadKind[] = ['code', 'note', 'comment'];
/**
 * On `<html>`, the places whose newest text this tab could not keep. In the page, because every script of a tab has its
 * own copy of this module.
 */
const UNKEPT = 'data-oc-unkept-text';
const CHANGED_EVENT = 'oc-kept-for-reload';
const ASKED_EVENT = 'oc-keep-for-reload-now';

const prefixOf = (kind: ReloadKind): string => `oc-${kind}-for-reload:`;

/** Keeps `text` of one place, for example a problem, and says whether it did. An empty text removes it. */
export function keepForReload(kind: ReloadKind, place: string, text: string): boolean {
  let isKept: boolean;
  try {
    if (text) sessionStorage.setItem(prefixOf(kind) + place, text);
    else sessionStorage.removeItem(prefixOf(kind) + place);
    isKept = (sessionStorage.getItem(prefixOf(kind) + place) ?? '') === text;
  } catch {
    // The browser gives this page no storage, or it is full.
    isKept = !text;
  }
  if (KINDS.includes(kind)) markUnkept(encodeURIComponent(prefixOf(kind) + place), !isKept);
  document.dispatchEvent(new Event(CHANGED_EVENT));
  return isKept;
}

function markUnkept(place: string, isUnkept: boolean): void {
  const root = document.documentElement;
  const places = new Set((root.getAttribute(UNKEPT) ?? '').split(' ').filter(Boolean));
  if (isUnkept) places.add(place);
  else places.delete(place);
  if (places.size > 0) root.setAttribute(UNKEPT, [...places].join(' '));
  else root.removeAttribute(UNKEPT);
}

/** What becomes of the texts written in this tab when the page is loaded again; 'none' while there are none. */
export function textsAfterReload(): 'none' | 'kept' | 'lost' {
  if (document.documentElement.hasAttribute(UNKEPT)) return 'lost';
  return KINDS.some((kind) => entriesKeptForReload(kind).length > 0) ? 'kept' : 'none';
}

/** True when a text that this tab keeps holds `text`, also inside a record. */
export function isKeptForReload(text: string): boolean {
  const inRecord = JSON.stringify(text).slice(1, -1);
  return KINDS.some((kind) => entriesKeptForReload(kind).some(([, kept]) => kept === text || kept.includes(inRecord)));
}

/** Lets every open editor of this tab keep its text now, before a reload that we offer. */
export function keepAllTextsNow(): void {
  document.dispatchEvent(new Event(ASKED_EVENT));
}

/** Calls `keep` before each reload that we offer. Returns how to stop that. */
export function onKeepTextsNow(keep: () => void): () => void {
  document.addEventListener(ASKED_EVENT, keep);
  return () => {
    document.removeEventListener(ASKED_EVENT, keep);
  };
}

/** Calls `listener` after every try to keep a text, by any script of this tab. */
export function onTextKeptForReload(listener: () => void): void {
  document.addEventListener(CHANGED_EVENT, listener);
}

/** The text that this tab kept for a place before the reload, once. */
export function takeKeptForReload(kind: ReloadKind, place: string): string | null {
  try {
    const text = sessionStorage.getItem(prefixOf(kind) + place);
    sessionStorage.removeItem(prefixOf(kind) + place);
    return text;
  } catch {
    return null;
  }
}

/** What this tab holds of one kind, by its key. */
export function entriesKeptForReload(kind: ReloadKind): [string, string][] {
  try {
    return Object.entries<string>(sessionStorage).filter(([key]) => key.startsWith(prefixOf(kind)));
  } catch {
    return [];
  }
}

/**
 * Hands every text of one kind to `store`, and lets go of it only when it is stored: the page may go away in between.
 * A text that `store` refuses stays, and the others still go on.
 */
export async function storeAllKeptForReload(kind: ReloadKind, store: (text: string) => Promise<void>): Promise<void> {
  for (const [key, text] of entriesKeptForReload(kind)) {
    try {
      await store(text);
      if (sessionStorage.getItem(key) === text) sessionStorage.removeItem(key);
    } catch (error) {
      console.error('[Overclock] storing a text from before the reload failed', error);
    }
  }
}

/** Every text of one kind that this tab kept before the reload, once. */
export function takeAllKeptForReload(kind: ReloadKind): string[] {
  try {
    const prefix = prefixOf(kind);
    const places = Object.keys(sessionStorage).flatMap((key) =>
      key.startsWith(prefix) ? [key.slice(prefix.length)] : [],
    );
    return places.flatMap((place) => takeKeptForReload(kind, place) ?? []);
  } catch {
    return [];
  }
}
