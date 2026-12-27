import type { CacheResult } from '@/core/storage/cache';
import {
  type ContestProblems,
  FRESH_MS,
  getContestProblems,
  getUserSummary,
  isContestProblemsFresh,
  peekContestInfo,
  peekContestProblems,
  peekRatingHistory,
  peekUserSummary,
} from '@/platforms/codeforces/api/queries';
import { parseContestName, type ParsedContestName } from '@/platforms/codeforces/contest-name';
import type { SubmissionSummary } from '@/platforms/codeforces/submission-summary';

import {
  attemptsOf,
  type GridContest,
  type GridSources,
  needsExactList,
  rolesOf,
  type Sibling,
  type Siblings,
  siblingsOf,
} from './model';
import { isProblemIndexFresh, loadProblemIndex, peekProblemIndex, type ProblemIndex } from './problem-index';

const MAX_LIST_CALLS_PER_VISIT = 20;
const LIST_CALLS_LOCK = 'overclock-contest-lists';

export interface GridData {
  readonly sources: GridSources;
  readonly siblings: Siblings;
  /** `known` also for a stored copy that is old, and for nobody signed in: only the other two mean "not known". */
  readonly submissions: 'known' | 'loading' | 'failed';
  /** When the submissions that show were loaded, if the last try to read newer ones failed; else `null`. */
  readonly oldSince: number | null;
  /** The problem list did not load and has no stored copy. */
  readonly problemsFailed: boolean;
}

export interface GridLoad {
  /** Says whether the rows of these contests are on screen. Only those ask for the lists the problemset misses. */
  readonly showContests: (contestIds: readonly number[], onScreen: boolean) => void;
  /** Asks again for what did not load. */
  readonly retry: () => void;
}

