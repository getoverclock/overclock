import { type CacheResult, peekCache, storedValueIn } from '@/core/storage/cache';

import type { RatingChange, User } from './types';

export const userInfoCacheKey = (handle: string): string => `info:${handle.toLowerCase()}`;
export const ratingHistoryCacheKey = (handle: string): string => `rating:${handle.toLowerCase()}`;

const lastRatingIn = (history: readonly RatingChange[]): number => history.at(-1)?.newRating ?? 0;

/**
 * The rating of `handle` in the newer of two answers: this account answer, which is served for hours, and the stored
 * rating history, which a contest or a profile page loads more often.
 */
export async function newerRating(handle: string, { value: user, at }: CacheResult<User>): Promise<number> {
  const history = await peekCache<readonly RatingChange[]>(ratingHistoryCacheKey(handle));
  return history && history.at > at ? lastRatingIn(history.value) : (user.rating ?? 0);
}

/** What a change of the extension's storage, from this tab or another one, says about a person. */
export interface NewPersonData {
  readonly rating: number;
  readonly avatar?: string;
}

/** The newer data of `handle` that a change of the extension's storage brings; null when it brings none. */
export function newPersonDataIn(
  changes: Parameters<typeof storedValueIn>[0],
  area: string,
  handle: string,
): NewPersonData | null {
  if (area !== 'local') return null;
  const user = storedValueIn(changes, userInfoCacheKey(handle)) as User | null | undefined;
  if (user) return { rating: user.rating ?? 0, avatar: user.avatar };
  const history = storedValueIn(changes, ratingHistoryCacheKey(handle)) as readonly RatingChange[] | undefined;
  return history ? { rating: lastRatingIn(history) } : null;
}
