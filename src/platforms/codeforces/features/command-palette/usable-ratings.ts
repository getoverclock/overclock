import { ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import type { RatingDisplay } from '@/settings/settings';

import type { ProblemFilter } from './palette-query';

/**
 * The ratings a list, a search or a random pick may ask for, so that its answer tells no more than the page shows: as
 * asked while numbers show, whole levels while colours show, and null, no rating at all, while ratings are hidden.
 */
export function usableRatings(
  display: RatingDisplay,
  low: number,
  high: number,
): readonly [low: number, high: number] | null {
  return display === 'hidden' ? null : ratingRangeFor({ ratingDisplay: display }, low, high);
}

/** A typed filter with the ratings it may use, and the line that says why they differ from the typed ones. */
export function usableFilter(
  filter: ProblemFilter,
  display: RatingDisplay,
): { readonly filter: ProblemFilter; readonly note: string } {
  if (!filter.lo) return { filter, note: '' };
  const range = usableRatings(display, filter.lo, filter.hi);
  if (!range) {
    const typed = filter.lo === filter.hi ? String(filter.lo) : `${String(filter.lo)} to ${String(filter.hi)}`;
    return {
      filter: { ...filter, lo: 0, hi: 0, any: filter.tags.length > 0 || filter.solved !== null },
      note: `Ratings are hidden, so the rating ${typed} is not searched.`,
    };
  }
  const [lo, hi] = range;
  const isWider = lo !== filter.lo || hi !== filter.hi;
  return {
    filter: { ...filter, lo, hi },
    note: isWider ? 'Ratings show as colours, so a number finds its whole level.' : '',
  };
}
