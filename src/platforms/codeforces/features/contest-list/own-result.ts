/** What stands in the "You" cell of a past contest: the letters of its problems over the rating result. */
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { dayKey } from '@/core/format/time';
import type { RatingChange } from '@/platforms/codeforces/api/types';
import { type GridCell, stateOfMore } from '@/platforms/codeforces/components/contest-grid/model';
import { keepTabStop, problemMarks } from '@/platforms/codeforces/components/problem-marks/problem-marks';
import type { MarkFacts } from '@/platforms/codeforces/practice/mark-words';
import { MARK_WORDS, problemMark } from '@/platforms/codeforces/ui/problem-mark';
import { newRating, ratingChange } from '@/platforms/codeforces/ui/rating-result';
import type { Settings } from '@/settings/settings';

import type { OwnProblems } from './own-problems';

/** Tiles in one line; the last one says how many more there are. contest-card.css says which room a cell has. */
const TILES = { wide: 8, narrow: 7 } as const;
type Room = keyof typeof TILES;

export type ResultSettings = Pick<Settings, 'ratingDisplay' | 'revealAfterSolve' | 'hoverCards'>;

const lettersBeforeMore = (problems: number, room: Room): number =>
  problems <= TILES[room] ? problems : TILES[room] - 1;

const markOf = ({ key, problem, state, did }: GridCell): MarkFacts => ({
  key,
  index: problem.index,
  name: problem.name,
  rating: problem.rating,
  state: state ?? 'untried',
  solvedBeforeRun: false,
  tries: did?.wrongTries ?? 0,
  solvedAt: did?.solvedAt ?? 0,
  hasNote: false,
});

function moreLink(contestId: number, more: readonly GridCell[], room: Room): HTMLElement {
  const words = more.map(({ problem, state }) => `${problem.index} ${MARK_WORDS[state ?? 'untried'].toLowerCase()}`);
  const link = problemMark({
    index: `+${String(more.length)}`,
    state: stateOfMore(more) ?? 'untried',
    href: `/contest/${String(contestId)}`,
    label: `${String(more.length)} more: ${words.join(', ')}`,
  });
  link.dataset.room = room;
  link.tabIndex = -1;
  return link;
}

/** The letters of a contest and, where the line has room for it, how many of them are solved. */
export function ownLetters(
  contestId: number,
  { cells, solved, isWhole }: OwnProblems,
  settings: ResultSettings,
): HTMLElement {
  const wide = lettersBeforeMore(cells.length, 'wide');
  const narrow = lettersBeforeMore(cells.length, 'narrow');
  const letters = problemMarks(cells.slice(0, wide).map(markOf), {
    className: 'oc-contest-letters',
    settings,
    today: dayKey(Date.now() / 1000),
    hrefOf: ({ index }) => `/contest/${String(contestId)}/problem/${index}`,
  });
  for (const [i, letter] of [...letters.querySelectorAll<HTMLElement>('.oc-mark')].entries()) {
    // The hover card says the same and more, and both together cover the row.
    if (settings.hoverCards) delete letter.dataset.tip;
    if (i >= narrow) letter.dataset.room = 'wide';
  }
  if (cells.length > wide) letters.append(moreLink(contestId, cells.slice(wide), 'wide'));
  if (cells.length > narrow) letters.append(moreLink(contestId, cells.slice(narrow), 'narrow'));
  if (isWhole) {
    const words = `Solved ${String(solved)} of ${String(cells.length)}`;
    letters.append(
      el(
        'span',
        { class: 'oc-contest-letters__count', role: 'img', 'aria-label': words },
        `${String(solved)}/${String(cells.length)}`,
      ),
    );
  }
  return letters;
}

/** The parts of the result line, each a link to the user's submissions but the rank beside a rating. */
export function outcome(
  contestId: number,
  change: RatingChange | undefined,
  isVirtual: boolean,
  hidesRating: boolean,
): HTMLElement[] {
  // The skin colours every link of the page without a class.
  const link = { class: 'oc-contest-change', href: `/contest/${String(contestId)}/my` };
  if (!change)
    return isVirtual ? [el('a', { ...link, title: 'Your virtual run. Opens your submissions.' }, 'Virtual')] : [];
  const rank = `Rank ${change.rank.toLocaleString('en-US')}`;
  if (hidesRating) return [el('a', { ...link, title: 'Your submissions in this contest' }, rank)];
  const delta = change.newRating - change.oldRating;
  return [
    el(
      'a',
      {
        ...link,
        'data-change': delta < 0 ? 'down' : 'up',
        title: `Rating ${change.oldRating} to ${change.newRating}. Opens your submissions.`,
      },
      [ratingChange(delta), newRating(change.newRating)],
    ),
    el('span', { class: 'oc-contest-quiet' }, rank),
  ];
}

/** Lets the arrow keys go from letter to letter, because only one of them takes the Tab key. */
export function followLetterKeys(list: HTMLElement): void {
  list.addEventListener('focusin', keepTabStop);
  list.addEventListener(
    'keydown',
    byUser((event: KeyboardEvent) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step || event.metaKey || event.ctrlKey || event.altKey || !(event.target instanceof HTMLElement)) return;
      const letters = event.target.closest('.oc-contest-letters')?.querySelectorAll<HTMLElement>('.oc-mark') ?? [];
      const shown = [...letters].filter((letter) => letter.checkVisibility());
      const next = shown[shown.indexOf(event.target) + step];
      if (!next) return;
      event.preventDefault();
      next.focus();
    }),
  );
}
