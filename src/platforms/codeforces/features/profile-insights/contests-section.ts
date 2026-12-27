import { type Children, el } from '@/core/dom/create-element';
import { formatDate } from '@/core/format/time';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import { type SolveState, solveState, solveWords } from '@/platforms/codeforces/solve-status';
import { ratingDisplayOf, ratingLevelName } from '@/platforms/codeforces/ui/rating-level';
import { newRating, ratingChange } from '@/platforms/codeforces/ui/rating-result';
import type { RatingDisplay } from '@/settings/settings';

import { chevronIcon } from './icons';
import { findProgress, type ProfilePanel } from './panel-state';
import { emptyState, loadError, skeletonRows } from './panel-widgets';

/** How many of the newest rated contests show, before and after "Show more". */
export const CONTESTS_SHOWN = { few: 5, all: 15 } as const;

const noContests = (viewingSelf: boolean): (Element | null)[] => [
  emptyState('No rated contests yet.', viewingSelf ? { href: '/contests', label: 'Upcoming contests' } : null),
];

/** The rating in a cell's name, as the user chose to see ratings. */
function ratingNote(rating: number, display: RatingDisplay): string {
  if (!rating || display === 'hidden') return '';
  return `, ${display === 'color' ? ratingLevelName(rating) : rating}`;
}

const CELL_CLASS: Readonly<Record<SolveState, string>> = {
  contest: 'oc-cell--ok',
  later: 'oc-cell--later',
  tried: 'oc-cell--tried',
  none: 'oc-cell--none',
};

/** The tracker's note before its data is in: whose contests these are. */
export function contestsNote({ viewingSelf, handle }: ProfilePanel): Children {
  return ['last rated contests', viewingSelf ? null : el('span', { class: 'oc-pi-whose' }, ` of ${handle}`)];
}

/** Subtitle of the contest tracker. */
export function contestSubtitle(panel: ProfilePanel): Children {
  const history = panel.data.hist;
  if (!history) return 'loading contests';
  if (!history.length) return 'no rated contests';
  return contestsNote(panel);
}

/** Stands after the problems of a contest that can have more of them. */
const unknownRest = (): HTMLElement =>
  el(
    'span',
    {
      class: 'oc-cells__rest',
      role: 'img',
      'aria-label': 'There can be more problems',
      title: 'There can be more problems',
    },
    '…',
  );

interface ContestList {
  readonly problems: readonly Pick<ProblemsetProblem, 'key' | 'contestId' | 'index' | 'name' | 'rating'>[];
  /** No problem can be missing. */
  readonly isWhole: boolean;
}

/**
 * The problems of these contests from everything that is known without a request: the problemset, the submissions and
 * the lists that contest pages left. The problemset lists a problem that two rounds share under one of them only, so
 * a round with a twin is whole only by its own page (D269).
 */
function contestLists(
  { data }: ProfilePanel,
  contests: readonly { readonly contestId: number }[],
): ReadonlyMap<number, ContestList> {
  const wanted = new Set(contests.map(({ contestId }) => contestId));
  const listedOf = Map.groupBy(
    (data.ps ?? []).filter((problem) => wanted.has(problem.contestId)),
    (problem) => problem.contestId,
  );
  const triedOf = Map.groupBy(data.sum?.problems ?? [], (problem) => problem.contestId ?? 0);
  const known = data.contests ?? data.stored?.contests ?? {};
  const roundsAt = new Map<number, number>();
  for (const [, start] of Object.values(known)) roundsAt.set(start, (roundsAt.get(start) ?? 0) + 1);
  return new Map(
    [...wanted].map((contestId) => {
      const page = data.stored?.problems.get(contestId);
      const listed = listedOf.get(contestId) ?? [];
      const byIndex = new Map<string, ContestList['problems'][number]>();
      // The first source wins: a page can be older than the ratings, and its names can be in Russian.
      for (const { index, name, rating } of [...listed, ...(triedOf.get(contestId) ?? []), ...(page?.problems ?? [])]) {
        const first = byIndex.get(index);
        if (!first) byIndex.set(index, { key: `${contestId}${index}`, contestId, index, name, rating });
        else if (!first.rating && rating) byIndex.set(index, { ...first, rating });
      }
      const start = known[contestId]?.[1] ?? 0;
      const isAlone = start > 0 && roundsAt.get(start) === 1;
      return [
        contestId,
        {
          problems: [...byIndex.values()].toSorted((a, b) =>
            a.index.localeCompare(b.index, undefined, { numeric: true }),
          ),
          isWhole: page?.isWhole === true || (isAlone && listed.length > 0 && byIndex.size === listed.length),
        },
      ];
    }),
  );
}

