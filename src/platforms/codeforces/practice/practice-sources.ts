/**
 * Reads what the My practice view shows and keeps it current: the stored snapshot for the first frame, then the
 * submissions, the contests and the problemset, then the gyms and the problem lists that are still missing. Every request goes to
 * the public API without cookies.
 */
import { browser } from 'wxt/browser';

import type { CacheResult } from '@/core/storage/cache';

import { peekSavedStates } from '../api/favourites';
import {
  type ContestInfoById,
  type ContestProblems,
  FRESH_MS,
  getContestInfo,
  getContestProblems,
  getGymInfo,
  getProblemset,
  getUserSummary,
  isContestProblemsFresh,
  peekContestInfo,
  peekContestProblems,
  peekGymInfo,
  peekPracticeSnapshot,
  peekProblemset,
  peekUserSummary,
  type ProblemsetProblem,
  storePracticeSnapshot,
} from '../api/queries';
import { readSavedNotes } from '../notes/saved-notes';
import { STORAGE_KEYS } from '../storage-keys';
import { isGymContest, type SubmissionSummary } from '../submission-summary';
import { claimValuesWithoutHandle } from '../values-without-handle';
import { readPracticeChoices } from './practice-choices';
import {
  buildPracticeLog,
  contestsWithoutList,
  localKeys,
  type PracticeInput,
  type PracticeLog,
  practiceSnapshot,
  type PracticeTimer,
  runsOfLog,
} from './practice-log';

const MAX_LIST_CALLS_PER_OPENING = 20;

const FILTERS = ['all', 'contests', 'problems'] as const;

/** Where the view drew its parts last time, in pixels, so the next page that starts at it can paint them at once. */
export interface PracticeFrame {
  /** The bottom of the site bar, and of the band under it that rows scroll behind. */
  readonly top: number;
  readonly band: number;
  /** The view had no site bar above it and drew a bar of its own. */
  readonly coversWindow: boolean;
  /** The strip of the last 4 weeks was shown. */
  readonly strip: boolean;
  /** Heights of the boxes beside the log: Left open, then Notes and Saved. 0 for none. */
  readonly open: number;
  readonly links: number;
  /** The cards of days that start in the first window: the top from the top of the log column, and the height. */
  readonly cards?: readonly (readonly [top: number, height: number])[] | undefined;
  /** The tops of the head lines of those days. */
  readonly heads?: readonly number[] | undefined;
}

/** How the view opens. The "Left open" filter is never stored. */
export interface PracticeUi {
  readonly filter: (typeof FILTERS)[number];
  readonly frame?: PracticeFrame | undefined;
}

export interface PracticeStatus {
  /** When the submissions in the log were read from Codeforces, in milliseconds; `null` when none are known. */
  readonly loadedAt: number | null;
  /** A reload of the submissions failed and stored ones are shown. */
  readonly stale: boolean;
  /** Why the submissions could not be read, when none are stored. The log then holds local notes and timers only. */
  readonly error: string | null;
}

export interface PracticeLoadOptions {
  /** The user's Reload: reads the submissions again even when they are younger than 5 minutes. */
  readonly force?: boolean;
  /** Reads the whole history again, not only the submissions that are new. */
  readonly full?: boolean;
  /** Abort it when the view closes or loads again: nothing is requested or reported after that. */
  readonly signal: AbortSignal;
  /** Called after each step with the whole log. Items keep their `id`, so the view can patch by it. */
  readonly onChange: (log: PracticeLog, status: PracticeStatus) => void;
}

export interface PracticeLoad {
  /** Asks for the missing problem lists of rows that scrolled into view, after the ones already waiting. */
  readonly showContests: (contestIds: readonly number[]) => void;
  /** Settles when submissions, contests and the problemset are in. Never rejects: failures are in the status. */
  readonly loaded: Promise<void>;
}

/** The stored first draw of the log, for the first frame; `null` when there is none. */
export async function readPracticeSnapshot(handle: string): Promise<CacheResult<PracticeLog> | null> {
  return handle ? peekPracticeSnapshot(handle) : null;
}

export async function readPracticeUi(): Promise<PracticeUi> {
  const stored = await browser.storage.local.get<Record<string, Partial<PracticeUi> | undefined>>(
    STORAGE_KEYS.practiceUi,
  );
  const { filter, frame } = stored[STORAGE_KEYS.practiceUi] ?? {};
  return { filter: FILTERS.find((known) => known === filter) ?? 'all', frame };
}

export async function storePracticeUi(ui: PracticeUi): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.practiceUi]: ui });
}

