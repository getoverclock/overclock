/** What a rated contest did to a rating, for the profile and for the Contests page. */
import { el } from '@/core/dom/create-element';

const RANK_TOKENS: readonly (readonly [minRating: number, token: string])[] = [
  [3000, 'legendary'],
  [2400, 'red'],
  [2100, 'orange'],
  [1900, 'violet'],
  [1600, 'blue'],
  [1400, 'cyan'],
  [1200, 'green'],
  [0, 'gray'],
];

/** The rank color of a rating as its theme token, or the unrated token for 0. */
export function rankVar(rating: number): string {
  return `var(--oc-rank-${rating ? (RANK_TOKENS.find(([min]) => rating >= min)?.[1] ?? 'gray') : 'unrated'})`;
}

export function ratingChange(delta: number): HTMLElement {
  return el(
    'span',
    { class: delta >= 0 ? 'oc-change oc-change--up' : 'oc-change oc-change--down' },
    `${delta >= 0 ? '+' : ''}${delta}`,
  );
}

export function newRating(rating: number): HTMLElement {
  return el('span', { class: 'oc-rating', style: { '--rank': rankVar(rating) } }, rating);
}
