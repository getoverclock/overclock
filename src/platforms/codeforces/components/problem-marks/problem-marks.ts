/** The problems of one contest as a row of letters, for My practice and for the Contests page. */
import { el } from '@/core/dom/create-element';
import { type MarkFacts, markLabel } from '@/platforms/codeforces/practice/mark-words';
import { problemMark } from '@/platforms/codeforces/ui/problem-mark';
import { ratingDisplayOf, ratingLevelName } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';

type RatingSettings = Pick<Settings, 'ratingDisplay' | 'revealAfterSolve'>;

function ratingWords({ rating, state }: MarkFacts, settings: RatingSettings): string {
  const display = rating ? ratingDisplayOf(settings, state === 'in' || state === 'later') : 'hidden';
  if (display === 'hidden') return '';
  return display === 'color' ? ratingLevelName(rating) : `rating ${rating.toString()}`;
}

export interface ProblemMarksOptions {
  readonly className: string;
  readonly settings: RatingSettings;
  /** The local day as `YYYY-MM-DD`. */
  readonly today: string;
  readonly hrefOf: (mark: MarkFacts) => string;
}

/** The letters, of which only one takes the Tab key; the arrow keys reach the others. */
export function problemMarks(
  marks: readonly MarkFacts[],
  { className, settings, today, hrefOf }: ProblemMarksOptions,
): HTMLElement {
  return el(
    'div',
    { class: className, role: 'group', 'aria-label': 'Problems' },
    marks.map((mark, i) => {
      const node = problemMark({
        index: mark.index,
        state: mark.state,
        href: hrefOf(mark),
        label: markLabel(mark, ratingWords(mark, settings), today),
      });
      node.tabIndex = i === 0 ? 0 : -1;
      return node;
    }),
  );
}

/** Keeps the Tab key on the letter that had the focus last. */
export function keepTabStop({ target }: FocusEvent): void {
  if (!(target instanceof HTMLElement) || !target.matches('.oc-mark')) return;
  for (const other of target.parentElement?.querySelectorAll<HTMLElement>('.oc-mark') ?? [])
    other.tabIndex = other === target ? 0 : -1;
}