/** The timers of `handle`, by problem. */
async function readTimers(handle: string): Promise<Map<string, PracticeTimer>> {
  const [prefix = '', suffix = ''] = STORAGE_KEYS.timer(' ', handle).split(' ');
  await claimValuesWithoutHandle(handle);
  const isOwn = (key: string): boolean => key.startsWith(prefix) && key.endsWith(suffix);
  // Chrome before 130 cannot list keys, so there the whole area is read.
  const keys = 'getKeys' in browser.storage.local ? (await browser.storage.local.getKeys()).filter(isOwn) : null;
  const stored = await browser.storage.local.get<Record<string, PracticeTimer | undefined>>(keys);
  return new Map(
    Object.entries(stored).flatMap(([key, timer]) =>
      isOwn(key) && typeof timer?.spent === 'number'
        ? [[key.slice(prefix.length, -suffix.length), timer] as const]
        : [],
    ),
  );
}

type LocalWork = Pick<PracticeInput, 'notes' | 'notesNotReviewed' | 'timers' | 'retries'>;

async function readLocalWork(handle: string): Promise<LocalWork> {
  const [{ notes, reviews }, timers, choices] = await Promise.all([
    readSavedNotes(),
    readTimers(handle),
    readPracticeChoices(),
  ]);
  return {
    notes: notes.map(({ key, name, t }) => ({ key, name, savedAtMs: t })),
    notesNotReviewed: notes.filter(({ key }) => !reviews[key]).length,
    timers,
    retries: new Map(Object.entries(choices).flatMap(([key, { at, retryOn }]) => (retryOn ? [[key, at]] : []))),
  };
}

/** Every contest with a submission or a problem of the log that has none. */
function mentionedContests(summary: SubmissionSummary, localWork: LocalWork): number[] {
  const ofKeys = localKeys(localWork).map((key) => Number.parseInt(key, 10));
  const submitted = [...summary.log, ...summary.gymLog].map(([contestId]) => contestId);
  return [...new Set([...submitted, ...ofKeys.filter((contestId) => contestId > 0)])];
}

/** How soon the contest catalog is read again when a round of the user's changed since. */
const CHANGING_CONTESTS_FRESH_MS = 10 * 60_000;
/** Judging takes hours at most. A round that stays unfinished for longer is not waited for. */
const LONGEST_JUDGING_MS = 2 * 24 * 3_600_000;

/** True when the user sent something to a round that is newer than the stored catalog, or was not judged in it yet. */
function isCatalogBehind({ value, at }: CacheResult<ContestInfoById>, summary: SubmissionSummary): boolean {
  return summary.log.some(([contestId, , , sentAt]) => {
    const info = value[contestId];
    if (!info) return sentAt * 1000 > at;
    const [lengthSeconds, startAt, , isFinished] = info;
    const sinceEnd = Date.now() - (startAt + lengthSeconds) * 1000;
    return !isFinished && sinceEnd > 0 && sinceEnd < LONGEST_JUDGING_MS;
  });
}

function untilVisible(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const settled = new AbortController();
    const check = (): void => {
      if (document.hidden && !signal.aborted) return;
      settled.abort();
      resolve();
    };
    document.addEventListener('visibilitychange', check, { signal: settled.signal });
    signal.addEventListener('abort', check, { signal: settled.signal });
    check();
  });
}

const isOlderThan = (result: CacheResult<unknown> | null, freshMs: number): boolean =>
  !result || Date.now() - result.at >= freshMs;

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : 'Codeforces did not answer.');

/** A reload is not a new opening, so pressing Reload does not raise the number of background calls. */
let listCallsThisOpening = 0;

