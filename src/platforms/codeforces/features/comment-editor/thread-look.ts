import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import { isSentSource } from '@/platforms/codeforces/sent-print';
import { currentHandle } from '@/platforms/codeforces/session';

import { authorOf, NEW_COMMENT } from './native-form';
import { commentSource } from './quote';

const idOf = (table: Element): string => table.getAttribute('commentId') ?? '';
const editedIdOf = (place: string): string | undefined => /^edit-(\d+)$/.exec(place)?.[1];

/** Which version of its comment an edit shows. Codeforces writes no number on a comment that was never changed. */
const revisionOf = (page: ParentNode, id: string): string =>
  page.querySelector(`[commentId="${id}"][revisionCount]`)?.getAttribute('revisionCount') ?? '1';

/** The numbers of the comments that `handle` has at `place`; for an edit, the version of the comment. */
export function ownAt(page: ParentNode, handle: string, place: string): string[] {
  const edited = editedIdOf(place);
  if (edited) return [revisionOf(page, edited)];
  return [...page.querySelectorAll<HTMLElement>('.comment-table[commentId]')]
    .filter((table) => {
      if (!idOf(table) || authorOf(table)?.handle.toLowerCase() !== handle.toLowerCase()) return false;
      const box = table.closest('.comment')?.closest('ul');
      return place === NEW_COMMENT ? !box?.closest('.comment') : !!box?.classList.contains(place);
    })
    .map(idOf);
}

export interface Arrival {
  /** The element of the comment, `comment-<number>`. */
  readonly id: string;
  /** What {@link ownAt} says about it now, for the next look. */
  readonly mark: string;
  /** The print of the sent text that it shows; null when no text can be recognised, so nobody knows what arrived. */
  readonly print: string | null;
}

/**
 * The comment of `handle` at `place` that `before` a press was not there, or that got a new version since. The page
 * holds HTML and the person wrote a source, so the drawn comment is read back as a source and the words are compared.
 */
export function arrivalAt(
  page: ParentNode,
  handle: string,
  place: string,
  before: readonly string[],
  prints: readonly string[],
): Arrival | null {
  const arrivals = [...new Set(ownAt(page, handle, place))]
    .filter((one) => !before.includes(one))
    .map((mark): Arrival => {
      const number = editedIdOf(place) ?? mark;
      const words = page.querySelector(`.comment-table[commentId="${number}"] .comment-content`);
      const source = words ? commentSource(words) : '';
      return {
        id: `comment-${number}`,
        mark,
        print: prints.find((print) => isSentSource(print, source)) ?? null,
      };
    });
  return arrivals.find(({ print }) => print) ?? arrivals[0] ?? null;
}

/** Loads the present page once, after a press of the user, and looks for the comment. Rejects without an answer. */
export async function lookIntoThread(
  place: string,
  before: readonly string[],
  prints: readonly string[],
): Promise<Arrival | null> {
  const html = await readCodeforcesPage(location.pathname + location.search, 'class="comments"', { askedBy: 'press' });
  return arrivalAt(new DOMParser().parseFromString(html, 'text/html'), currentHandle(), place, before, prints);
}