function untilTabShows(signal: AbortSignal): Promise<void> {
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

/** Runs `work` while no other tab asks for a list; a browser without locks counts on the queue of its tab. */
async function aloneInAllTabs(work: () => Promise<void>): Promise<void> {
  const locks = (navigator as { locks?: LockManager | null }).locks;
  await (locks ? locks.request(LIST_CALLS_LOCK, work) : work());
}

/** The contests that start with the first or the last row and stand on the page before or after this one. */
async function siblingsOffPage(
  contests: readonly GridContest[],
  label: (name: ParsedContestName) => string,
): Promise<Map<number, Sibling[]>> {
  const found = new Map<number, Sibling[]>();
  const catalog = Object.entries((await peekContestInfo())?.value ?? {});
  const onPage = new Set(contests.map(({ id }) => id));
  for (const edge of [contests[0], contests.at(-1)]) {
    const start = catalog.find(([id]) => Number(id) === edge?.id)?.[1][1];
    if (!edge || !start) continue;
    const together = catalog.filter(([id, info]) => info[1] === start && !onPage.has(Number(id)));
    if (together.length)
      found.set(
        edge.id,
        together.map(([id, info]) => ({ id: Number(id), label: label(parseContestName(info[2])) })),
      );
  }
  return found;
}

/**
 * Reads what the grid shows and keeps it current: first what is stored, then the problemset and the submissions when
 * their stored copies are old, then the lists of the contests on screen that the problemset misses. `onChange` gets
 * the whole state after each step.
 */
export function loadGridData(
  contests: readonly GridContest[],
  handle: string,
  label: (name: ParsedContestName) => string,
  { signal, onChange }: { readonly signal: AbortSignal; readonly onChange: (data: GridData) => void },
): GridLoad {
  let ids = contests.map(({ id }) => id);
  let siblings = siblingsOf(contests, label);
  let index: ProblemIndex | null = null;
  let summary: CacheResult<SubmissionSummary> | null = null;
  let submissions: GridData['submissions'] = handle ? 'loading' : 'known';
  let submissionsFailedAt = -Infinity;
  let loadedAt = 0;
  let isOld = false;
  let ratedIn: readonly number[] = [];
  let attempts: GridSources['attempts'] = handle ? null : attemptsOf(null, ids);
  let roles = rolesOf(null, []);
  let exact = new Map<number, ContestProblems>();
  let problemsFailed = false;
  const unanswered = new Set<number>();
  const onScreen = new Set<number>();
  let wakeUp = (): void => undefined;

  const sources = (): GridSources => ({ problemset: index?.problems ?? null, exact, unanswered, attempts, roles });
  const publish = (): void => {
    if (!signal.aborted)
      onChange({
        sources: sources(),
        siblings,
        submissions,
        oldSince: isOld ? loadedAt : null,
        problemsFailed,
      });
  };
  const useSummary = (loaded: CacheResult<SubmissionSummary>): void => {
    summary = loaded;
    loadedAt = loaded.at;
    submissions = 'known';
    attempts = attemptsOf(loaded.value, ids);
    roles = rolesOf(loaded.value, ratedIn);
  };

  const refreshIndex = async (): Promise<void> => {
    if (index && isProblemIndexFresh(index)) return;
    try {
      index = await loadProblemIndex(ids);
      problemsFailed = false;
    } catch {
      problemsFailed = !index;
    }
    publish();
  };

  const refreshSummary = async (): Promise<void> => {
    if (!handle || (summary && Date.now() - summary.at < FRESH_MS.userSummary)) return;
    try {
      const loaded = await getUserSummary(handle);
      isOld = loaded.stale === true;
      if (isOld) submissionsFailedAt = Date.now();
      if (loaded.at !== summary?.at) useSummary(loaded);
    } catch {
      submissionsFailedAt = Date.now();
      if (summary) isOld = true;
      else submissions = 'failed';
    }
    publish();
  };

  /** A problem solved in another tab shows here on return: from the stored copy, or from Codeforces when that is old. */
  const refreshOnReturn = async (): Promise<void> => {
    if (document.hidden || submissions === 'loading' || !handle) return;
    const stored = await peekUserSummary(handle);
    if (stored && stored.at > (summary?.at ?? 0)) {
      isOld = false;
      useSummary(stored);
      publish();
    } else if (summary) {
      // A submission sent since then made the stored copy old, or it is gone. What the page shows stays until the answer.
      summary = { ...summary, at: stored?.at ?? 0 };
    }
    if (Date.now() - submissionsFailedAt >= FRESH_MS.userSummary) await refreshSummary();
  };

  const load = async (): Promise<void> => {
    const [storedIndex, storedLists, storedSummary, storedRatings] = await Promise.all([
      peekProblemIndex(ids),
      peekContestProblems(ids),
      handle ? peekUserSummary(handle) : null,
      handle ? peekRatingHistory(handle) : null,
    ]);
    index = storedIndex;
    exact = storedLists;
    ratedIn = storedRatings?.value.map(({ contestId }) => contestId) ?? [];
    if (storedSummary) useSummary(storedSummary);
    publish();
    const outside = await siblingsOffPage(contests, label);
    if (signal.aborted) return;
    if (outside.size) {
      siblings = new Map([...siblings].map(([id, own]) => [id, [...own, ...(outside.get(id) ?? [])]]));
      ids = [...ids, ...[...outside.values()].flat().map(({ id }) => id)];
      index = index && (await peekProblemIndex(ids));
      if (storedSummary) useSummary(storedSummary);
      publish();
    }
    await Promise.all([refreshIndex(), refreshSummary()]);
  };

  const nextToAsk = (): number | undefined =>
    index
      ? [...onScreen].find((id) => {
          if (unanswered.has(id) || !needsExactList(id, siblings.get(id) ?? [], sources())) return false;
          const known = exact.get(id);
          return !known || !isContestProblemsFresh(known);
        })
      : undefined;

  /** False when Codeforces gave no answer: the rest waits for the next visit. */
  const ask = async (contestId: number): Promise<boolean> => {
    let answered = false;
    await aloneInAllTabs(async () => {
      const stored = (await peekContestProblems([contestId])).get(contestId);
      const isKnown = stored !== undefined && isContestProblemsFresh(stored);
      const answer = isKnown ? stored : await getContestProblems(contestId, signal).catch(() => null);
      if (signal.aborted || !answer || !isContestProblemsFresh(answer)) return;
      answered = true;
      exact = new Map(exact).set(contestId, answer);
      publish();
    });
    return answered;
  };

  const fillLists = async (): Promise<void> => {
    let calls = 0;
    let answers = true;
    while (answers && calls < MAX_LIST_CALLS_PER_VISIT) {
      const contestId = nextToAsk();
      if (contestId === undefined) {
        await new Promise<void>((resolve) => {
          wakeUp = resolve;
        });
      } else {
        await untilTabShows(signal);
        // The row may have left the screen while the tab was hidden.
        if (!signal.aborted && onScreen.has(contestId)) {
          calls++;
          answers = await ask(contestId);
        }
      }
      if (signal.aborted) return;
    }
    for (const id of ids) unanswered.add(id);
    publish();
  };

  signal.addEventListener('abort', () => {
    wakeUp();
  });
  const onReturn = (): void => void refreshOnReturn().catch(() => undefined);
  document.addEventListener('visibilitychange', onReturn, { signal });
  window.addEventListener(
    'pageshow',
    ({ persisted }) => {
      if (persisted) onReturn();
    },
    { signal },
  );
  void load()
    .catch(() => {
      problemsFailed = !index;
      if (submissions === 'loading') submissions = 'failed';
      publish();
    })
    .then(fillLists)
    .catch(() => undefined);

  return {
    retry: () => {
      problemsFailed = false;
      if (submissions === 'failed') submissions = 'loading';
      publish();
      void Promise.all([refreshIndex(), refreshSummary()]).then(() => {
        wakeUp();
      });
    },
    showContests: (contestIds, isOnScreen) => {
      for (const id of contestIds) {
        if (isOnScreen) onScreen.add(id);
        else onScreen.delete(id);
      }
      wakeUp();
    },
  };
}
