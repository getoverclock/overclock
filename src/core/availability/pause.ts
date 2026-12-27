/** The `storage.local` key of the pause. A pause belongs to this computer, so it neither syncs nor goes in a backup. */
export const PAUSE_KEY = 'pause';

/** How long a timed pause lasts: longer than most contests, short enough that nobody forgets it is on. */
export const PAUSE_HOURS = 3;
const PAUSE_MS = PAUSE_HOURS * 3_600_000;

/** Overclock is off on every page. */
export interface Pause {
  /** When the pause ends, in milliseconds; `null` lasts until the person turns Overclock on. */
  readonly until: number | null;
}

/** The two pauses a person can choose. */
export type PauseLength = 'hours' | 'open';

export function pauseFrom(length: PauseLength, now: number): Pause {
  return { until: length === 'hours' ? now + PAUSE_MS : null };
}

/** The pause that holds at `now` from what storage has, or null. Anything but a pause reads as none. */
export function pauseAt(stored: unknown, now: number): Pause | null {
  if (typeof stored !== 'object' || stored === null || !('until' in stored)) return null;
  const { until } = stored;
  if (until === null) return { until };
  return typeof until === 'number' && until > now ? { until } : null;
}

/** "17:40" in the clock of this browser, for "Paused until 17:40". */
export function pauseEndTime(until: number): string {
  return new Date(until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
