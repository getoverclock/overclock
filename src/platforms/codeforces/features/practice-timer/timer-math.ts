/** The practice timer of one problem, as stored under `STORAGE_KEYS.timer`. */
export interface PracticeTimerState {
  /** Time counted so far, in milliseconds, not including the running stretch. */
  spent: number;
  /** Start of the running stretch in milliseconds, or `null` while paused. */
  since: number | null;
  done: boolean;
  /** Time to the accepted submission, in milliseconds. */
  solvedIn: number;
  solvedAt?: number;
  /** True when the accept came from the inline submit box. */
  viaSubmit?: boolean;
  /** When the timer first counted, in milliseconds; missing on timers stored by older versions. */
  startedAt?: number;
  /** When the user last reset the timer or undid a reset, in milliseconds. */
  resetAt?: number;
  /** True while the user's own Pause holds: the timer waits for them on every load. An automatic pause leaves it out. */
  pausedByUser?: boolean;
  /** When the user last pressed Pause or Resume, in milliseconds. */
  pauseChosenAt?: number;
}

/** A page closed for at most this long keeps counting the time in between, as for a quick reload. */
const MAX_RESUME_GAP_MS = 10 * 60_000;
/** The timer pauses after this long without input. */
export const IDLE_PAUSE_MS = 5 * 60_000;
/** An idle pause keeps this much of the idle time, for reading the statement without touching anything. */
const IDLE_CREDIT_MS = 60_000;
/** Stuck chances show only after this many minutes on the problem. */
const STUCK_AFTER_MINUTES = 20;
/** Stuck curves have one point per this many minutes. */
const STUCK_STEP_MINUTES = 5;

/** A timer that has not counted anything yet. */
export function freshTimer(): PracticeTimerState {
  return { spent: 0, since: null, done: false, solvedIn: 0 };
}

/** Total time on the timer at `now`, in milliseconds. */
export function elapsedMs(timer: PracticeTimerState, now: number): number {
  return timer.spent + (timer.since !== null ? now - timer.since : 0);
}

/**
 * Joins this tab's copy of a problem's timer with the stored one, which another tab of the problem may have moved on,
 * so the stored timer never goes back. The copy with the later reset or undo wins whole. Otherwise done stays done,
 * the larger time counted wins and the earliest start stays. This tab's running stretch stays its own, unless the user
 * paused the timer in the other tab since.
 */
export function mergeTimerCopies(
  stored: PracticeTimerState | undefined,
  local: PracticeTimerState,
  now: number,
): PracticeTimerState {
  if (!stored) return local;
  const runningHere = local.since === null ? null : now;
  if ((local.resetAt ?? 0) !== (stored.resetAt ?? 0)) {
    return (local.resetAt ?? 0) > (stored.resetAt ?? 0)
      ? local
      : { ...stored, since: stored.done ? null : runningHere };
  }
  if (stored.done || local.done) return stored.done ? stored : local;
  const counted = elapsedMs(local, now) >= stored.spent ? local : { ...local, spent: stored.spent, since: runningHere };
  const further =
    (stored.pauseChosenAt ?? 0) > (local.pauseChosenAt ?? 0) ? withPauseChoiceOf(stored, counted, now) : counted;
  const startedAt = Math.min(local.startedAt ?? Infinity, stored.startedAt ?? Infinity);
  return startedAt < (further.startedAt ?? Infinity) ? { ...further, startedAt } : further;
}

function withPauseChoiceOf(
  { pausedByUser = false, pauseChosenAt }: PracticeTimerState,
  timer: PracticeTimerState,
  now: number,
): PracticeTimerState {
  const choice = { ...timer, pausedByUser, pauseChosenAt };
  return pausedByUser ? { ...choice, spent: elapsedMs(timer, now), since: null } : choice;
}

/** Closes a stretch left running by a closed page: the gap counts only when it was short. */
export function resumeStoredTimer(timer: PracticeTimerState, now: number): PracticeTimerState {
  if (timer.since === null) return timer;
  const gap = now - timer.since;
  return { ...timer, spent: gap <= MAX_RESUME_GAP_MS ? timer.spent + gap : timer.spent, since: null };
}

/**
 * The timer once the problem is known to be accepted at `solvedAtMs`. An accept after the timer started keeps the
 * counted time as the solve time; an older accept ends the timer with no time, so reading a solved problem never
 * becomes a solve time.
 */
export function settleSolvedTimer(timer: PracticeTimerState, solvedAtMs: number, now: number): PracticeTimerState {
  if (timer.done) return timer;
  const total = elapsedMs(timer, now);
  // A timer from an older version has no start time, but it cannot have started later than `total` before now.
  const startedBy = timer.startedAt ?? now - total;
  const solvedIn = solvedAtMs >= startedBy ? total : 0;
  return { ...timer, spent: solvedIn, since: null, done: true, solvedIn, solvedAt: solvedAtMs };
}

/** The part of a stretch that started at `since` and ended in an idle pause that counts: up to a minute after the last input. */
export function idleStretchMs(since: number, lastActiveAt: number): number {
  return Math.max(0, lastActiveAt + IDLE_CREDIT_MS - since);
}

/** Formats milliseconds as "m:ss", or "h:mm:ss" from one hour up. */
export function formatTimer(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

/** Which stuck curve fits a problem `gap` rating points above the user's ability. */
export function stuckCurveGroup(gap: number): 'easy' | 'near' | 'hard' {
  if (gap < -200) return 'easy';
  return gap < 200 ? 'near' : 'hard';
}

/** The chance to get an accept in the next 30 minutes after `minutes` on the problem; `null` too early or unknown. */
export function stuckChance(curve: readonly (number | null)[], minutes: number): number | null {
  if (minutes < STUCK_AFTER_MINUTES) return null;
  return curve[Math.min(curve.length - 1, Math.floor(minutes / STUCK_STEP_MINUTES))] ?? null;
}
