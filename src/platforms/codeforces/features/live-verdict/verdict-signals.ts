import {
  isSentBy,
  type LiveState,
  type LiveSubmission,
  submissionsOfAccount,
  unknownState,
} from '@/platforms/codeforces/live-submissions';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { isOnPretests, VERDICT_CODES, verdictStopsOnOneTest } from '@/platforms/codeforces/verdicts';

import { liveStatusText } from './live-status';

/** Status colors for surfaces outside the page themes: the toolbar badge and the tab icon. */
export const SIGNAL_COLORS = { accepted: '#16a34a', rejected: '#dc2626', judging: '#6b7280', mark: '#ffffff' } as const;

/** A result stays on the toolbar badge at most this long. */
export const BADGE_RESULT_MS = 10 * 60_000;
/** The user must look at a tab this long before a result counts as seen. */
export const SEEN_AFTER_MS = 4000;

/** The verdict code of at most 4 characters for the tab title and the toolbar badge: `AC`, `WA`, `TLE`, `RE`, `CE`. */
export function verdictBadgeCode(verdict: string): string {
  return VERDICT_CODES[verdict] ?? verdict.slice(0, 4);
}

/** What one tab reports about the user's attention. */
export interface TabAttention {
  readonly visible: boolean;
  readonly focused: boolean;
}

/** True when the user looks at this tab: it is the visible tab of the focused window. */
export function isLooking(attention: TabAttention): boolean {
  return attention.visible && attention.focused;
}

/** A system notification is shown only when no Codeforces tab is both visible and focused. */
export function shouldNotifyVerdict(tabs: readonly TabAttention[]): boolean {
  return !tabs.some(isLooking);
}

/** Submissions that were judging in `before` and have a verdict in `after`. */
export function newlyJudged(before: LiveState | undefined, after: LiveState | undefined): LiveSubmission[] {
  if (!after) return [];
  return submissionsOfAccount(after).filter((submission) => {
    const previous = before?.subs[String(submission.id)];
    return !!submission.doneAt && !!previous && !previous.doneAt;
  });
}

/** The notification title: "Accepted: 2294A Domino String" or "Wrong answer on test 7: 2294A". */
export function verdictNotificationTitle(submission: LiveSubmission): string {
  const status = liveStatusText(submission);
  return submission.verdict === 'OK' && submission.name && submission.name !== submission.key
    ? `${status}: ${submission.key} ${submission.name}`
    : `${status}: ${submission.key}`;
}

/** The newest judged submission the toolbar badge shows until the user sees it. */
export interface BadgeResult {
  readonly id: string;
  readonly verdict: string;
  readonly doneAt: number;
  readonly testset?: string | undefined;
}

/** Text and color of the toolbar badge, or `null` for no badge. */
export interface BadgeLook {
  readonly text: string;
  readonly color: string;
}

/** Four characters fit on the badge, and "AC" would promise the full tests. */
const PRETESTS_PASSED_BADGE = 'PRE';

/** What the badge says while Overclock is paused, also when the person switched verdicts on the badge off. */
export const PAUSED_BADGE: BadgeLook = { text: 'off', color: SIGNAL_COLORS.judging };

/**
 * The badge: a neutral mark while anything is judging, otherwise the latest result until the user saw it or
 * {@link BADGE_RESULT_MS} passed.
 */
export function badgeFor(judging: boolean, result: BadgeResult | null, seenAt: number, now: number): BadgeLook | null {
  if (judging) return { text: '…', color: SIGNAL_COLORS.judging };
  if (!result || seenAt >= result.doneAt || now - result.doneAt >= BADGE_RESULT_MS) return null;
  const accepted = result.verdict === 'OK';
  return {
    text: accepted && isOnPretests(result.testset) ? PRETESTS_PASSED_BADGE : verdictBadgeCode(result.verdict),
    color: accepted ? SIGNAL_COLORS.accepted : SIGNAL_COLORS.rejected,
  };
}

/** The state one tab shows in its title and icon. */
export type TabSignal =
  | { readonly kind: 'queue' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'running'; readonly test: number }
  | {
      readonly kind: 'result';
      readonly id: string;
      readonly verdict: string;
      readonly passed: number;
      readonly testset?: string | undefined;
    };

/** True when `submission` belongs to the page at `pathname`: its problem page or the page it was sent from. */
export function isSubmissionOfPage(submission: LiveSubmission, pathname: string): boolean {
  if (submission.inline === pathname) return true;
  const route = parseProblemRoute(pathname);
  if (route) return route.key === submission.key;
  const status = /^(?:\/group\/[^/]+)?\/(?:contest|gym)\/(\d+)\/(?:my|status)\/?$/.exec(pathname);
  return !!status && Number(status[1]) === submission.cid;
}

/** The judging state of this page's newest open submission, or `null` when none is judging. */
export function judgingSignal(state: LiveState, pathname: string, handle: string): TabSignal | null {
  const open = Object.values(state.subs)
    .filter(
      (submission) => !submission.doneAt && isSentBy(submission, handle) && isSubmissionOfPage(submission, pathname),
    )
    .sort((a, b) => b.t - a.t)[0];
  if (!open) return null;
  if (unknownState(open, state)) return { kind: 'unknown' };
  return open.verdict === 'TESTING' ? { kind: 'running', test: open.passed + 1 } : { kind: 'queue' };
}

/** The short title prefix of a signal, for example "▶ Test 12" or "✕ WA 7". */
export function titlePrefix(signal: TabSignal): string {
  switch (signal.kind) {
    case 'queue':
      return '◷ In queue';
    case 'unknown':
      return '◷ No verdict yet';
    case 'running':
      return `▶ Test ${String(signal.test)}`;
    case 'result': {
      if (signal.verdict === 'OK') return isOnPretests(signal.testset) ? '✓ Pretests passed' : '✓ Accepted';
      const onTest = verdictStopsOnOneTest(signal.verdict);
      return `✕ ${verdictBadgeCode(signal.verdict)}${onTest ? ` ${String(signal.passed + 1)}` : ''}`;
    }
  }
}

/** The tab icon dot color of a signal. */
export function signalColor(signal: TabSignal): string {
  if (signal.kind !== 'result') return SIGNAL_COLORS.judging;
  return signal.verdict === 'OK' ? SIGNAL_COLORS.accepted : SIGNAL_COLORS.rejected;
}
