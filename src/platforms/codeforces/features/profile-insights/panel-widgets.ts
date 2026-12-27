import { type Children, el } from '@/core/dom/create-element';
import { onUserToggle } from '@/core/dom/user-gesture';
import { HIDDEN_RATING_READ_ONLY_TITLE, hiddenRatingLabel } from '@/platforms/codeforces/ui/hidden-rating';
import { ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import { rankVar } from '@/platforms/codeforces/ui/rating-result';
import type { RatingDisplay } from '@/settings/settings';

import { chevronIcon } from './icons';
import type { LabContext } from './strengths/lab-model';

/** The title row of a panel block: title, a quiet note, then controls at the right end. */
export function titleRow(title: string, note: Children, end: Children = null): HTMLElement {
  return el('div', { class: 'oc-toolbar oc-toolbar--section oc-toolbar--rule' }, [
    el('h2', { class: 'oc-toolbar__title' }, title),
    note ? el('span', { class: 'oc-toolbar__sub' }, note) : null,
    end ? el('div', { class: 'oc-toolbar__end' }, end) : null,
  ]);
}

/** A labelled switch. */
export function toggle(label: string, on: boolean, onChange: (checked: boolean) => void): HTMLLabelElement {
  const input = el('input', { type: 'checkbox', role: 'switch', checked: on ? true : null });
  onUserToggle(input, onChange);
  return el('label', { class: 'oc-switch' }, [input, label]);
}

/** Expands or collapses the list stored under `key` in the view state. */
export function moreButton(
  panel: Pick<LabContext, 'ui' | 'render'>,
  key: string,
  hiddenCount: number,
): HTMLButtonElement {
  const open = panel.ui.expanded[key] ?? false;
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--xs oc-more',
      'data-focus-key': `more-${key}`,
      'aria-expanded': open ? 'true' : 'false',
      'data-oc-works-alone': 'more-of-panel',
      onclick: () => {
        panel.ui.expanded[key] = !open;
        panel.render();
      },
    },
    [open ? 'Show less' : `Show ${hiddenCount} more`, chevronIcon(open)],
  );
}

/** One quiet sentence for a block with no data, and the page where the person can start to fill it. */
export function emptyState(message: Children, start: { href: string; label: string } | null = null): HTMLElement {
  return el('p', { class: 'oc-blocknote' }, [
    message,
    start ? el('a', { class: 'oc-button oc-button--sm', href: start.href }, start.label) : null,
  ]);
}

/** Why something did not load and the way to ask again: in place of a section, or as one line over what did load. */
export function loadError(
  title: string,
  error: string,
  { focusKey, isLine = false, retry }: { focusKey: string; isLine?: boolean; retry: () => void },
): HTMLElement {
  const button = el(
    'button',
    { type: 'button', class: 'oc-button oc-button--sm', 'data-focus-key': focusKey, onclick: retry },
    'Try again',
  );
  if (isLine) return el('p', { class: 'oc-blocknote oc-pi-missing', role: 'alert' }, [`${title}. ${error}`, button]);
  return el('div', { class: 'oc-empty oc-pi-error', role: 'alert' }, [
    el('div', { class: 'oc-empty__title' }, title),
    el('p', { class: 'oc-empty__text' }, error),
    button,
  ]);
}

/** One grey block that fills a loading section, whose height is the one it will have with its data. */
export function sectionSkeleton(): HTMLElement {
  return el('div', { class: 'oc-skeleton oc-pi-skel', 'aria-busy': 'true' });
}

/** `count` grey placeholder rows, drawn as one skeleton element. */
export function skeletonRows(count: number): HTMLElement {
  return el('div', { class: 'oc-skeleton oc-skel-rows', 'aria-busy': 'true', style: { '--rows': String(count) } });
}

const TOPIC_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  math: [
    'math',
    'number theory',
    'combinatorics',
    'probabilities',
    'geometry',
    'fft',
    'matrices',
    'chinese remainder theorem',
    'games',
  ],
  graphs: ['graphs', 'trees', 'dfs and similar', 'dsu', 'shortest paths', 'flows', 'graph matchings', '2-sat'],
  dp: ['dp', 'bitmasks', 'divide and conquer', 'meet-in-the-middle'],
  greedy: ['greedy', 'constructive algorithms', 'brute force', 'implementation', 'interactive'],
  search: ['binary search', 'ternary search', 'two pointers', 'sortings'],
  structures: ['data structures'],
  strings: ['strings', 'string suffix structures', 'hashing', 'expression parsing'],
};

/** The topic color of a Codeforces tag as its theme token. */
export function topicVar(tag: string): string {
  const family = Object.keys(TOPIC_FAMILIES).find((name) => TOPIC_FAMILIES[name]?.includes(tag));
  return `var(--topic-${family ?? 'other'})`;
}

/** A problem rating as the user chose to see it: in its rank color ("N/A" for unrated problems), as a level, or hidden. */
export function ratingBadge(rating: number, display: RatingDisplay): HTMLElement {
  if (display === 'hidden') return hiddenRatingBadge();
  if (display === 'color' && rating) return ratingLevelChip(rating);
  return el('span', { class: 'oc-badge oc-rating-badge', style: { '--rank': rankVar(rating) } }, rating || 'N/A');
}

/** Stands in for a rating while ratings are hidden. */
function hiddenRatingBadge(): HTMLElement {
  return el(
    'span',
    { class: 'oc-badge is-hidden', title: `${HIDDEN_RATING_READ_ONLY_TITLE}. Change it in Overclock settings.` },
    hiddenRatingLabel(),
  );
}

/** Formats a count with a "k" suffix from 1000, for example 950, 1.5k, 23k. */
export function formatCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
}

/** Up to 5 round tick values from the step up to `max`, for count axes. */
export function countTicks(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => max / s <= 5) ?? 1000;
  const out: number[] = [];
  for (let v = step; v <= max; v += step) out.push(v);
  return out;
}

/** The message of a thrown value. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
