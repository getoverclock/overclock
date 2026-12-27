import { isExtensionGone } from '@/core/features/extension-context';
import { onKeepTextsNow } from '@/core/features/reload-text';
import { isBlankNote } from '@/core/format/markdown-text';

import { joinNotes } from './join-notes';
import { keepNoteForReload } from './reload-notes';
import { removeNote, restoreNote, type StoredNote } from './saved-notes';

const SAVE_DELAY_MS = 350;
const SAVED_TEXT = 'Saved in this browser';
const RELOAD_TEXT = 'Reload the page to save this. The text will be here.';
const FAILED_TEXT = 'Not saved. Copy your text, then reload the page.';

/** Saves the text of one open note editor: a moment after the last key, on `flush`, and when the page goes away. */
export interface NoteSaver {
  /** Takes the editor's new text. The same text as the stored one saves nothing. */
  readonly changed: (text: string) => void;
  /** Saves text that still waits for its save delay. */
  readonly flush: () => void;
  readonly isPending: () => boolean;
  /** Takes a change of the stored note; true when another tab made it. */
  readonly isFromElsewhere: (note: StoredNote | undefined) => boolean;
  /** Keeps text that another tab saved during this edit: from now on it stands under the text written here. */
  readonly keepBoth: (other: string) => void;
  /** The stored text when it holds more than the editor shows, else `null`. */
  readonly joined: () => string | null;
}

export interface NoteSaverOptions {
  readonly key: string;
  /** The stored text the editor starts from. */
  readonly text: string;
  /** The rest of the note's record, read at each save. */
  readonly record: () => Pick<StoredNote, 'name' | 'path'>;
  /** The line that says whether the text is saved. */
  readonly status: HTMLElement;
  /** Runs right before each save, and before each text kept for a reload, with the record written, or `null` when a note with nothing to read is removed. */
  readonly onSave?: (note: StoredNote | null) => void;
}

export function createNoteSaver({ key, text, record, status, onSave }: NoteSaverOptions): NoteSaver {
  let mine = text;
  let stored = text;
  let others = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopKeeping: (() => void) | undefined;
  /** Save times of the records written here; 0 stands for a removal. */
  const written = new Set<number>();

  const settle = (): void => {
    clearTimeout(timer);
    timer = undefined;
    removeEventListener('pagehide', flush);
    stopKeeping?.();
  };
  const waitToSave = (): void => {
    if (timer === undefined) {
      addEventListener('pagehide', flush);
      stopKeeping = onKeepTextsNow(flush);
    }
  };

  // One write with nothing awaited before it: a page that is going away still sends it.
  function save(): void {
    settle();
    const next = others ? joinNotes(mine, others) : mine;
    if (isExtensionGone()) {
      const kept = { text: next, t: Date.now(), ...record() };
      onSave?.(isBlankNote(next) ? null : kept);
      const isKept = keepNoteForReload({ key, ...kept, base: stored });
      status.textContent = next === stored ? SAVED_TEXT : isKept ? RELOAD_TEXT : FAILED_TEXT;
      return;
    }
    if (next === stored) {
      status.textContent = SAVED_TEXT;
      return;
    }
    const before = stored;
    stored = next;
    const note = isBlankNote(next) ? null : { text: next, t: Date.now(), ...record() };
    written.add(note?.t ?? 0);
    onSave?.(note);
    const write = async (): Promise<void> => (note ? restoreNote(key, note) : removeNote(key));
    write().then(
      () => {
        if (stored === next && timer === undefined) status.textContent = SAVED_TEXT;
      },
      () => {
        // The next save must write even when the text is the same.
        if (stored === next) stored = isExtensionGone() ? before : '\0';
        if (isExtensionGone()) save();
        else status.textContent = FAILED_TEXT;
      },
    );
  }
  function flush(): void {
    if (timer !== undefined) save();
  }

  return {
    changed: (next) => {
      mine = next;
      waitToSave();
      clearTimeout(timer);
      status.textContent = 'Saving…';
      timer = setTimeout(save, SAVE_DELAY_MS);
    },
    flush,
    isPending: () => timer !== undefined,
    isFromElsewhere: (note) => !written.has(note?.t ?? 0) && (note?.text ?? '') !== stored,
    keepBoth: (other) => {
      stored = other;
      others = others ? joinNotes(others, other) : other;
      waitToSave();
      timer ??= setTimeout(save, SAVE_DELAY_MS);
    },
    joined: () => (others && stored !== mine ? stored : null),
  };
}
