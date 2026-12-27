import { type ContestInfoById, FRESH_MS } from './api/queries';

const ROUND_TIMES_KEY = 'oc-round-times';

/** Start and end in milliseconds. */
type RoundTimes = readonly [contestId: number, startsAt: number, endsAt: number];

/** The rounds of the contest list that run or start while the list is fresh, for a page that draws before storage answers. */
interface StoredRoundTimes {
  /** When Codeforces gave the list. */
  readonly at: number;
  readonly rounds: readonly RoundTimes[];
}

function storedRoundTimes(): StoredRoundTimes | null {
  try {
    return JSON.parse(localStorage.getItem(ROUND_TIMES_KEY) ?? 'null') as StoredRoundTimes | null;
  } catch {
    return null;
  }
}

function storeRoundTimes(times: StoredRoundTimes): void {
  try {
    localStorage.setItem(ROUND_TIMES_KEY, JSON.stringify(times));
  } catch {
    // The pages then wait for the contest list.
  }
}

/** Copies the running and the next rounds out of a contest list that was read at `at`, once for each list. */
export function rememberRoundTimes(contests: ContestInfoById, at: number): void {
  if (storedRoundTimes()?.at === at) return;
  const rounds: RoundTimes[] = [];
  for (const id in contests) {
    const [lengthSeconds = 0, startSeconds = 0] = contests[id] ?? [];
    const startsAt = startSeconds * 1000;
    const endsAt = startsAt + lengthSeconds * 1000;
    if (endsAt > Date.now() && startsAt < at + FRESH_MS.contestInfo) rounds.push([Number(id), startsAt, endsAt]);
  }
  storeRoundTimes({ at, rounds });
}

/**
 * The ends of the rounds that run now, by contest, or `null` without a fresh copy. Rounds that ended leave the copy.
 */
export function rememberedRoundEnds(): ReadonlyMap<number, number> | null {
  const stored = storedRoundTimes();
  const now = Date.now();
  // A list from the future was read while the clock of this computer was ahead.
  if (!stored || stored.at > now || now >= stored.at + FRESH_MS.contestInfo) return null;
  const rounds = stored.rounds.filter(([, , endsAt]) => endsAt > now);
  if (rounds.length < stored.rounds.length) storeRoundTimes({ at: stored.at, rounds });
  return new Map(rounds.filter(([, startsAt]) => startsAt <= now).map(([contestId, , endsAt]) => [contestId, endsAt]));
}
