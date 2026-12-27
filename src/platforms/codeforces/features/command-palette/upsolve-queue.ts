import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import type { Settings } from '@/settings/settings';

import { usableRatings } from './usable-ratings';

/**
 * The problems of the profile's Upsolve queue: tried, never accepted, inside the rating range the user chose there.
 * Must stay the rule of `isInRatingRange` in the profile, so both places count the same number. While ratings are hidden
 * the range does not count here, because a problem that is in or out would tell its rating.
 */
export function upsolveQueue(
  problems: readonly ProblemProgress[],
  settings: Pick<Settings, 'minRating' | 'maxRating' | 'showUnrated' | 'ratingDisplay'>,
): ProblemProgress[] {
  const range = usableRatings(settings.ratingDisplay, settings.minRating, settings.maxRating);
  return problems.filter(
    (p) => !p.solvedAt && (p.rating ? !range || (p.rating >= range[0] && p.rating <= range[1]) : settings.showUnrated),
  );
}
