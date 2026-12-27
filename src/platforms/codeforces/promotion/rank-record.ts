/** What is remembered per handle. Synced between the browsers of one person. */
export interface RankRecord {
  /** Lower rating limit of the highest rank ever reached or celebrated; null while the person has no rating. */
  readonly best: number | null;
  /** When Overclock first saw this handle, in seconds. Upgrades before it are never shown. */
  readonly since: number;
  readonly last?: Promotion;
  /** Whether the last showing ended with sound. A replay starts the same way; missing until the person chose once. */
  readonly withSound?: boolean;
}
export interface Promotion {
  readonly was: number;
  /** The rating when it was first shown. It always belongs to the rank `to`. */
  readonly now: number;
  /** Lower limits of the rank before and the new rank; `from` is null for a first rating. */
  readonly from: number | null;
  readonly to: number;
  /** The contest that brought both the rank and `now`; empty when later contests changed the rating before the showing. */
  readonly contest: string;
  /** The time of the last contest behind `now`. */
  readonly contestAt: number;
  /** When it was first shown, in milliseconds. */
  readonly shownAt: number;
  /** True once the person watched it again: the dot on their picture has done its work. */
  readonly relived?: true;
}
/** One line of `user.rating`. */
export interface RatingStep {
  readonly contestName: string;
  readonly ratingUpdateTimeSeconds: number;
  readonly oldRating: number;
  readonly newRating: number;
}

export const REPLAY_BUTTON_MS = 3 * 24 * 3600 * 1000;
const LIMITS = [1200, 1400, 1600, 1900, 2100, 2300, 2400, 2600, 3000, 4000];
/** The lower limit of the rank of a rating; 0 for Newbie, also under zero. */
export const rankFloor = (rating: number): number => LIMITS.findLast((limit) => rating >= limit) ?? 0;
const higher = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

/** The first look at a handle only saves where the person stands. */
export function firstRecord(rating: number | null, peak: number | null, nowSeconds: number): RankRecord {
  const top = higher(rating, peak);
  return { best: top === null ? null : rankFloor(top), since: nowSeconds };
}

/** True when the known rating may be a new rank, so that the history is worth its one request. */
export const mayBePromoted = (record: RankRecord, rating: number | null): boolean =>
  rating !== null && (record.best === null || rankFloor(rating) > record.best);

/**
 * The upgrade to show and the record to keep. The history has the last word: a rank reached before Overclock came is
 * only noted, and a rating that was taken back in the meantime shows nothing and notes nothing. With several contests
 * since the last visit the way starts before the one that brought the rank for good and ends at the present rating.
 */
export function promotionOf(
  record: RankRecord,
  history: readonly RatingStep[],
  nowMs: number,
): { readonly record: RankRecord; readonly show: Promotion | null } {
  const last = history.at(-1);
  if (!last || !mayBePromoted(record, last.newRating)) return { record, show: null };
  const to = rankFloor(last.newRating);
  const before = history.filter((step) => step.ratingUpdateTimeSeconds < record.since);
  const reaches = (step: RatingStep): boolean => rankFloor(step.newRating) >= to;
  if (before.some(reaches)) return { record: { ...record, best: to }, show: null };
  const step = history[history.findLastIndex((one) => !reaches(one)) + 1] ?? last;
  const first = history[0] === step;
  const show: Promotion = {
    was: first ? 0 : step.oldRating,
    now: last.newRating,
    from: first ? null : rankFloor(step.oldRating),
    to,
    contest: step === last ? step.contestName : '',
    contestAt: last.ratingUpdateTimeSeconds,
    shownAt: nowMs,
  };
  return { record: { ...record, best: to, last: show }, show };
}

/** Where the replay stands: the loud button for three days while the rank is held, then the quiet entry for good. */
export function replayPlace(record: RankRecord, rating: number | null, nowMs: number): 'button' | 'quiet' | 'none' {
  if (!record.last) return 'none';
  const held = rating !== null && rankFloor(rating) >= record.last.to;
  return held && nowMs - record.last.shownAt < REPLAY_BUTTON_MS ? 'button' : 'quiet';
}
