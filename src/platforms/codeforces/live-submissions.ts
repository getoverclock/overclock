import { browser } from 'wxt/browser';

import { updateStoredValue } from '@/core/storage/stored-value';

import { STORAGE_KEYS } from './storage-keys';
import { isGymContest } from './submission-summary';
import { isOnPretests, verdictStopsOnOneTest } from './verdicts';

/** A submission the live verdict pill follows until Codeforces judges it. */
export interface LiveSubmission {
  readonly id: string | number;
  /** Problem key, for example `1932C`. */
  key: string;
  name?: string;
  href?: string;
  cid?: number;
  /** Who sent it. Another account in this browser neither sees nor follows it, and one without a handle is nobody's. */
  handle?: string;
  /** Path of the problem page whose submit box sent it. */
  inline?: string;
  /** Root of its contest when the submission page is not under `/contest` or `/gym`: `/group/abc/contest/1`. */
  base?: string;
  /** The person's own submissions of the contest, read when the API does not know the contest. */
  listPage?: string;
  /** The API refuses this contest, as each one of a group, so only `listPage` tells the verdict. */
  byPage?: true;
  /** End in milliseconds of the round it was sent in. Until then Codeforces shows nobody the tests. */
  roundEndsAt?: number;
  /** The person closed its pill. It is still followed, for the box, the tab title and the notification. */
  pillClosed?: true;
  /** Start time in milliseconds. */
  t: number;
  verdict: string;
  passed: number;
  ms?: number;
  kb?: number;
  /** `TESTS` or `PRETESTS`, from the API: only the first makes a verdict final. */
  testset?: string;
  /** The points of a partial result. */
  points?: number;
  /** Codeforces answers, and shows this submission nowhere. */
  unlisted?: true;
  /** Judging end time in milliseconds; unset while judging. */
  doneAt?: number;
}

/** Shared state of every tab: followed submissions and which tab polls the API now. */
export interface LiveState {
  subs: Record<string, LiveSubmission>;
  owner: { who: string; t: number } | null;
  /** The account whose pages followed submissions last. The service worker knows the signed-in user by nothing else. */
  account?: string;
  /** Codeforces did not answer the last question, so what the open submissions say can be old. */
  isSilent?: boolean;
}

/** Fields a caller passes to start following a submission. */
export type TrackedSubmission = Omit<LiveSubmission, 't' | 'verdict' | 'passed'> &
  Partial<Pick<LiveSubmission, 'verdict' | 'passed'>>;

const emptyState = (): LiveState => ({ subs: {}, owner: null });

/** Reads the shared live state. */
export async function readLiveState(): Promise<LiveState> {
  const stored = await browser.storage.local.get<Record<string, LiveState | undefined>>(STORAGE_KEYS.liveVerdicts);
  return stored[STORAGE_KEYS.liveVerdicts] ?? emptyState();
}

/** Applies `mutate` to the stored live state and saves it. Returns the saved state. */
export function updateLiveState(mutate: (state: LiveState) => void): Promise<LiveState> {
  return updateStoredValue<LiveState>(STORAGE_KEYS.liveVerdicts, (state = emptyState()) => {
    mutate(state);
    return state;
  });
}

/** Forgets finished submissions of a problem, so only the newest attempt shows. */
export function dropFinishedSubmissions(state: LiveState, problemKey: string): void {
  if (!problemKey) return;
  for (const [id, submission] of Object.entries(state.subs)) {
    if (submission.key === problemKey && submission.doneAt) Reflect.deleteProperty(state.subs, id);
  }
}

/** Starts following a submission in every open Codeforces tab. */
export function trackSubmission(submission: TrackedSubmission): Promise<LiveState> {
  return updateLiveState((state) => {
    dropFinishedSubmissions(state, submission.key);
    state.subs[String(submission.id)] = { verdict: '', passed: 0, ...submission, t: Date.now() };
  });
}

/** The newest followed submission of a problem that `handle` sent. */
export function newestSubmissionOf(state: LiveState, problemKey: string, handle: string): LiveSubmission | undefined {
  return Object.values(state.subs)
    .filter((submission) => submission.key === problemKey && isSentBy(submission, handle))
    .sort((a, b) => b.t - a.t)[0];
}

export function isSentBy(submission: LiveSubmission, handle: string): boolean {
  return !!submission.handle && submission.handle.toLowerCase() === handle.toLowerCase();
}

/** The submissions that the badge and the notifications of the browser tell about. */
export const submissionsOfAccount = (state: LiveState | undefined): LiveSubmission[] =>
  Object.values(state?.subs ?? {}).filter((submission) => isSentBy(submission, state?.account ?? ''));

/** The submission page; gym submissions live under `/gym`, the ones of a group under the group. */
export function liveSubmissionLink({ id, cid, base }: LiveSubmission): string {
  const root = base ?? `/${cid !== undefined && isGymContest(cid) ? 'gym' : 'contest'}/${String(cid)}`;
  return `${root}/submission/${String(id)}`;
}

/**
 * Why nobody knows how far an open submission is, or `null`: `silent` while Codeforces fails, limits or does not answer,
 * `unlisted` while its answers do not show the submission.
 */
export function unknownState(
  submission: LiveSubmission,
  state: Pick<LiveState, 'isSilent'> | null,
): 'silent' | 'unlisted' | null {
  if (submission.doneAt) return null;
  if (state?.isSilent) return 'silent';
  return submission.unlisted && !submission.verdict ? 'unlisted' : null;
}

/** True when Codeforces shows the failing test: a rejection on one test, outside gyms and running rounds. */
export function canShowFailedTest(submission: LiveSubmission): boolean {
  return (
    !!submission.doneAt &&
    verdictStopsOnOneTest(submission.verdict) &&
    !isOnPretests(submission.testset) &&
    (submission.roundEndsAt ?? 0) <= Date.now() &&
    submission.cid !== undefined &&
    !isGymContest(submission.cid)
  );
}

/** Verdicts given without running the code, so Codeforces reports 0 ms and 0 KB for them. */
const NOT_RUN = /COMPILATION_ERROR|SKIPPED|REJECTED/;

/** True when the time and memory of a judged submission are those of a run. */
export function hasRunFacts({ doneAt, verdict, ms, kb }: LiveSubmission): boolean {
  return !!doneAt && !NOT_RUN.test(verdict) && (!!ms || !!kb);
}
