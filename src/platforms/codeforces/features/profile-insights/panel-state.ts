import type { ProfileData } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemProgress, SubmissionSummary } from '@/platforms/codeforces/submission-summary';
import { progressFinder } from '@/platforms/codeforces/twin-problems';
import { ratingDisplayOf, ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';

import type { LabUiState } from './strengths/lab-model';

/** View state of the panel that is not saved: open drawers, expanded lists, the practice shuffle seed. */
export interface ProfileUiState extends LabUiState {
  /** Rating bucket whose problems are listed under the rating chart. */
  selectedBucket: number | null;
  /** Seed of the practice picks; Shuffle adds one. */
  seed: number;
  /** Solved by rating of another user also marks the signed-in user's solves. Off on every page load. */
  showMine?: boolean;
  /** Custom is pressed in the range control, so its two rating pickers show even while the range matches a preset. */
  customRange?: boolean;
  /** More insights is open and lists the sections that are off. Closed on every page load. */
  moreOpen?: boolean;
}

/** A source of the panel's data, loaded at most once and only when a drawn section needs it. */
export type DataSource = 'sum' | 'hist' | 'myHist' | 'ps' | 'contests' | 'me';

/** Everything the panel sections read and the actions they trigger. */
export interface ProfilePanel {
  /** The profile's handle. */
  readonly handle: string;
  /** The signed-in user's handle; empty when signed out. */
  readonly signedInHandle: string;
  readonly viewingSelf: boolean;
  readonly data: ProfileData;
  readonly ui: ProfileUiState;
  readonly root: HTMLElement;
  settings: Settings;
  /** Draws the whole panel again from the current state. */
  render(): void;
  /** Applies a settings change at once, then saves it. */
  save(patch: Partial<Settings>): Promise<void>;
  /** Loads every source again, skipping the cache. */
  reload(): void;
  /** Asks again only for sources that failed. */
  loadAgain(sources: readonly DataSource[]): void;
}

/**
 * Width a full-width chart gets. In a saved order the panel gives up its own box (profile-order.css), so its bar, which
 * is always drawn and as wide as the page, answers instead.
 */
export function panelWidth({ root }: Pick<ProfilePanel, 'root'>): number {
  return root.clientWidth || (root.querySelector('.oc-pi-bar')?.clientWidth ?? 0);
}

/**
 * True when a problem falls in the rating filter; unrated problems follow the Unrated switch. A problem whose number
 * does not show is held against whole levels, so a narrow filter cannot tell its rating.
 */
export function isInRatingRange(
  settings: Settings,
  problem: Pick<ProblemProgress, 'rating'>,
  solvedByMe: boolean,
): boolean {
  if (!problem.rating) return settings.showUnrated;
  const [low, high] =
    ratingDisplayOf(settings, solvedByMe) === 'shown'
      ? [settings.minRating, settings.maxRating]
      : ratingRangeFor(settings, settings.minRating, settings.maxRating);
  return problem.rating >= low && problem.rating <= high;
}

/** The problems the signed-in user solved, by key: the ones whose rating "reveal after solve" may show. */
export function solvedByMe({ viewingSelf, data }: Pick<ProfilePanel, 'viewingSelf' | 'data'>): ReadonlySet<string> {
  const mine = data.me ?? (viewingSelf ? data.sum : null);
  return new Set(mine?.problems.filter((p) => p.solvedAt).map((p) => p.key));
}

/** Finds what a person of this panel did on a problem, also under the number of the other round of a pair. */
export function findProgress(
  { data }: Pick<ProfilePanel, 'data'>,
  summary: SubmissionSummary | null,
): ReturnType<typeof progressFinder> {
  return progressFinder(summary?.problems ?? [], data.ps, data.contests ?? data.stored?.contests ?? null);
}

/** The profile's current rating, from the rating history or else from the profile page. */
export function currentRating(panel: ProfilePanel): number {
  const last = panel.data.hist?.at(-1);
  if (last) return last.newRating;
  const item = [...document.querySelectorAll('.info li')].find((li) => /Contest rating/i.test(li.textContent));
  return parseInt(item?.querySelector('span')?.textContent ?? '0', 10) || 0;
}

/** The signed-in user's current rating, or 0 when not loaded or unrated. */
export function signedInRating(panel: ProfilePanel): number {
  return panel.data.myHist?.at(-1)?.newRating ?? 0;
}
