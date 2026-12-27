import { sleep } from '@/core/async/sleep';
import { getRatingHistory, getUserInfo } from '@/platforms/codeforces/api/queries';
import type { RatingChange, User } from '@/platforms/codeforces/api/types';
import { momentRank } from '@/platforms/codeforces/promotion/moment-ranks';
import { type Promotion, rankFloor } from '@/platforms/codeforces/promotion/rank-record';

import type { CardFacts } from './card-model';

/** Codeforces adds gift points in the first six rated contests, so there the gain says less than the count. */
const GIFTED_CONTESTS = 6;

/** Long enough for an answer from the storage, too short for a person to notice. */
const STORED_ANSWER_MS = 60;

const LONG_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** What a card can say about a promotion. What Codeforces did not answer is null. */
export function cardFacts(
  promotion: Promotion,
  handle: string,
  history: readonly RatingChange[],
  user: User | null,
): CardFacts {
  const at = history.findIndex(
    (change) =>
      change.ratingUpdateTimeSeconds === promotion.contestAt &&
      (!promotion.contest || change.contestName === promotion.contest),
  );
  const way = history.slice(0, at + 1);
  const place = promotion.contest ? (way.at(-1)?.rank ?? 0) : 0;
  const isFirst = promotion.from === null;
  const name = [user?.firstName, user?.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
  return {
    rank: momentRank(promotion.to),
    before: isFirst ? null : momentRank(promotion.from),
    name: name || null,
    handle: user?.handle ?? handle,
    line: isFirst ? 'First rank' : 'New rank',
    ratingBefore: isFirst ? null : promotion.was,
    rating: promotion.now,
    ratingToday: history.at(-1)?.newRating ?? null,
    earlyContests: way.length > 1 && way.length <= GIFTED_CONTESTS ? way.length : null,
    contest: promotion.contest || null,
    date: promotion.contest && promotion.contestAt > 0 ? LONG_DATE.format(promotion.contestAt * 1000) : null,
    place: place > 0 ? place : null,
    fieldSize: null,
    contestsToRank: way.findIndex((change) => rankFloor(change.newRating) >= promotion.to) + 1,
    ratings: way.map(({ newRating }) => newRating),
    hasMark: true,
    crop: { zoom: 1, x: 0, y: 0 },
  };
}

const orNull = <T>(answer: Promise<{ readonly value: T }>): Promise<T | null> =>
  answer.then(
    ({ value }) => value,
    () => null,
  );

/**
 * The address of the photo, or null without one. The API names `userpic.codeforces.org`, but the pages of Codeforces
 * take the same file from their own host, which a card may read without a header that allows it.
 */
export function photoAddress(titlePhoto: string | undefined, page: string): string | null {
  if (!titlePhoto || /no-title|no-avatar/.test(titlePhoto)) return null;
  const { hostname, pathname, href } = new URL(titlePhoto, page);
  return hostname === 'userpic.codeforces.org' ? new URL(`/${hostname}${pathname}`, page).href : href;
}

/** What Codeforces answered so far. Null is no answer yet, or a request that failed. */
export interface Answers {
  readonly history: readonly RatingChange[] | null;
  readonly user: User | null;
}

/**
 * Asks Codeforces for what a card can say, and hands over each answer as it comes. Both are often stored, so `quick`
 * resolves with them or after a moment, whichever is first.
 */
export function askForFacts(
  handle: string,
  came: (answer: Partial<Answers>) => void,
): { readonly quick: Promise<unknown> } {
  const history = orNull(getRatingHistory(handle)).then((value) => {
    came({ history: value ?? [] });
  });
  const user = orNull(getUserInfo(handle)).then((value) => {
    came({ user: value });
  });
  return { quick: Promise.race([Promise.all([history, user]), sleep(STORED_ANSWER_MS)]) };
}
