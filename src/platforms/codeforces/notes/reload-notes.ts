import { browser } from 'wxt/browser';

import { entriesKeptForReload, keepForReload, storeAllKeptForReload } from '@/core/features/reload-text';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { joinNotes } from './join-notes';
import { restoreNote, type StoredNote } from './saved-notes';

interface NoteForReload extends StoredNote {
  readonly key: string;
  /** The text that was stored when the writing began. */
  readonly base: string;
}

/** Keeps a note that is written in a tab without the extension, and says whether it did. */
export function keepNoteForReload(note: NoteForReload): boolean {
  return keepForReload('note', note.key, note.text === note.base ? '' : JSON.stringify(note));
}

let storing: Promise<void> | null = null;

/** Stores the notes that this tab kept before the reload. A text that another tab stored meanwhile stays under it. */
export function storeNotesKeptForReload(): Promise<void> {
  storing ??= storeAllKeptForReload('note', async (text) => {
    const { key, base, ...note } = JSON.parse(text) as NoteForReload;
    const storageKey = STORAGE_KEYS.note(key);
    const stored = await browser.storage.local.get<Record<string, StoredNote | undefined>>(storageKey);
    const other = stored[storageKey]?.text ?? '';
    await restoreNote(key, { ...note, text: other === base ? note.text : joinNotes(note.text, other) });
  }).finally(() => {
    storing = null;
  });
  return storing;
}

/** Reads notes, but not before the ones that this tab kept are stored: an editor on the older text would save over them. */
export function readAfterKeptNotes<T>(read: () => Promise<T>): Promise<T> {
  return storing || entriesKeptForReload('note').length > 0 ? storeNotesKeptForReload().then(read) : read();
}
