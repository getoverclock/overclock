import { contestType } from '@/platforms/codeforces/analytics/skill-model';
import type { ContestInfo } from '@/platforms/codeforces/api/queries';
import type { RatingChange } from '@/platforms/codeforces/api/types';
import type { ProblemProgress, SubmissionLogEntry } from '@/platforms/codeforces/submission-summary';
import { ratingDisplayOf } from '@/platforms/codeforces/ui/rating-level';
import type { RatingDisplay, Settings } from '@/settings/settings';

/** Which spoiler parts of a problem the card may show. */
export interface VisibleParts {
  readonly rating: RatingDisplay;
  readonly tags: boolean;
}

/**
 * The problem list's hide rules: the rating mode and hidden tags hold, except on solved problems when
 * "reveal after solve" is on.
 */
export function visibleParts(
  settings: Pick<Settings, 'ratingDisplay' | 'hideTags' | 'revealAfterSolve'>,
  solved: boolean,
): VisibleParts {
  const revealed = solved && settings.revealAfterSolve;
  return { rating: ratingDisplayOf(settings, solved), tags: !settings.hideTags || revealed };
}

/** The user's status on a problem, as one line for the card. */
export type ProblemStatus =
  | { readonly kind: 'solved'; readonly at: number; readonly tries: number }
  | { readonly kind: 'tried'; readonly tries: number; readonly lastVerdict: string }
  | { readonly kind: 'new' };

/** The status line for a problem from the user's progress on it. */
export function problemStatus(progress: ProblemProgress | undefined): ProblemStatus {
  if (!progress) return { kind: 'new' };
  if (progress.solvedAt) return { kind: 'solved', at: progress.solvedAt, tries: progress.triesBeforeAc };
  return { kind: 'tried', tries: progress.tries, lastVerdict: progress.lastVerdict };
}

/** Where a contest stands at `nowSeconds`. */
export type ContestPhase = 'upcoming' | 'running' | 'testing' | 'finished';

/** A contest as the card shows it. */
export interface ContestCardModel {
  readonly name: string;
  readonly division: string | null;
  readonly phase: ContestPhase;
  readonly startSeconds: number;
  readonly durationSeconds: number;
  /** Seconds to the start (upcoming) or to the end (running); `null` otherwise. */
  readonly countdownSeconds: number | null;
}

/** Shapes the cached contest metadata for the card at `nowSeconds`. */
export function contestCardModel(info: ContestInfo, nowSeconds: number): ContestCardModel {
  const [durationSeconds, startSeconds, name, finished] = info;
  const end = startSeconds + durationSeconds;
  const phase: ContestPhase = finished
    ? 'finished'
    : nowSeconds < startSeconds
      ? 'upcoming'
      : nowSeconds < end
        ? 'running'
        : 'testing';
  const type = contestType(name);
  return {
    name,
    division: type === 'Other' ? null : type,
    phase,
    startSeconds,
    durationSeconds,
    countdownSeconds: phase === 'upcoming' ? startSeconds - nowSeconds : phase === 'running' ? end - nowSeconds : null,
  };
}

/** The user's result in one contest. */
export interface ContestResult {
  readonly rank: number | null;
  readonly ratingChange: number | null;
  readonly solved: number;
}

/**
 * The user's result in contest `contestId` from the cached rating history and submission log, or `null` when the
 * user did not take part as a contestant.
 */
export function contestResult(
  contestId: number,
  ratingChanges: readonly RatingChange[] | null,
  log: readonly SubmissionLogEntry[] | null,
): ContestResult | null {
  const change = ratingChanges?.find((entry) => entry.contestId === contestId);
  const contestEntries = (log ?? []).filter(([id, , , , , type]) => id === contestId && type === 'C');
  if (!change && !contestEntries.length) return null;
  const solved = new Set(contestEntries.filter(([, , verdict]) => verdict === 'OK').map(([, index]) => index)).size;
  return {
    rank: change?.rank ?? null,
    ratingChange: change ? change.newRating - change.oldRating : null,
    solved,
  };
}

/** Formats a length or countdown in seconds as "2 h 15 min", "3 days 4 h" or "45 s". */
export function formatSpan(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0)
    return hours
      ? `${String(days)} ${days === 1 ? 'day' : 'days'} ${String(hours)} h`
      : `${String(days)} ${days === 1 ? 'day' : 'days'}`;
  if (hours > 0) return minutes ? `${String(hours)} h ${String(minutes)} min` : `${String(hours)} h`;
  if (minutes > 0) return `${String(minutes)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${String(s)} s`;
}

/** Time counted on a problem by its practice timer, in milliseconds: the time to Accepted once solved. */
export function timerSpentMs(
  timer: { readonly spent: number; readonly done: boolean; readonly solvedIn: number } | undefined,
): number {
  if (!timer) return 0;
  return timer.done && timer.solvedIn ? timer.solvedIn : timer.spent;
}
