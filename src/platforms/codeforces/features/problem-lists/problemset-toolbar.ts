import { el } from '@/core/dom/create-element';
import { onUserToggle } from '@/core/dom/user-gesture';
import { playSound } from '@/core/sound/sound-player';
import {
  getProblemset,
  getUserSummary,
  peekContestInfo,
  peekRatingHistory,
  peekUserInfo,
} from '@/platforms/codeforces/api/queries';
import { PRACTICE_BAND_NAME, practiceBand } from '@/platforms/codeforces/practice-band';
import { currentHandle } from '@/platforms/codeforces/session';
import { progressFinder } from '@/platforms/codeforces/twin-problems';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import { addSkipLink } from '@/platforms/codeforces/ui/skip-link';
import { saveSettings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import type { ProblemListsContext } from './context';
import { parseProblemsetFilter, problemsetFilterHref, type RatingRange, ratingRanges } from './problemset-filters';

const SHUFFLE_ICON = [
  'M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22',
  'm18 2 4 4-4 4',
  'M2 6h1.9c1.5 0 2.9.9 3.6 2.2',
  'M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8',
  'm18 14 4 4-4 4',
];

/** The toolbar above the problemset: rating ranges, a random unsolved problem, and "Hide solved". */
export async function startProblemsetToolbar(context: ProblemListsContext): Promise<void> {
  const table = document.querySelector('table.problems');
  const host = table?.closest('.datatable') ?? table;
  if (!host) return;
  const handle = currentHandle();
  const { ratingTag, low, high, otherTags } = parseProblemsetFilter(new URLSearchParams(location.search).get('tags'));
  let myRating = 0;
  if (handle) {
    try {
      const history = (await peekRatingHistory(handle))?.value;
      myRating = history?.at(-1)?.newRating ?? (await peekUserInfo(handle))?.value?.rating ?? 0;
    } catch {
      // No rating history yet.
    }
  }
  const randomLabel = el('span', { class: 'oc-psbar-label' }, 'Random unsolved');
  const randomButton = el(
    'button',
    {
      class: 'oc-button',
      'data-oc-works-alone': 'false',
      title: 'Open a random problem you have not solved, with the current filters',
      onclick: () => {
        void openRandomUnsolved();
      },
    },
    [lineIcon(SHUFFLE_ICON, 16), randomLabel],
  );
  async function openRandomUnsolved(): Promise<void> {
    randomButton.disabled = true;
    try {
      const problems = (await getProblemset()).value;
      const summary = handle ? (await getUserSummary(handle)).value : null;
      const contests = (await peekContestInfo().catch(() => null))?.value ?? null;
      const find = progressFinder(summary?.problems ?? [], problems, contests);
      const [bandLow, bandHigh] = ratingRangeFor(context.settings, ...practiceBand(myRating));
      const [from, to] = ratingTag
        ? [low || 800, high || Infinity]
        : [myRating ? bandLow : 800, myRating ? bandHigh : 3500];
      const pool = problems.filter(
        (p) =>
          p.rating >= from &&
          p.rating <= to &&
          !find(p)?.solvedAt &&
          otherTags.every((tag) => p.tags.includes(tag)) &&
          !p.tags.includes('*special'),
      );
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!pick) {
        randomLabel.textContent = 'Nothing left here';
        randomButton.title = randomLabel.textContent;
        return;
      }
      location.href = `/problemset/problem/${pick.contestId}/${pick.index}`;
    } catch {
      // Without the submissions a solved problem could be picked, so none is.
      randomLabel.textContent = 'Did not load, try again';
      randomButton.title = randomLabel.textContent;
    } finally {
      randomButton.disabled = false;
    }
  }

  const hideSolvedBox = el('input', {
    type: 'checkbox',
    role: 'switch',
    'data-oc-refresh': '',
    'data-oc-works-alone': 'false',
  });
  const followHideSolved = (): void => {
    hideSolvedBox.checked = context.settings.psHideSolved;
    document.documentElement.classList.toggle('oc-ps-hide-solved', hideSolvedBox.checked);
  };
  followHideSolved();
  hideSolvedBox.addEventListener('oc-refresh', followHideSolved);
  onUserToggle(hideSolvedBox, (checked) => {
    playSound(checked ? 'toggle-on' : 'toggle-off');
    if (checked) count('list.hide_solved');
    document.documentElement.classList.toggle('oc-ps-hide-solved', checked);
    void saveSettings({ psHideSolved: checked });
  });
  const ratingOption = (pressed: boolean, href: string, content: (Node | string)[], title?: string): HTMLElement =>
    el(
      'button',
      {
        type: 'button',
        'aria-pressed': String(pressed),
        title: title ?? null,
        'data-oc-works-alone': 'rating-range',
        onclick: () => {
          playSound('filter-changed');
          count('list.filter');
          location.assign(href);
        },
      },
      content,
    );
  const menuId = 'oc-psbar-rating-menu';
  const drawSegments = (): HTMLElement[] => {
    const ranges = ratingRanges(myRating, context.settings);
    const [practiceRange, ...presetRanges] = ranges;
    const activePreset = presetRanges.find(([, from, to]) => low === from && high === to);
    const ratingMenu = el(
      'div',
      { class: 'oc-menu oc-psbar-menu', id: menuId, popover: 'auto', role: 'menu', 'aria-label': 'Rating' },
      presetRanges.map(([label, from, to]) =>
        el(
          'a',
          {
            class: 'oc-menu__item',
            role: 'menuitem',
            href: problemsetFilterHref(location.search, otherTags, from, to),
            onclick: () => {
              count('list.filter');
            },
            'aria-current': low === from && high === to ? 'page' : null,
          },
          [rankDot(rankNameFor(from)), el('span', { class: 'oc-psbar-range' }, label)],
        ),
      ),
    );
    const ratingMenuButton = el(
      'button',
      {
        type: 'button',
        class: 'oc-psbar-menu-button',
        popovertarget: menuId,
        'data-oc-works-alone': 'rating-menu',
        'aria-haspopup': 'menu',
        'aria-pressed': String(activePreset !== undefined),
      },
      [
        ...(activePreset
          ? [rankDot(rankNameFor(activePreset[1])), el('span', { class: 'oc-psbar-range' }, activePreset[0])]
          : ['Rating']),
        lineIcon(['m6 9 6 6 6-6'], 14),
      ],
    );
    return [
      ratingOption(
        !ratingTag,
        problemsetFilterHref(location.search, otherTags, 0, 0),
        ['All'],
        ratingTag ? 'Clear the rating filter' : undefined,
      ),
      ...(practiceRange ? [practiceOption(practiceRange)] : []),
      ...presetRanges.map(([label, from, to]) => {
        const option = ratingOption(
          low === from && high === to,
          problemsetFilterHref(location.search, otherTags, from, to),
          [rankDot(rankNameFor(from)), el('span', { class: 'oc-psbar-range' }, label)],
        );
        option.setAttribute('data-oc-rating-preset', '');
        return option;
      }),
      ratingMenuButton,
      ratingMenu,
    ];
  };
  const ratingChips = el(
    'div',
    { class: 'oc-segmented', role: 'group', 'aria-label': 'Rating', 'data-oc-refresh': '' },
    drawSegments(),
  );
  // A range chip of the old mode would pin a number beside the colors of the new one.
  ratingChips.addEventListener('oc-refresh', () => {
    ratingChips.replaceChildren(...drawSegments());
  });
  function practiceOption([label, from, to]: RatingRange): HTMLElement {
    const option = ratingOption(
      low === from && high === to,
      problemsetFilterHref(location.search, otherTags, from, to),
      [
        rankDot(rankNameFor(myRating || from)),
        PRACTICE_BAND_NAME,
        el('span', { class: 'oc-psbar-range' }, label.slice(PRACTICE_BAND_NAME.length + 1)),
      ],
      label,
    );
    option.setAttribute('data-oc-rating-practice', '');
    return option;
  }
  const bar = el('div', { class: 'oc oc-psbar' }, [
    ratingChips,
    randomButton,
    el('label', { class: 'oc-switch' }, [hideSolvedBox, 'Hide solved']),
  ]);
  host.before(bar);
  // The rating chips, not the toolbar row: in palette looks the chips move into the filter bar.
  addSkipLink('Skip to problem list', ratingChips);
  document
    .querySelector('#change-hide-solved-status')
    ?.parentElement?.setAttribute('data-oc-duplicate-of', 'hide-solved');
}

const RANK_BANDS: readonly (readonly [name: string, low: number, high: number])[] = [
  ['gray', 0, 1199],
  ['green', 1200, 1399],
  ['cyan', 1400, 1599],
  ['blue', 1600, 1899],
  ['violet', 1900, 2099],
  ['orange', 2100, 2399],
  ['red', 2400, Infinity],
];

/** The rank whose rating range holds `rating`, as named by the `--rank-*` color tokens. */
export function rankNameFor(rating: number): string {
  return RANK_BANDS.find(([, from, to]) => rating >= from && rating <= to)?.[0] ?? 'gray';
}

/** One dot in a rank color, at the full strength of its `--rank-*` token. */
function rankDot(name: string): HTMLElement {
  return el('span', { class: 'oc-psbar-dot', 'aria-hidden': 'true', style: { '--rank': `var(--rank-${name})` } });
}
