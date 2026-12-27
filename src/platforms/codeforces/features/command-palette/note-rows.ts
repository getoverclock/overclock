import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { problemUrl } from '@/platforms/codeforces/problem-url';

import type { PaletteData, PaletteNote } from './palette-data';
import type { PaletteItem } from './palette-list';

/** The page of a note's problem: a group problem keeps its own, every other one follows from its key. */
function noteHref({ key, path }: PaletteNote): string | null {
  if (path) return path;
  const [, contestId = '', index = ''] = /^(\d+)([A-Za-z]\w*)$/.exec(key) ?? [];
  return index ? problemUrl({ contestId: Number(contestId), index, problemsetName: undefined }) : null;
}

/** A row for a note, with the words around `at`, where the search found its text. It opens the note's problem. */
export function noteItem({ problems }: PaletteData, note: PaletteNote, at: number): PaletteItem {
  const { key, name, text } = note;
  const href = noteHref(note);
  return {
    kind: 'Note',
    title: problems?.find((problem) => problem.key === key)?.name ?? (name.replace(/^[A-Z]\d*\.\s*/, '') || key),
    sub: `…${text.slice(Math.max(0, at - 20), at + 40).replace(/\s+/g, ' ')}…`,
    ...(href
      ? { href }
      : flagsOnPage().has(featureFlag('notes-view'))
        ? { info: true }
        : {
            run: () => {
              emitPageEvent('oc-open-notes', { key });
            },
          }),
  };
}
