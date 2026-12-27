import { el } from '@/core/dom/create-element';

import { lineIcon } from './line-icon';

const EYE_OFF_ICON = [
  'M10.7 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.1',
  'M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6',
  'M9.9 9.9a3 3 0 0 0 4.2 4.2',
  'm2 2 20 20',
];

/** Tooltip of a hidden rating in a row that opens something else on click. */
export const HIDDEN_RATING_READ_ONLY_TITLE = 'Rating hidden';

/** The mark alone, for a table cell under a "Rating" head: a blank cell would read as "not rated". */
export function hiddenRatingMark(): HTMLElement {
  return el(
    'span',
    {
      class: 'oc-rating-hidden',
      role: 'img',
      title: HIDDEN_RATING_READ_ONLY_TITLE,
      'aria-label': HIDDEN_RATING_READ_ONLY_TITLE,
    },
    lineIcon(EYE_OFF_ICON, 14),
  );
}

/** The one mark for a hidden rating everywhere: an eye-off icon and the word "Hidden". */
export function hiddenRatingLabel(): HTMLElement {
  return el('span', { class: 'oc-rating-hidden' }, [lineIcon(EYE_OFF_ICON, 12), el('span', {}, 'Hidden')]);
}
