import type { LiveState } from './live-submissions';

/** The longest time between two polls. An owner that rests stores a time up to this far ahead. */
export const LONGEST_POLL_GAP_MS = 30_000;

/** Which tab polls: the Web Lock holder when the browser has Web Locks, else the tab with a fresh owner record. */
export function isPollingTab(
  options: {
    readonly hasLocks: boolean;
    readonly holdsLock: boolean;
    readonly owner: LiveState['owner'];
    readonly tabId: string;
  },
  now: number,
  ownerTimeoutMs: number,
): boolean {
  if (options.hasLocks) return options.holdsLock;
  const { owner, tabId } = options;
  if (!owner || owner.who === tabId) return true;
  // A time further ahead comes from before the clock was set back.
  return now - owner.t >= ownerTimeoutMs || owner.t - now > LONGEST_POLL_GAP_MS;
}

/** What changed for this tab, as far as the poller lock cares. */
export type PollerLockEvent = 'start' | 'visible' | 'focus' | 'hidden' | 'submitted';

/**
 * What this tab does with the poller Web Lock (D96). Chrome slows timers in hidden tabs to once a second, and to once a
 * minute after 5 minutes, so a visible tab takes the lock from a hidden holder while a submission waits, and a holder
 * that goes hidden hands the lock on.
 */
export function pollerLockAction(options: {
  readonly event: PollerLockEvent;
  readonly visible: boolean;
  readonly holdsLock: boolean;
  readonly hasOpen: boolean;
}): 'steal' | 'release' | 'none' {
  const { event, visible, holdsLock, hasOpen } = options;
  if (!hasOpen) return 'none';
  if (holdsLock) return event === 'hidden' ? 'release' : 'none';
  return visible && event !== 'hidden' ? 'steal' : 'none';
}

/** True while another tab polled the API within `gapMs`, so a new poller waits and the API sees one call at a time. */
export function waitsForOtherPoller(owner: LiveState['owner'], tabId: string, now: number, gapMs: number): boolean {
  if (!owner || owner.who === tabId) return false;
  // A time further ahead comes from before the clock was set back.
  return now - owner.t < gapMs && owner.t - now <= LONGEST_POLL_GAP_MS;
}

/** An answer that took longer than this means that Codeforces is slow. */
const SLOW_ANSWER_MS = 5000;
const FIRST_FAILURE_GAP_MS = 5000;

/**
 * How long the poller rests after a poll. 0 after a normal answer, so the usual rhythm goes on. After a slow answer as
 * long as the answer took, and after each failure in a row twice as long as before, so a Codeforces under load gets
 * fewer requests.
 */
export function pollRestMs(slowestAnswerMs: number, failuresInRow: number): number {
  if (failuresInRow) return Math.min(FIRST_FAILURE_GAP_MS * 2 ** (failuresInRow - 1), LONGEST_POLL_GAP_MS);
  return slowestAnswerMs > SLOW_ANSWER_MS ? Math.min(slowestAnswerMs, LONGEST_POLL_GAP_MS) : 0;
}

const MINUTE_MS = 60_000;
/** Chrome runs the timers of a hidden tab late, and nobody looks at it. */
const HIDDEN_GAP_MS = 3000;
const USUAL_GAP_MS = 2500;
/** The person's own page of submissions costs Codeforces more than an answer of the API. */
const PAGE_GAP_MS = 5000;
/** What Codeforces shows nowhere will hardly show a moment later. */
const UNLISTED_GAP_MS = 15_000;

/**
 * The time from one poll to the next. Most verdicts come within two minutes; a submission that waits longer stands in
 * a long queue, so it is asked for less and less often, but never given up.
 */
export function pollGapMs(
  newestAgeMs: number,
  options: { readonly hidden: boolean; readonly page: boolean; readonly unlisted?: boolean },
): number {
  const least = Math.max(
    options.hidden ? HIDDEN_GAP_MS : USUAL_GAP_MS,
    options.page ? PAGE_GAP_MS : 0,
    options.unlisted ? UNLISTED_GAP_MS : 0,
  );
  if (newestAgeMs < 2 * MINUTE_MS) return least;
  if (newestAgeMs < 10 * MINUTE_MS) return Math.max(least, 5000);
  return newestAgeMs < 60 * MINUTE_MS ? 15_000 : LONGEST_POLL_GAP_MS;
}
