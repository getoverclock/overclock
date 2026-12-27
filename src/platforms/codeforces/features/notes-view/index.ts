import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone } from '@/core/features/extension-context';
import { playSound } from '@/core/sound/sound-player';
import {
  getContestInfo,
  getProblemset,
  getUserSummary,
  peekContestInfo,
  peekProblemset,
  peekUserSummary,
} from '@/platforms/codeforces/api/queries';
import { loadNoteEditor } from '@/platforms/codeforces/notes/note-editor-loader';
import { onPageEvent, type OpenNotesRequest } from '@/platforms/codeforces/page-events';
import { currentHandle } from '@/platforms/codeforces/session';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';
import { markViewOpen } from '@/platforms/codeforces/ui/open-view';
import { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { showMessageToast, showToast } from '@/platforms/codeforces/ui/toast-stack';
import { getSettings } from '@/settings/settings';

import type { ProblemFacts } from './note-entries';

async function cachedFacts(): Promise<ProblemFacts> {
  const handle = currentHandle();
  const [problems, contests, summary] = await Promise.all([
    peekProblemset(),
    peekContestInfo(),
    handle ? peekUserSummary(handle) : null,
  ]);
  return {
    problems: problems?.value ?? null,
    contests: contests?.value ?? null,
    progress: summary?.value.problems ?? null,
  };
}

function loadMissingFacts(facts: ProblemFacts): Promise<ProblemFacts> | null {
  const handle = currentHandle();
  if (facts.problems && facts.contests && (facts.progress || !handle)) return null;
  const load = async (): Promise<ProblemFacts> => {
    const [problems, contests, progress] = await Promise.all([
      facts.problems ??
        getProblemset().then(
          ({ value }) => value,
          () => null,
        ),
      facts.contests ??
        getContestInfo().then(
          ({ value }) => value,
          () => null,
        ),
      facts.progress ??
        (handle
          ? getUserSummary(handle).then(
              ({ value }) => value.problems,
              () => null,
            )
          : null),
    ]);
    return { problems, contests, progress };
  };
  return load();
}

async function openNotes(request: OpenNotesRequest | null): Promise<void> {
  if (document.querySelector('.oc-notes-panel[open]')) return;
  try {
    if (!window.ocOpenNotesView) await loadTabScript('notes-view');
    if (!window.ocOpenNotesView) throw new Error('The notes view script did not load');
    await window.ocOpenNotesView({
      request,
      settings: await getSettings(),
      openSideSheet(options) {
        const unmark = markViewOpen('notes');
        return openSideSheet({
          ...options,
          onClose() {
            unmark();
            options.onClose?.();
          },
        });
      },
      loadNoteEditor,
      playSound,
      showToast,
      cachedFacts,
      loadMissingFacts,
    });
  } catch (error) {
    console.error('[Overclock] notes did not open', error);
    playSound('action-failed');
    showMessageToast(
      isExtensionGone() ? 'Overclock was updated. Reload the page to open Notes.' : 'Notes did not open. Try again.',
    );
  }
}

/**
 * Notes: a side sheet with every saved note and a Revise mode, opened from the account menu, the palette or a note.
 * Its code is `src/entrypoints/notes-view.ts`, which a tab loads the first time it opens the sheet.
 */
export const notesView: ContentFeature = {
  name: 'notes-view',
  topFrameOnly: true,
  matches: () => true,
  start() {
    let opening: Promise<void> | null = null;
    onPageEvent('oc-open-notes', (request) => {
      opening ??= openNotes(request).finally(() => {
        opening = null;
      });
    });
  },
};