/** Loads the practice log of a user, or of the notes and the signed-out timers of the browser when `handle` is empty. */
export function loadPracticeLog(
  handle: string,
  { force = false, full = false, signal, onChange }: PracticeLoadOptions,
): PracticeLoad {
  if (!force) listCallsThisOpening = 0;
  const isClosed = (): boolean => signal.aborted;
  const shownContests = new Set<number>();
  let wakeUp = (): void => undefined;
  signal.addEventListener('abort', () => {
    wakeUp();
  });

  let summary: CacheResult<SubmissionSummary> | null = null;
  let contests: CacheResult<ContestInfoById> | null = null;
  let problemset: CacheResult<readonly ProblemsetProblem[]> | null = null;
  let localWork: LocalWork = { notes: [], notesNotReviewed: 0, timers: new Map(), retries: new Map() };
  let contestProblems = new Map<number, ContestProblems>();
  let gyms: ContestInfoById = {};
  let mentionedGyms: readonly number[] = [];
  let saved: ReadonlyMap<string, boolean> = new Map();
  let log: PracticeLog | null = null;

  const useSummary = async (result: CacheResult<SubmissionSummary>): Promise<void> => {
    const contestIds = mentionedContests(result.value, localWork);
    mentionedGyms = contestIds.filter(isGymContest);
    [contestProblems, saved, gyms] = await Promise.all([
      peekContestProblems(contestIds),
      peekSavedStates(handle, contestIds),
      peekGymInfo(contestIds),
    ]);
    summary = result;
  };

  const publish = async (error: string | null = null): Promise<PracticeLog | null> => {
    if (isClosed()) return null;
    log = buildPracticeLog({
      summary: summary?.value ?? null,
      contests: contests?.value ?? null,
      contestsReadAtMs: contests?.at,
      gyms,
      problemset: problemset?.value ?? null,
      contestProblems,
      saved,
      ...localWork,
      nowMs: Date.now(),
    });
    onChange(log, { loadedAt: summary?.at ?? null, stale: summary?.stale === true, error });
    if (summary) await storePracticeSnapshot(handle, practiceSnapshot(log));
    return log;
  };

  const load = async (): Promise<void> => {
    const [work, storedSummary, storedContests, storedProblemset] = await Promise.all([
      readLocalWork(handle),
      handle ? peekUserSummary(handle) : null,
      peekContestInfo(),
      peekProblemset(),
    ]);
    [localWork, contests, problemset] = [work, storedContests, storedProblemset];
    if (storedSummary) await useSummary(storedSummary);
    let shown = storedSummary || !handle ? await publish() : null;
    if (isClosed()) return;

    if (handle && (force || isOlderThan(storedSummary, FRESH_MS.userSummary))) {
      try {
        await useSummary(await getUserSummary(handle, { force, full }));
      } catch (error) {
        await publish(reasonOf(error));
        return;
      }
      shown = await publish();
    }
    if (isClosed() || !shown || shown.days.length === 0) return;

    const isBehind = summary !== null && contests !== null && isCatalogBehind(contests, summary.value);
    const freshMs = isBehind ? CHANGING_CONTESTS_FRESH_MS : FRESH_MS.contestInfo;
    if (handle && isOlderThan(contests, freshMs)) {
      contests = await getContestInfo({ force: true }).catch(() => storedContests);
      await publish();
      if (isClosed()) return;
    }
    if (isOlderThan(problemset, FRESH_MS.problemset)) {
      problemset = await getProblemset().catch(() => storedProblemset);
      await publish();
    }
  };

  const nextListToAsk = (): number | undefined => {
    if (!log) return undefined;
    const missing = new Set(
      runsOfLog(log)
        .filter((run) => !run.listComplete)
        .map((run) => run.contestId),
    );
    return [
      ...contestsWithoutList(log, Date.now()),
      ...[...shownContests].filter((contestId) => missing.has(contestId)),
    ].find((contestId) => {
      // The submissions of a gym are not public in every gym, and those of a running round name only its first problems.
      if (contests?.value[contestId]?.[3] !== 1) return false;
      const known = contestProblems.get(contestId);
      return !known || !isContestProblemsFresh(known);
    });
  };

  const isAllowedToCall = async (): Promise<boolean> => {
    await untilVisible(signal);
    return !isClosed();
  };

  const nameGyms = async (): Promise<void> => {
    if (mentionedGyms.every((contestId) => gyms[contestId]) || !(await isAllowedToCall())) return;
    gyms = await getGymInfo(mentionedGyms, { askedBy: 'background', signal }).catch(() => gyms);
    await publish();
  };

  const fillLists = async (): Promise<void> => {
    while (!isClosed() && listCallsThisOpening < MAX_LIST_CALLS_PER_OPENING) {
      const contestId = nextListToAsk();
      if (contestId === undefined) {
        await new Promise<void>((resolve) => {
          wakeUp = resolve;
        });
        continue;
      }
      if (!(await isAllowedToCall())) return;
      listCallsThisOpening++;
      const answer = await getContestProblems(contestId, signal).catch(() => null);
      // No answer at all: Codeforces is busy, so the rest waits for the next opening.
      if (!answer || !isContestProblemsFresh(answer)) return;
      contestProblems.set(contestId, answer);
      await publish();
    }
  };

  const loaded = load()
    .catch(async (error: unknown) => {
      // The browser's storage failed. A view that shows nothing yet must hear why instead of waiting for good.
      if (!log) await publish(reasonOf(error));
    })
    .catch(() => undefined);
  if (handle)
    void loaded
      .then(nameGyms)
      .then(fillLists)
      .catch(() => undefined);

  return {
    loaded,
    showContests: (contestIds) => {
      for (const contestId of contestIds) shownContests.add(contestId);
      wakeUp();
    },
  };
}
