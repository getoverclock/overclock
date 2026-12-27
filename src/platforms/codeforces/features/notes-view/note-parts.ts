import { type Children, el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { rankColor } from '@/platforms/codeforces/ranks';
import { hiddenRatingLabel } from '@/platforms/codeforces/ui/hidden-rating';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';

import type { NoteEntry } from './note-entries';

const NEW_TAB_ICON = ['M7 17 17 7', 'M8 7h9v9'];

/** The problem's id and name, linked to its page. In a new tab it shows an arrow, and the sheet stays where it is. */
export function problemLink(entry: NoteEntry, { newTab = false } = {}): HTMLElement {
  return el(
    'a',
    {
      class: 'oc-notes__title',
      href: entry.href,
      ...(newTab ? { target: '_blank', rel: 'noopener', title: 'Read the statement in a new tab' } : {}),
    },
    [
      keepUntranslated(el('span', { class: 'oc-notes__id' }, entry.key)),
      entry.name || 'Open the problem',
      newTab ? lineIcon(NEW_TAB_ICON, 14) : null,
    ],
  );
}

/**
 * The lines under a problem's title: solve state, rating, contest and `more`, then the tags. Without `spoilers` the
 * rating and the tags stay out, whatever the settings show.
 */
export function problemFacts(entry: NoteEntry, more: readonly string[], { spoilers = true } = {}): HTMLElement[] {
  const item = (children: Children): HTMLElement => el('span', { class: 'oc-facts__item' }, children);
  const state =
    entry.state &&
    el(
      'span',
      {
        class: `oc-facts__state${{ solved: ' oc-facts__state--ok', tried: ' oc-facts__state--warn', untried: '' }[entry.state]}`,
      },
      { solved: 'Solved', tried: 'Tried', untried: 'Not tried' }[entry.state],
    );
  const rating = entry.rating
    ? item([
        'Rating',
        entry.ratingDisplay === 'color'
          ? ratingLevelChip(entry.rating)
          : el(
              'span',
              { class: 'oc-facts__rating', style: { '--oc-facts-rank': rankColor(entry.rating) } },
              entry.rating,
            ),
      ])
    : entry.ratingHidden && item(['Rating', hiddenRatingLabel()]);
  return [
    el('div', { class: 'oc-facts' }, [
      state && item(state),
      spoilers && rating,
      ...more.map((text) => item(text)),
      entry.contest && el('span', { class: 'oc-facts__item oc-notes__contest' }, entry.contest),
    ]),
    ...(spoilers && entry.tags.length ? [el('div', { class: 'oc-notes__tags' }, entry.tags.join(', '))] : []),
  ];
}
