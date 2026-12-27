import { browser } from 'wxt/browser';

import { isStoredAbility, type StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import {
  type ContestInfoById,
  getContestInfo,
  getProblemset,
  getUserCardInfo,
  peekContestInfo,
  peekContestProblems,
  peekProblemset,
  peekRatingHistory,
  peekUserSummary,
  type ProblemsetProblem,
} from '@/platforms/codeforces/api/queries';
import type { RatingChange, User } from '@/platforms/codeforces/api/types';
import type { StoredOrganizations } from '@/platforms/codeforces/people/people-store';
import { oldTimerKey, STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import type { SubmissionSummary } from '@/platforms/codeforces/submission-summary';

import type { PagePerson } from './page-person';

/** The person whose page is open and what their profile already stored about them. */
export interface CardPerson extends PagePerson {
  readonly summary: SubmissionSummary | null;
  readonly ratingChanges: readonly RatingChange[] | null;
}

/** What the problem card reads about the signed-in user and one problem, all from local data. */
export interface ProblemCardData {
  readonly problem: ProblemsetProblem | undefined;
  /** The same problem in the stored list of its contest, which knows no count of solvers. */
  readonly listed?: Pick<ProblemsetProblem, 'name' | 'rating' | 'tags'> | undefined;
  readonly summary: SubmissionSummary | null;
  /** `null` on the signed-in user's own pages and on pages of nobody. */
  readonly person: CardPerson | null;
  readonly ability: StoredAbility | null;
  readonly hasNote: boolean;
  readonly timer: { readonly spent: number; readonly done: boolean; readonly solvedIn: number } | undefined;
}

/** What the contest card reads, all from data other features already cached. */
export interface ContestCardData {
  readonly contests: ContestInfoById | null;
  readonly myRatingChanges: readonly RatingChange[] | null;
  readonly summary: SubmissionSummary | null;
  readonly person: CardPerson | null;
}

/** A user with the Ratings page of their organization, when the stored organization index knows it. */
export interface UserCardData extends User {
  readonly organizationHref?: string;
}

let problemsetLoad: Promise<ReadonlyMap<string, ProblemsetProblem>> | null = null;
let storedProblems: Promise<ReadonlyMap<string, ProblemsetProblem> | null> | null = null;
let contestsLoad: Promise<ContestInfoById> | null = null;
const userLoads = new Map<string, Promise<UserCardData | null>>();

const byKey = (problems: readonly ProblemsetProblem[]): ReadonlyMap<string, ProblemsetProblem> =>
  new Map(problems.map((problem) => [problem.key, problem]));

/** The problem as the problemset tells it. Rejects when Codeforces does not answer and nothing is stored. */
export async function loadProblem(key: string): Promise<ProblemsetProblem | undefined> {
  problemsetLoad ??= getProblemset().then(({ value }) => {
    const problems = byKey(value);
    storedProblems = Promise.resolve(problems);
    return problems;
  });
  const load = problemsetLoad;
  load.catch(() => {
    if (problemsetLoad === load) problemsetLoad = null;
  });
  return (await load).get(key);
}

/** The problem in the stored problemset, however old: its card must not wait for a newer one. */
export async function storedProblem(key: string): Promise<ProblemsetProblem | undefined> {
  const read = (storedProblems ??= peekProblemset().then((stored) => stored && byKey(stored.value)));
  const problems = await read;
  // Another card or another tab may store it later.
  if (!problems && storedProblems === read) storedProblems = null;
  return problems?.get(key);
}

async function storedSummary(handle: string): Promise<SubmissionSummary | null> {
  if (!handle) return null;
  return (await peekUserSummary(handle))?.value ?? null;
}

async function loadPerson(person: PagePerson | null): Promise<CardPerson | null> {
  if (!person?.onProfile) return person && { ...person, summary: null, ratingChanges: null };
  const [summary, ratings] = await Promise.all([storedSummary(person.handle), peekRatingHistory(person.handle)]);
  return { ...person, summary, ratingChanges: ratings?.value ?? null };
}

/** What the storage knows for the card of a problem, without the problemset: that one is large and may need a call. */
export async function loadProblemCardData(
  key: string,
  contestId: number,
  handle: string,
  pageOf: PagePerson | null,
): Promise<Omit<ProblemCardData, 'problem'>> {
  const timerKey = STORAGE_KEYS.timer(key, handle);
  const keys = [STORAGE_KEYS.note(key), timerKey, oldTimerKey(key)];
  if (handle) keys.push(STORAGE_KEYS.ability(handle));
  const [lists, summary, person, local] = await Promise.all([
    peekContestProblems([contestId]),
    storedSummary(handle),
    loadPerson(pageOf),
    browser.storage.local.get<Record<string, unknown>>(keys),
  ]);
  const note = local[STORAGE_KEYS.note(key)] as { readonly text?: string } | undefined;
  const ability = handle ? local[STORAGE_KEYS.ability(handle)] : null;
  return {
    listed: lists.get(contestId)?.problems.find(({ index }) => `${String(contestId)}${index}` === key),
    summary,
    person,
    ability: isStoredAbility(ability) ? ability : null,
    hasNote: !!note?.text?.trim(),
    timer: (local[timerKey] ?? local[oldTimerKey(key)]) as ProblemCardData['timer'],
  };
}

/** The list of all contests. Rejects when Codeforces does not answer and nothing is stored. */
export function loadContests(): Promise<ContestInfoById> {
  contestsLoad ??= getContestInfo().then(({ value }) => value);
  const load = contestsLoad;
  load.catch(() => {
    if (contestsLoad === load) contestsLoad = null;
  });
  return load;
}

/** What the storage knows for a contest card. */
export async function loadContestCardData(handle: string, pageOf: PagePerson | null): Promise<ContestCardData> {
  const [contests, ratings, summary, person] = await Promise.all([
    peekContestInfo(),
    handle ? peekRatingHistory(handle) : null,
    storedSummary(handle),
    loadPerson(pageOf),
  ]);
  return { contests: contests?.value ?? null, myRatingChanges: ratings?.value ?? null, summary, person };
}

/** The Ratings page of the organization a profile names; the index holds every spelling as Codeforces writes it. */
async function organizationHref(name: string): Promise<string | null> {
  const key = STORAGE_KEYS.organizationIndex;
  const stored = (await browser.storage.local.get<Record<string, StoredOrganizations | undefined>>(key))[key];
  const found = stored?.organizations.find(([, spelling]) => spelling === name.trim());
  return found ? `/ratings/organization/${found[0]}` : null;
}

async function readUserCard(handle: string): Promise<UserCardData | null> {
  const { value: user } = await getUserCardInfo(handle);
  const href = user?.organization?.trim() ? await organizationHref(user.organization).catch(() => null) : null;
  return user && href ? { ...user, organizationHref: href } : user;
}

/**
 * Loads a handle's account with one `user.info` request through the cache and the rate-limited API queue. Hovers on
 * the same handle share one load, and a finished load stays for the rest of the page.
 */
export function loadUserCardData(handle: string): Promise<UserCardData | null> {
  const id = handle.toLowerCase();
  let load = userLoads.get(id);
  if (!load) {
    load = readUserCard(handle);
    load.catch(() => userLoads.delete(id));
    userLoads.set(id, load);
  }
  return load;
}
