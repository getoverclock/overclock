import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone } from '@/core/features/extension-context';
import { onStorageChanged } from '@/core/storage/storage-changes';
import { noteProblemKey, readSavedNotes } from '@/platforms/codeforces/notes/saved-notes';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import {
  type PracticeChoices,
  readPracticeChoices,
  storePracticeChoice,
} from '@/platforms/codeforces/practice/practice-choices';
import {
  loadPracticeLog,
  readPracticeSnapshot,
  readPracticeUi,
  storePracticeUi,
} from '@/platforms/codeforces/practice/practice-sources';
import { currentHandle } from '@/platforms/codeforces/session';
import { hintedKeys, PRACTICE_KEYS } from '@/platforms/codeforces/shortcut-keys';
import { hasAccountChanged, onAccountChanged, showAccountNotice } from '@/platforms/codeforces/signed-in-account';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';
import { showMessageToast } from '@/platforms/codeforces/ui/toast-stack';
import { getSettings, onSettingsChanged } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { coverWhileLoading, removeCover } from './frame';
import type { NoteFacts, PracticeView } from './practice-view-host';

const HASH = '#oc-practice';
/** A note saves while the user types it. */
const NOTES_SETTLE_MS = 400;

/** What the view leaves in its history entry: this tab added the entry, so closing may go back over it. */
const OWN_ENTRY = { ocPractice: true } as const;

const isAtView = (): boolean => location.hash === HASH;
const isOwnEntry = (): boolean => (history.state as Partial<typeof OWN_ENTRY> | null)?.ocPractice === true;

/** Reads the stored first draw as soon as the header names the user, before the rest of the page is parsed. */
async function readSnapshot() {
  await whenElementParsed('.lang-chooser a[href^="/profile/"]');
  const early = currentHandle();
  const [snapshot] = await Promise.all([readPracticeSnapshot(early), whenDocumentReady()]);
  // The link can be there before its text is.
  const handle = currentHandle();
  return { handle, snapshot: handle === early ? snapshot : await readPracticeSnapshot(handle) };
}

function onNotesChanged(listener: (notes: NoteFacts) => void): () => void {
  let timer = 0;
  const read = async (): Promise<void> => {
    const { notes, reviews } = await readSavedNotes();
    listener({
      keys: new Set(notes.map((note) => note.key)),
      notReviewed: notes.filter((note) => !reviews[note.key]).length,
    });
  };
  const onChanged = (changes: Record<string, unknown>, area: string): void => {
    if (area !== 'local') return;
    if (!Object.keys(changes).some((key) => key === STORAGE_KEYS.noteReviews || noteProblemKey(key))) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => void read(), NOTES_SETTLE_MS);
  };
  const stop = onStorageChanged(onChanged);
  return () => {
    clearTimeout(timer);
    stop();
  };
}

function onChoicesChanged(listener: (choices: PracticeChoices) => void): () => void {
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    const change = changes[STORAGE_KEYS.practiceChoices];
    if (area === 'local' && change) listener((change.newValue ?? {}) as PracticeChoices);
  };
  return onStorageChanged(onChanged);
}

/** Opens and closes the view as the address enters and leaves `#oc-practice`. */
function createController(): { readonly sync: (isReturn: boolean) => void; readonly open: () => void } {
  let view: PracticeView | null = null;
  let isOpening = false;
  let isLeaving = false;

  const dropHash = (): void => {
    history.replaceState(null, '', location.pathname + location.search);
  };

  const leave = (): void => {
    if (isLeaving || !isAtView()) return;
    if (isOwnEntry()) {
      // Back answers a moment later; a second Esc before that must not leave the page.
      isLeaving = true;
      history.back();
      return;
    }
    dropHash();
    sync(false);
  };

  const mount = async (isReturn: boolean): Promise<void> => {
    const [settings, ui, choices, { handle, snapshot }] = await Promise.all([
      getSettings(),
      readPracticeUi(),
      readPracticeChoices(),
      readSnapshot(),
      window.ocOpenPracticeView ? null : loadTabScript('practice-view'),
    ]);
    if (!isAtView()) return;
    if (!settings.practicePage) {
      dropHash();
      return;
    }
    if (!window.ocOpenPracticeView) throw new Error('The practice view script did not load');
    view = window.ocOpenPracticeView({
      handle,
      settings,
      snapshot,
      ui,
      choices,
      isReturn,
      load: loadPracticeLog,
      openKeys: () => hintedKeys(PRACTICE_KEYS) ?? [],
      storeUi: storePracticeUi,
      storeChoice: storePracticeChoice,
      onChoicesChanged,
      onNotesChanged,
      onSettingsChanged,
      emitPageEvent,
      count,
      leave,
    });
    count('practice.open');
  };

  function sync(isReturn: boolean): void {
    isLeaving = false;
    if (isAtView() && hasAccountChanged()) {
      dropHash();
      showAccountNotice();
    }
    if (!isAtView()) {
      view?.close();
      view = null;
      return;
    }
    if (view || isOpening) return;
    isOpening = true;
    mount(isReturn)
      .catch((error: unknown) => {
        console.error('[Overclock] My practice did not open', error);
        dropHash();
        showMessageToast(
          isExtensionGone()
            ? 'Overclock was updated. Reload the page to open My practice.'
            : 'My practice did not open. Try again.',
        );
      })
      .finally(() => {
        isOpening = false;
        removeCover(view !== null);
      });
  }

  onAccountChanged(() => {
    if (isAtView()) sync(false);
  });

  return {
    sync,
    open() {
      if (isAtView()) return;
      history.pushState(OWN_ENTRY, '', HASH);
      sync(false);
    },
  };
}

/**
 * My practice: recent contests and problems and what was left open, drawn over the current page at `#oc-practice`.
 * Its code is `src/entrypoints/practice-view.ts`, which a tab loads the first time it opens the view.
 */
export const practiceView: ContentFeature = {
  name: 'practice-view',
  topFrameOnly: true,
  matches: () => true,
  start() {
    const { sync, open } = createController();
    const openIfOn = (): void => {
      void getSettings().then((settings) => {
        if (settings.practicePage) open();
      });
    };
    window.addEventListener('popstate', () => {
      sync(isOwnEntry());
    });
    window.addEventListener('hashchange', () => {
      // A link to the address adds an entry without the mark.
      if (isAtView() && !isOwnEntry()) history.replaceState(OWN_ENTRY, '');
      sync(false);
    });
    onPageEvent('oc-open-practice', openIfOn);
    if (!isAtView()) return;
    coverWhileLoading(readPracticeUi);
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    sync(navigation?.type === 'reload' || navigation?.type === 'back_forward');
  },
};
