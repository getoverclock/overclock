import { cached } from '@/core/storage/cache';
import { callApi } from '@/platforms/codeforces/api/client';
import { timeUntil } from '@/platforms/codeforces/components/contest-card/contest-facts';
import { chooseNextContest, registeredContests } from '@/platforms/codeforces/my-contests';

/** A contest that has not ended, as cached: `[id, name, startTimeSeconds, durationSeconds]`. */
export type UpcomingContest = readonly [id: number, name: string, startTimeSeconds: number, durationSeconds: number];

/** Running and upcoming contests by start time, cached for 30 minutes. */
export async function loadUpcomingContests(): Promise<UpcomingContest[]> {
  const result = await cached('upcoming', 30 * 60e3, async () => {
    const contests = await callApi('contest.list', { gym: false }, { askedBy: 'view' });
    return contests
      .flatMap((c): UpcomingContest[] =>
        (c.phase === 'BEFORE' || c.phase === 'CODING') && c.startTimeSeconds
          ? [[c.id, c.name, c.startTimeSeconds, c.durationSeconds]]
          : [],
      )
      .sort((a, b) => a[2] - b[2]);
  });
  return result.value;
}

/** The next contest for the user, by the rule the Contests page uses ({@link chooseNextContest}). */
export function pickNextContest(
  upcoming: readonly UpcomingContest[] | null,
  rating: number | null,
  now = Date.now() / 1000,
  registered: ReadonlySet<number> = registeredContests(),
): UpcomingContest | null {
  const next = chooseNextContest(
    upcoming ?? [],
    ([id, name, start, duration]) => ({
      id,
      name,
      startsAt: start * 1000,
      endsAt: (start + duration) * 1000,
      registered: registered.has(id),
    }),
    rating,
    now * 1000,
  );
  return next?.contest ?? null;
}

/** Where the next contest opens: the contest itself once the user is registered, else its registration. */
export function nextContestHref([id]: UpcomingContest, registered = registeredContests()): string {
  return registered.has(id) ? `/contest/${String(id)}` : `/contestRegistration/${String(id)}`;
}

/** Drops the bracketed part of long contest names, such as "(Div. 2, based on ...)". */
export function shortContestName(name: string): string {
  return name.length > 48 && name.indexOf(' (') > 0 ? name.slice(0, name.indexOf(' (')) : name;
}

/** "starts in 2d 4h", "starts in 3h 5m" or "starts in 04:09". */
/** How long the words of `startsIn` stay true: the seconds show in the last hour only. Null once the contest started. */
export function msToNewWords(startSeconds: number, now = Date.now()): number | null {
  const left = startSeconds * 1000 - now;
  if (left <= 0) return null;
  const seconds = Math.ceil(left / 1000);
  const lastWithNewWords = seconds > 3600 ? seconds - (seconds % 60) - 1 : seconds - 1;
  return left - lastWithNewWords * 1000;
}

export function startsIn(startSeconds: number, now = Date.now() / 1000): string {
  return `starts in ${timeUntil((startSeconds - now) * 1000)}`;
}
