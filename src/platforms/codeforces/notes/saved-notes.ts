import { browser } from 'wxt/browser';

import { isBlankNote } from '@/core/format/markdown-text';
import { updateStoredValue } from '@/core/storage/stored-value';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

/** A private note on a problem, as stored under `STORAGE_KEYS.note`. */
export interface StoredNote {
  readonly text: string;
  /** Save time in milliseconds. */
  readonly t: number;
  /** The problem's title as its page wrote it, for example `A. Watermelon`. */
  readonly name: string;
  /** The problem's page, kept for a group problem only: its address cannot be built from its key. */
  readonly path?: string;
}

/** A stored note with the problem it belongs to. */
export interface SavedNote extends StoredNote {
  /** Problem key, for example `1932C`. */
  readonly key: string;
}

/**
 * The last review of a note in Revise mode: its time in milliseconds, or that time with `forgot` when the user could
 * not recall the note, which puts it first in the next session.
 */
export type NoteReview = number | { readonly at: number; readonly forgot: true };

/** The last review of each note, by problem key. */
export type NoteReviews = Readonly<Record<string, NoteReview>>;

export const reviewedAt = (review: NoteReview | undefined): number =>
  typeof review === 'object' ? review.at : (review ?? 0);
export const wasForgotten = (review: NoteReview | undefined): boolean => typeof review === 'object';

const NOTE_PREFIX = STORAGE_KEYS.note('');
/** The only kind of page a note may link to by itself, because an imported file can hold any text. */
const GROUP_PROBLEM_PATH = /^\/group\/[A-Za-z0-9]+\/contest\/\d+\/problem\/[A-Za-z0-9]+$/;

/** The problem key of a note's storage key; `null` for any other storage key. */
export function noteProblemKey(storageKey: string): string | null {
  return storageKey.startsWith(NOTE_PREFIX) ? storageKey.slice(NOTE_PREFIX.length) : null;
}

/**
 * The storage keys of every note, from Chrome's own key list, so no value is read to find them. `null` on Chrome
 * before 130, which cannot list keys: the caller then reads the whole area.
 */
export async function noteStorageKeys(): Promise<string[] | null> {
  if (!('getKeys' in browser.storage.local)) return null;
  return (await browser.storage.local.getKeys()).filter((key) => key.startsWith(NOTE_PREFIX));
}

/** The notes with text among records read from `storage.local`. */
export function notesAmong(local: Readonly<Record<string, unknown>>): SavedNote[] {
  return Object.entries(local).flatMap(([storageKey, value]) => {
    const key = noteProblemKey(storageKey);
    const note = value as Partial<StoredNote> | null | undefined;
    if (!key || !note?.text || isBlankNote(note.text)) return [];
    const path = typeof note.path === 'string' && GROUP_PROBLEM_PATH.test(note.path) ? { path: note.path } : {};
    return [{ key, text: note.text, t: note.t ?? 0, name: typeof note.name === 'string' ? note.name : '', ...path }];
  });
}

/** Every saved note and when each was last reviewed. */
export async function readSavedNotes(): Promise<{ notes: SavedNote[]; reviews: NoteReviews }> {
  const keys = await noteStorageKeys();
  const local = await browser.storage.local.get<Record<string, unknown>>(keys && [...keys, STORAGE_KEYS.noteReviews]);
  return { notes: notesAmong(local), reviews: (local[STORAGE_KEYS.noteReviews] as NoteReviews | undefined) ?? {} };
}

export async function removeNote(problemKey: string): Promise<void> {
  await browser.storage.local.remove(STORAGE_KEYS.note(problemKey));
}

/** Writes a note as it is, with the save time it carries. */
export async function restoreNote(problemKey: string, note: StoredNote): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.note(problemKey)]: note });
}

/** Brings back removed notes, except where a new note stands by now. */
export async function restoreRemovedNotes(notes: readonly SavedNote[]): Promise<void> {
  const storageKeys = notes.map(({ key }) => STORAGE_KEYS.note(key));
  const taken = await browser.storage.local.get<Record<string, unknown>>(storageKeys);
  const back = notes.filter(({ key }) => !taken[STORAGE_KEYS.note(key)]);
  await browser.storage.local.set(
    Object.fromEntries<StoredNote>(back.map(({ key, ...note }) => [STORAGE_KEYS.note(key), note])),
  );
}

/** Records the last review of the note on `problemKey`. */
export async function saveNoteReview(problemKey: string, review: NoteReview): Promise<void> {
  await updateStoredValue<NoteReviews>(STORAGE_KEYS.noteReviews, (reviews = {}) => ({
    ...reviews,
    [problemKey]: review,
  }));
}
