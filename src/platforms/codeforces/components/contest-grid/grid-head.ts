import { type Children, el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { timeAgo } from '@/core/format/time';
import type { MarkState } from '@/platforms/codeforces/practice/practice-log';
import { MARK_WORDS } from '@/platforms/codeforces/ui/problem-mark';

import { legendCell, type RatingSettings, ratingWords } from './grid-cells';
import type { GridData } from './grid-data';
import { type GridRow, type PageShare, type Siblings, totalsOf } from './model';
import { activePageFilters, TRIED_ON_ALL_PAGES } from './page-facts';

const count = (value: number): string => value.toLocaleString('en-US');
const contests = (value: number): string => `${count(value)} ${value === 1 ? 'contest' : 'contests'}`;

export interface HeadFacts {
  /** The rows that show, as far as they are drawn. */
  readonly rows: readonly GridRow[];
  readonly shown: number;
  readonly onPage: number;
  readonly isSignedIn: boolean;
  readonly submissions: GridData['submissions'];
  readonly oldSince: GridData['oldSince'];
  readonly problemsFailed: boolean;
  readonly siblings: Siblings;
  /** "Jan to Dec 2026". */
  readonly range: string | null;
  /** About how many past contests all pages hold. */
  readonly onAllPages: number | null;
  /** Set when the page shows all its rows and almost none is the user's. */
  readonly thin: PageShare | null;
}

/** Words a phone has no room for. */
const roomy = (words: string): HTMLElement => el('span', { class: 'oc-contest-grid__roomy' }, words);

/** Shorter words that only a phone shows. */
const brief = (words: string): HTMLElement => el('span', { class: 'oc-contest-grid__brief' }, words);

/**
 * The line of a page with almost nothing of the user on it, in place of the totals: how few contests are here, and one
 * click to all of them. The button alone says how many there are, so the line stays one line at every width with
 * numbers of any size, and the rows do not move when it comes.
 */
function thinPageWords({ here, elsewhere }: PageShare, onPage: number, onTookPart: () => void): Children {
  return [
    el('span', { class: 'oc-contest-grid__hint' }, [
      roomy('You '),
      'took part in ',
      here ? el('b', null, count(here)) : 'none',
      ' of ',
      roomy('these '),
      count(onPage),
      roomy(' contests'),
    ]),
    elsewhere > 0 &&
      el(
        'a',
        { class: 'oc-button oc-button--sm oc-contest-grid__show-all', href: TRIED_ON_ALL_PAGES },
        `Show all ${count(here + elsewhere)}`,
      ),
    here > 0 &&
      el(
        'button',
        {
          type: 'button',
          class: 'oc-contest-grid__hint-act',
          'data-oc-works-alone': 'grid-took-part',
          onclick: byUser(onTookPart),
        },
        here === 1 ? 'Show it' : ['Show ', roomy('them'), brief(count(here))],
      ),
  ];
}

function leadWords({ rows, shown, isSignedIn, submissions, siblings }: HeadFacts): Children {
  if (submissions === 'loading') return 'Reading your submissions';
  if (submissions === 'failed') return 'Your submissions did not load';
  const own = rows.filter(({ tookPart }) => tookPart);
  if (own.length) {
    const { solved, problems, complete } = totalsOf(own, siblings);
    return [
      el('b', null, count(solved)),
      ' solved, ',
      el('b', null, count(problems - solved)),
      ' left in ',
      roomy(`${contests(own.length)} you took part in`),
      brief(`your ${contests(own.length)}`),
      complete > 0 && el('span', { class: 'oc-contest-grid__complete' }, ` · ${count(complete)} complete`),
    ];
  }
  const { solved, problems } = totalsOf(rows, siblings);
  if (!problems) return contests(shown);
  return [
    el('b', null, count(problems)),
    ` problems in ${contests(shown)}`,
    isSignedIn && solved > 0 && `, ${count(solved)} solved`,
  ];
}

/** What the page holds: a grid of 100 rows must not read as everything the user ever did. */
function rangeWords({ shown, onPage, range, onAllPages, problemsFailed }: HeadFacts): Children {
  const isPart = onAllPages !== null && onAllPages > onPage;
  const size = isPart ? `${count(onPage)} of about ${count(onAllPages)}` : contests(onPage);
  // The line of a phone reads "Jan to Dec 2026, 100 of about 2,200", or "Jan to Dec 2026, 59 shown".
  return [
    roomy('This page: '),
    range && `${range}, `,
    // Beside the count of what is shown, the count of the page does not fit on one line of a phone.
    shown < onPage ? roomy(`${size}${isPart ? ' contests' : ''}, `) : [size, isPart && roomy(' contests')],
    shown < onPage && `${count(shown)} shown`,
    problemsFailed && ', the problem list did not load',
  ];
}

/**
 * In place of the range while the page shows old submissions, in the words of My practice. A phone reads "Loaded 10 min
 * ago".
 */
const oldWords = (since: number): Children => [
  roomy('Codeforces did not answer. Showing what was '),
  `loaded ${timeAgo(since)}`,
  roomy('.'),
];

/** The two lines over the grid: the user's own contests, then the range of the page. */
export function drawHeadLines(
  totals: HTMLElement,
  facts: HeadFacts,
  {
    onRetry,
    onTookPart,
    key,
  }: { readonly onRetry: () => void; readonly onTookPart: () => void; readonly key: HTMLElement | null },
): void {
  const canRetry = facts.submissions === 'failed' || facts.problemsFailed;
  totals.replaceChildren(
    el('div', { class: 'oc-contest-grid__lead' }, [
      facts.thin ? thinPageWords(facts.thin, facts.onPage, onTookPart) : el('span', null, leadWords(facts)),
      canRetry &&
        el(
          'button',
          { type: 'button', class: 'oc-button oc-button--sm oc-contest-grid__retry', onclick: byUser(onRetry) },
          'Retry',
        ),
    ]),
    el('div', { class: 'oc-contest-grid__quiet oc-contest-grid__range' }, [
      facts.oldSince === null
        ? el('span', null, rangeWords(facts))
        : el('span', { class: 'oc-contest-grid__old' }, oldWords(facts.oldSince)),
      facts.oldSince !== null &&
        !canRetry &&
        el('button', { type: 'button', class: 'oc-contest-grid__hint-act', onclick: byUser(onRetry) }, 'Try again'),
      key,
    ]),
  );
}

const LEGEND_STATES: readonly MarkState[] = ['in', 'later', 'failed', 'untried'];

/** The legend, from the cells of the grid itself. `onClose` puts it behind the Key button. */
export function drawLegend(
  legend: HTMLElement,
  settings: RatingSettings,
  {
    isSignedIn,
    hasUnrated,
    onClose,
  }: {
    readonly isSignedIn: boolean;
    /** A problem of the page has no rating yet, so its cell is blank among the numbers. */
    readonly hasUnrated: boolean;
    readonly onClose: () => void;
  },
): void {
  const states = isSignedIn ? LEGEND_STATES : (['untried'] as const);
  const ratings = states.map((state) =>
    ratingWords({ problem: { index: '', name: '', rating: 1400 }, state }, settings),
  );
  legend.replaceChildren(
    ...(isSignedIn
      ? LEGEND_STATES.map((state) => el('span', null, [legendCell(state, settings), MARK_WORDS[state]]))
      : [
          el('span', null, [
            el('a', { href: `/enter?back=${encodeURIComponent(location.pathname + location.search)}` }, 'Enter'),
            'to see what you solved',
          ]),
        ]),
    ...(ratings.some(({ number }) => number)
      ? [
          el('span', { class: 'oc-contest-grid__numbers' }, [
            '1400 = difficulty',
            hasUnrated && el('span', { class: 'oc-contest-grid__blank' }, ', blank = not rated yet'),
          ]),
        ]
      : []),
    ...(ratings.some(({ level }) => level) ? [el('span', null, 'Bar = difficulty level')] : []),
    ...(isSignedIn
      ? [
          el('button', {
            type: 'button',
            class: 'oc-contest-grid__close',
            'aria-label': 'Close the key',
            title: 'Close the key',
            'data-oc-works-alone': 'grid-close-key',
            onclick: byUser(onClose),
          }),
        ]
      : []),
  );
}

/** Folds Codeforces' own filter bar. A dot and a count say when it leaves contests out of the list. */
export function pageFiltersButton(): HTMLElement {
  const root = document.documentElement;
  const active = activePageFilters();
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm oc-button--ghost oc-contest-grid__filters',
      'aria-expanded': 'false',
      'aria-label': `Filters for all pages${active ? `, ${String(active)} active` : ''}`,
      'data-oc-works-alone': 'grid-page-filters',
      onclick: byUser(() => {
        const isOpen = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(isOpen));
        root.toggleAttribute('data-oc-contest-filters-open', isOpen);
      }),
    },
    ['Filters', active > 0 && el('i', { class: 'oc-contest-grid__active' }, String(active))],
  );
  return button;
}
