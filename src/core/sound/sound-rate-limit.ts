import { MOMENTS, type SoundGroup, type SoundMoment } from './moments';
import type { SoundRole } from './roles';

/** Shortest time between two plays of the same sound. Hover never ticks more than once per 60 ms. */
const MIN_GAP_MS: Partial<Record<SoundMoment, number>> = {
  hover: 60,
  'selection-moved': 30,
  'verdict-accepted': 400,
  'verdict-rejected': 400,
  'verdict-compile-error': 400,
};
const DEFAULT_GAP_MS = 80;
/** Verdicts share one gap, so two verdicts that land together play as one. */
const SHARED_GAP: Partial<Record<SoundMoment, string>> = {
  'verdict-accepted': 'verdict',
  'verdict-rejected': 'verdict',
  'verdict-compile-error': 'verdict',
};
/** Groups whose moments neither count toward nor wait for the burst window. */
const OUTSIDE_BURST: ReadonlySet<SoundGroup> = new Set(['verdicts', 'contest', 'voice']);
const BURST_WINDOW_MS = 250;
const BURST_MAX = 5;

/**
 * Drops plays that would stack into noise: the same sound too soon, or too many sounds in a short window. Results
 * neither count toward nor wait for the window, so a burst of small ticks never silences a verdict. A role preview
 * counts as a moment of its own.
 */
export class SoundRateLimiter {
  private readonly lastPlay = new Map<string, number>();
  private recent: number[] = [];

  allow(key: SoundMoment | SoundRole, now: number): boolean {
    const moment = Object.hasOwn(MOMENTS, key) ? (key as SoundMoment) : null;
    const gapKey = (moment && SHARED_GAP[moment]) ?? key;
    const last = this.lastPlay.get(gapKey);
    if (last !== undefined && now - last < ((moment && MIN_GAP_MS[moment]) ?? DEFAULT_GAP_MS)) return false;
    if (!moment || !OUTSIDE_BURST.has(MOMENTS[moment].group)) {
      this.recent = this.recent.filter((time) => now - time < BURST_WINDOW_MS);
      if (this.recent.length >= BURST_MAX) return false;
      this.recent.push(now);
    }
    this.lastPlay.set(gapKey, now);
    return true;
  }
}
