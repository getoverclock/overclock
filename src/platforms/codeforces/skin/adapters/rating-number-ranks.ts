import type { SkinAdapter } from './adapter';

const RANK_ATTRIBUTE = 'data-oc-rank';
const PROBLEM_RATING = 'span.ProblemRating';
const RATING_HEADS = new Set(['Rating', '=']);
const RANK_FLOORS: readonly (readonly [floor: number, name: string])[] = [
  [2400, 'red'],
  [2100, 'orange'],
  [1900, 'violet'],
  [1600, 'blue'],
  [1400, 'cyan'],
  [1200, 'green'],
  [0, 'gray'],
];

function ratingCells(element: Element): Element[] {
  if (element.matches(PROBLEM_RATING)) return [element];
  const head = element.querySelector('tr:has(> th)');
  if (!RATING_HEADS.has(head?.lastElementChild?.textContent.trim() ?? '')) return [];
  return [...element.querySelectorAll('tr > td:last-child')];
}

/**
 * Marks each number in a rating column, and each problem rating, with its rank, which the kit draws in that rank's color.
 */
export const ratingNumberRanks: SkinAdapter = {
  name: 'rating-number-ranks',
  selector: `table.rtable, ${PROBLEM_RATING}`,
  reason: 'A stylesheet cannot compare a number, and the rating column shows each rating in the color of its rank.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    for (const cell of ratingCells(element)) {
      const rating = Number(cell.textContent.trim());
      const rank = Number.isInteger(rating) ? RANK_FLOORS.find(([floor]) => rating >= floor)?.[1] : undefined;
      if (rank) cell.setAttribute(RANK_ATTRIBUTE, rank);
    }
  },
  revert(element) {
    element.removeAttribute(RANK_ATTRIBUTE);
    for (const cell of element.querySelectorAll(`[${RANK_ATTRIBUTE}]`)) cell.removeAttribute(RANK_ATTRIBUTE);
  },
};