/** "Contest upsolve tracker": the last rated contests with every problem marked solved, upsolved, tried or open. */
export function contestsSection(panel: ProfilePanel): (Element | null)[] {
  const { data, ui } = panel;
  // A link that opens a hover card has no tooltip: the two would say the same and cover the page together.
  const hasHoverCard = panel.settings.hoverCards;
  const history = data.hist;
  const summary = data.sum;
  if (!history || !summary) return [skeletonRows(3)];
  if (!history.length) return noContests(panel.viewingSelf);
  const findMine = findProgress(panel, panel.viewingSelf ? summary : data.me);
  const findTheirs = findProgress(panel, summary);
  const contests = history.slice(ui.expanded.contests ? -CONTESTS_SHOWN.all : -CONTESTS_SHOWN.few).reverse();
  const lists = contestLists(panel, contests);
  const rows = contests.map((contest) => {
    const { problems, isWhole } = lists.get(contest.contestId) ?? { problems: [], isWhole: false };
    const cells = problems.map((problem) => {
      const progress = findTheirs(problem);
      const rating = ratingNote(problem.rating, ratingDisplayOf(panel.settings, !!findMine(problem)?.solvedAt));
      const status = solveWords(progress, panel.viewingSelf ? 'you' : panel.handle);
      const name = `${problem.index}. ${problem.name}${rating}: ${status}`;
      return el(
        'a',
        {
          class: `oc-cell ${CELL_CLASS[solveState(progress)]}`,
          href: problemUrl({ contestId: contest.contestId, index: problem.index }),
          target: '_blank',
          'aria-label': name,
          title: hasHoverCard ? null : name,
        },
        problem.index,
      );
    });
    return el('tr', {}, [
      el(
        'td',
        { class: 'oc-table__name' },
        el(
          'a',
          {
            class: 'oc-table__link',
            href: `/contest/${contest.contestId}`,
            target: '_blank',
            title: hasHoverCard ? null : contest.contestName,
          },
          contest.contestName,
        ),
      ),
      el('td', { class: 'oc-table__fit oc-table__meta' }, formatDate(contest.ratingUpdateTimeSeconds)),
      el(
        'td',
        { class: 'oc-table__fit oc-table__num oc-table__meta' },
        el(
          'a',
          {
            class: 'oc-table__link',
            href: `/contest/${contest.contestId}/standings`,
            target: '_blank',
            title: 'Standings',
          },
          contest.rank,
        ),
      ),
      el('td', { class: 'oc-table__fit' }, el('div', { class: 'oc-cells' }, [cells, isWhole ? null : unknownRest()])),
      el('td', { class: 'oc-table__fit oc-table__num' }, ratingChange(contest.newRating - contest.oldRating)),
      el('td', { class: 'oc-table__fit oc-table__num' }, newRating(contest.newRating)),
    ]);
  });
  return [
    data.errors.ps
      ? loadError('The problem list did not load, so only tried problems show', data.errors.ps, {
          focusKey: 'retry-problems',
          isLine: true,
          retry: () => {
            panel.loadAgain(['ps']);
          },
        })
      : null,
    el(
      'div',
      { class: 'oc-panel' },
      el('table', { class: 'oc-table oc-upsolve' }, [
        el(
          'thead',
          {},
          el('tr', {}, [
            el('th', {}, 'Contest'),
            el('th', { class: 'oc-table__fit' }, 'Date'),
            el('th', { class: 'oc-table__fit oc-table__num' }, 'Rank'),
            el('th', { class: 'oc-table__fit' }, 'Problems'),
            el('th', { class: 'oc-table__fit oc-table__num' }, 'Change'),
            el('th', { class: 'oc-table__fit oc-table__num' }, 'Rating'),
          ]),
        ),
        el('tbody', {}, rows),
      ]),
    ),
    history.length > CONTESTS_SHOWN.few
      ? el(
          'button',
          {
            type: 'button',
            class: 'oc-button oc-button--ghost oc-button--xs oc-more',
            'data-focus-key': 'more-contests',
            'aria-expanded': ui.expanded.contests ? 'true' : 'false',
            'data-oc-works-alone': 'more-contests',
            onclick: () => {
              ui.expanded.contests = !ui.expanded.contests;
              panel.render();
            },
          },
          [
            ui.expanded.contests
              ? 'Show less'
              : `Show ${Math.min(CONTESTS_SHOWN.all, history.length) - CONTESTS_SHOWN.few} more`,
            chevronIcon(!!ui.expanded.contests),
          ],
        )
      : null,
  ];
}

/** The cell states of the upsolve tracker, for its title row. */
export function contestLegend(): HTMLElement {
  return el('div', { class: 'oc-legend' }, [
    el('span', {}, [el('i', { class: 'oc-cell oc-cell--key oc-cell--ok' }), 'In contest']),
    el('span', {}, [el('i', { class: 'oc-cell oc-cell--key oc-cell--later' }), 'Upsolved']),
    el('span', {}, [el('i', { class: 'oc-cell oc-cell--key oc-cell--tried' }), 'Tried']),
    el('span', {}, [el('i', { class: 'oc-cell oc-cell--key' }), 'Not tried']),
  ]);
}
