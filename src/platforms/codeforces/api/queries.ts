import { OutsideTextError } from '@/core/features/error-log';
import {
  ageCached,
  cached,
  cachedMany,
  type CacheResult,
  cacheStorageKey,
  peekCache,
  type StillMissing,
} from '@/core/storage/cache';

import { readCodeforcesPage } from '../page-read';
import type { ContestListRoute } from '../page-routes';
import type { FriendCards } from '../people/friend-cards';
import type { PracticeLog } from '../practice/practice-log';
import { type RecentPost, recentPostsOf } from '../recent-activity';
import { isGymContest, type SubmissionSummary } from '../submission-summary';
import { type ApiParams, callApi as sendApiCall, type CallOptions } from './client';
import { ratingHistoryCacheKey, userInfoCacheKey } from './stored-person';
import { type StoredSummary, summaryOf, toStoredSummary, withNewSubmissions } from './stored-summary';
import type { ApiMethod, ApiMethods, Contest, RatingChange, Submission, User } from './types';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const USER_INFO_URL_BASE = 'https://codeforces.com/api/user.info?handles=';
const USER_INFO_URL_LIMIT = 6000;

/** How long an answer is served without asking Codeforces again. */
export const FRESH_MS = {
  userSummary: 5 * MINUTE_MS,
  problemset: 12 * HOUR_MS,
  contestInfo: 24 * HOUR_MS,
  recentPosts: 2 * MINUTE_MS,
} as const;

export interface CacheOptions {
  /** Skip the cache and load fresh data. */
  readonly force?: boolean;
}

/** A problem from `problemset.problems`, flattened with its solve count. */
export interface ProblemsetProblem {
  readonly key: string;
  readonly contestId: number;
  readonly index: string;
  readonly name: string;
  readonly rating: number;
  readonly tags: readonly string[];
  readonly solvedCount: number;
}

/** Compact contest metadata: `[durationSeconds, startTimeSeconds, name, isFinished]`. */
export type ContestInfo = readonly [durationSeconds: number, startTimeSeconds: number, name: string, isFinished: 0 | 1];

/** Contest metadata for every non-gym contest, by contest id. */
export type ContestInfoById = Readonly<Record<number, ContestInfo>>;

/**
 * What is known of a contest's problem list. Codeforces gives no exact list to an extension any more: its standings
 * method wants a signed request for a gym, and answers with the whole ranklist (7 to 14 MB) for a round.
 */
export interface ContestProblems {
  /** As the contest's own page wrote it, or '' when no page of it was open. */
  readonly name: string;
  /** In contest order. */
  readonly problems: readonly {
    readonly index: string;
    readonly name: string;
    readonly rating: number;
    readonly tags: readonly string[];
  }[];
  /** Read from the contest's own page, so no problem is missing. Else some can be. */
  readonly isWhole: boolean;
  /** When Codeforces was last asked for the submissions the list comes from, in milliseconds; 0 for never. */
  readonly askedAtMs: number;
  /** Codeforces refused the last request. The other fields hold what was known before it. */
  readonly refused?: true;
}

/**
 * Accepted and tried counts per problem index from a contest's official standings, with the number of official
 * contestants under `_n`. Cached in this shape.
 */
export type OfficialTotals = Readonly<Record<string, readonly [accepted: number, tried: number] | number>>;

const userSummaryCacheKey = (handle: string): string => `user3:${handle.toLowerCase()}`;
const contestProblemsCacheKey = (contestId: number): string => `contestList:${String(contestId)}`;
const practiceSnapshotCacheKey = (handle: string): string => `practice2:${handle.toLowerCase()}`;
const PROBLEMSET_CACHE_KEY = 'problemset';
const CONTEST_INFO_CACHE_KEY = 'contests';
const GYM_INFO_CACHE_KEY = 'gyms';
const officialTotalsCacheKey = (route: ContestListRoute): string => `official:${route.kind}:${route.contestId}`;

/** What a page on the screen asks for, unless the caller says otherwise. */
const callApi = <M extends ApiMethod>(
  method: M,
  params: ApiParams = {},
  options?: Partial<CallOptions>,
): Promise<ApiMethods[M]> => sendApiCall(method, params, { askedBy: 'view', ...options });

export interface SummaryOptions extends CacheOptions {
  /** Read the whole history again, not only what is new since the last read. */
  readonly full?: boolean;
}

/**
 * A user's submission summary, cached for 5 minutes. After that only the newest submissions are read, 50 at a time,
 * and the whole history on the first read and once in 7 days.
 */
export async function getUserSummary(
  handle: string,
  { force = false, full = false }: SummaryOptions = {},
): Promise<CacheResult<SubmissionSummary>> {
  const key = userSummaryCacheKey(handle);
  const load = async (beforeSend?: StillMissing): Promise<StoredSummary> => {
    const stored = full ? null : await peekCache<StoredSummary>(key);
    const read = (from: number, count: number) => callApi('user.status', { handle, from, count }, { beforeSend });
    const updated = stored && (await withNewSubmissions(stored.value, read, Date.now()));
    return updated ?? toStoredSummary(await callApi('user.status', { handle }, { beforeSend }), Date.now());
  };
  const result = await cached(key, FRESH_MS.userSummary, load, { force: force || full });
  return { ...result, value: summaryOf(result.value) };
}

/** A user's public account details, cached for 6 hours. */
export async function getUserInfo(handle: string, options: CacheOptions = {}): Promise<CacheResult<User | null>> {
  return cached(
    userInfoCacheKey(handle),
    6 * HOUR_MS,
    async (beforeSend) => (await callApi('user.info', { handles: handle }, { beforeSend }))[0] ?? null,
    options,
  );
}

/** A user's public account details for the user card, cached for 24 hours under the same entry as {@link getUserInfo}. */
export function getUserCardInfo(handle: string): Promise<CacheResult<User | null>> {
  return cached(
    userInfoCacheKey(handle),
    24 * HOUR_MS,
    async (beforeSend) => (await callApi('user.info', { handles: handle }, { beforeSend }))[0] ?? null,
  );
}

const MAX_UNKNOWN_HANDLE_RETRIES = 3;

/** Splits handles into `user.info` requests whose URL stays under about 6,000 characters. */
export function userInfoBatches(handles: readonly string[]): string[][] {
  const batches: string[][] = [];
  let urlLength = Infinity;
  for (const handle of handles) {
    const added = encodeURIComponent(`;${handle}`).length;
    if (urlLength + added > USER_INFO_URL_LIMIT) {
      batches.push([]);
      urlLength = USER_INFO_URL_BASE.length;
    }
    batches.at(-1)?.push(handle);
    urlLength += added;
  }
  return batches;
}

/**
 * One `user.info` request for a batch of handles. Codeforces fails the whole batch for one renamed or deleted handle,
 * so that handle is dropped and the rest asked again, `maxUnknown` times at most. Answers are matched by handle, not
 * position. An aborted `signal` drops a request that still waits for its turn.
 */
export function getUsersInfo(
  batch: readonly string[],
  maxUnknown = MAX_UNKNOWN_HANDLE_RETRIES,
  options?: Partial<CallOptions>,
): Promise<readonly User[]> {
  // One that can be dropped is nothing another caller may wait for.
  if (options?.signal) return askForUsers(batch, maxUnknown, options);
  const share = (): void => void runningUserInfo.add(running);
  const waitsForTurn = options?.askedBy === 'background';
  const answer = askForUsers(
    batch,
    maxUnknown,
    waitsForTurn
      ? {
          ...options,
          // Before its turn it can wait for minutes, which a person must not.
          beforeSend: async () => {
            await options.beforeSend?.();
            share();
          },
        }
      : options,
  );
  const running = { handles: new Set(batch.map((handle) => handle.toLowerCase())), answer };
  if (!waitsForTurn) share();
  const forget = (): void => void runningUserInfo.delete(running);
  answer.then(forget, forget);
  return answer;
}

interface RunningUserInfo {
  /** Lower-case. */
  readonly handles: ReadonlySet<string>;
  readonly answer: Promise<readonly User[]>;
}

const runningUserInfo = new Set<RunningUserInfo>();

/** The `user.info` requests on their way in this tab, so that a second caller waits for one and asks for nobody twice. */
export const usersInfoOnTheWay = (): readonly RunningUserInfo[] => [...runningUserInfo];

async function askForUsers(
  batch: readonly string[],
  maxUnknown: number,
  options: Partial<CallOptions> | undefined,
): Promise<readonly User[]> {
  let asked = batch;
  for (let tries = 0; asked.length > 0; tries++) {
    try {
      return await callApi('user.info', { handles: asked.join(';') }, options);
    } catch (error) {
      const unknown = /User with handle (\S+) not found/i.exec(error instanceof Error ? error.message : '')?.[1];
      if (!unknown || tries >= maxUnknown) throw error;
      asked = asked.filter((handle) => handle.toLowerCase() !== unknown.toLowerCase());
    }
  }
  return [];
}

/** The year of the registration, or null when the answer has none. */
export function joinYearOf(user: User): number | null {
  const joined = user.registrationTimeSeconds;
  return joined ? new Date(joined * 1000).getUTCFullYear() : null;
}

export function realNameOf(user: User): string {
  return [user.firstName?.trim(), user.lastName?.trim()].filter((part) => part !== undefined && part !== '').join(' ');
}

/** What the ratings leaderboard adds to a handle. Stored in the cache, so the field names stay. */
export interface LeaderboardPerson {
  /** First and last name joined as given, '' for a user who gave neither. */
  readonly name: string;
  /** The year the person joined Codeforces; null when Codeforces does not say. */
  readonly joinYear: number | null;
  /** Both set when the person gave a city: a name that Codeforces has a rating list for. */
  readonly country?: string;
  readonly city?: string;
  /** The highest rating the person has had. */
  readonly peak?: number;
  /** The organization as the person wrote it. */
  readonly organization?: string;
}

const UNKNOWN_PERSON: LeaderboardPerson = { name: '', joinYear: null };

/**
 * What the rating lists show of each person, by handle, each kept for 7 days. The handles not in the cache are asked for together in one
 * `user.info` request, split only when one URL would pass about 6,000 characters.
 */
export async function getLeaderboardPeople(handles: readonly string[]): Promise<Map<string, LeaderboardPerson>> {
  // Entries under the older name `leaderboard:` have no peak and no organization, so nothing reads them any more.
  const keys = handles.map((handle) => `list-person:${handle.toLowerCase()}`);
  const handleOfKey = new Map(keys.map((key, i) => [key, handles[i] ?? '']));
  const people = await cachedMany(keys, 7 * DAY_MS, async (missing) => {
    const known = new Map<string, LeaderboardPerson>();
    for (const batch of userInfoBatches(missing.map((key) => handleOfKey.get(key) ?? ''))) {
      for (const user of await getUsersInfo(batch))
        known.set(user.handle.toLowerCase(), {
          name: realNameOf(user),
          joinYear: joinYearOf(user),
          ...(user.country && user.city ? { country: user.country, city: user.city } : {}),
          ...(user.maxRating === undefined ? {} : { peak: user.maxRating }),
          ...(user.organization?.trim() ? { organization: user.organization.trim() } : {}),
        });
    }
    return missing.map((key) => known.get((handleOfKey.get(key) ?? '').toLowerCase()) ?? UNKNOWN_PERSON);
  });
  return new Map(handles.map((handle, i) => [handle, people.get(keys[i] ?? '') ?? UNKNOWN_PERSON]));
}

/** A user's rating changes, cached for 30 minutes. */
export function getRatingHistory(
  handle: string,
  options: CacheOptions = {},
): Promise<CacheResult<readonly RatingChange[]>> {
  return cached(
    ratingHistoryCacheKey(handle),
    30 * MINUTE_MS,
    (beforeSend) => callApi('user.rating', { handle }, { beforeSend }),
    options,
  );
}

/** Every problem in the problemset, cached for 12 hours. */
export function getProblemset(options: CacheOptions = {}): Promise<CacheResult<readonly ProblemsetProblem[]>> {
  return cached(
    PROBLEMSET_CACHE_KEY,
    FRESH_MS.problemset,
    async (beforeSend) => {
      const { problems, problemStatistics } = await callApi('problemset.problems', {}, { beforeSend });
      const solvedCount = new Map(
        problemStatistics.map((stat) => [`${String(stat.contestId)}${stat.index}`, stat.solvedCount]),
      );
      return problems.flatMap((problem): ProblemsetProblem[] => {
        if (problem.contestId === undefined) return [];
        const key = `${problem.contestId.toString()}${problem.index}`;
        return [
          {
            key,
            contestId: problem.contestId,
            index: problem.index,
            name: problem.name,
            rating: problem.rating ?? 0,
            tags: problem.tags,
            solvedCount: solvedCount.get(key) ?? 0,
          },
        ];
      });
    },
    options,
  );
}

function contestInfoById(contests: readonly Contest[]): ContestInfoById {
  const byId: Record<number, ContestInfo> = {};
  for (const contest of contests) {
    byId[contest.id] = [
      contest.durationSeconds,
      contest.startTimeSeconds ?? 0,
      contest.name,
      contest.phase === 'FINISHED' ? 1 : 0,
    ];
  }
  return byId;
}

/** Metadata of every non-gym contest, cached for 24 hours. */
export function getContestInfo(options: CacheOptions = {}): Promise<CacheResult<ContestInfoById>> {
  return cached(
    CONTEST_INFO_CACHE_KEY,
    FRESH_MS.contestInfo,
    async (beforeSend) => {
      const contests = await callApi('contest.list', { gym: false }, { beforeSend });
      return contestInfoById(contests);
    },
    options,
  );
}

/** True when a change of the extension's storage brings a new contest list, from this tab or another one. */
export const isContestInfoChange = (changes: Readonly<Record<string, unknown>>, area: string): boolean =>
  area === 'local' && cacheStorageKey(CONTEST_INFO_CACHE_KEY) in changes;

interface GymCatalog {
  readonly byId: ContestInfoById;
  /** Gyms that were wanted and are not in the public list: private ones, mashups and gyms of a group. */
  readonly absent: readonly number[];
  readonly refused?: true;
}

const GYM_INFO_KEPT_MS = 7 * DAY_MS;

/**
 * Metadata of every public gym, for the gyms in `wanted`. The answer is about a megabyte, so it is kept for 7 days. A
 * gym it lacks makes one more request, a day later at the earliest: a private gym is in no list and is not asked for
 * again. Rejects when Codeforces does not answer and nothing is stored.
 */
export async function getGymInfo(wanted: readonly number[], options?: Partial<CallOptions>): Promise<ContestInfoById> {
  const stored = await peekCache<GymCatalog>(GYM_INFO_CACHE_KEY);
  if (stored) {
    const { byId, absent, refused } = stored.value;
    const age = Date.now() - stored.at;
    const isNewGymWanted = wanted.some((id) => !byId[id] && !absent.includes(id));
    if (age < DAY_MS || (age < GYM_INFO_KEPT_MS && !refused && !isNewGymWanted)) return byId;
  }
  const load = async (): Promise<GymCatalog> => {
    const absentIn = (byId: ContestInfoById): number[] =>
      [...new Set([...(stored?.value.absent ?? []), ...wanted])].filter((id) => !byId[id]);
    try {
      const byId = contestInfoById(await callApi('contest.list', { gym: true }, options));
      return { byId, absent: absentIn(byId) };
    } catch (error) {
      if (!(error instanceof OutsideTextError)) throw error;
      return { byId: stored?.value.byId ?? {}, absent: stored?.value.absent ?? [], refused: true };
    }
  };
  return (await cached(GYM_INFO_CACHE_KEY, GYM_INFO_KEPT_MS, load, { force: true })).value.byId;
}

/** The stored metadata of the public gyms, never loaded; empty when none is stored or no gym is among `contestIds`. */
export async function peekGymInfo(contestIds: readonly number[]): Promise<ContestInfoById> {
  if (!contestIds.some(isGymContest)) return {};
  return (await peekCache<GymCatalog>(GYM_INFO_CACHE_KEY))?.value.byId ?? {};
}

const CONTEST_PROBLEMS_KEPT_MS = 90 * DAY_MS;
const FOUND_PROBLEMS_FRESH_MS = 30 * DAY_MS;
/** About 300 KB before compression. Practice reaches every problem but the hardest within this many submissions. */
const SUBMISSIONS_FOR_LIST = 500;

const indexOrder = new Intl.Collator('en', { numeric: true });

/** True while a stored problem list is served without asking Codeforces again. */
export function isContestProblemsFresh(contest: ContestProblems): boolean {
  return contest.isWhole || Date.now() - contest.askedAtMs < (contest.refused ? DAY_MS : FOUND_PROBLEMS_FRESH_MS);
}

async function storedContestProblems(contestId: number): Promise<ContestProblems | undefined> {
  return (await peekContestProblems([contestId])).get(contestId);
}

async function findContestProblems(contestId: number, signal?: AbortSignal): Promise<ContestProblems> {
  let submissions: readonly Submission[] = [];
  let refused = false;
  try {
    submissions = await callApi(
      'contest.status',
      { contestId, from: 1, count: SUBMISSIONS_FOR_LIST },
      { askedBy: 'background', signal },
    );
  } catch (error) {
    // Only Codeforces' own words are a refusal. Any other error means no answer came.
    if (!(error instanceof OutsideTextError)) throw error;
    refused = true;
  }
  // Read after the answer: the person may have opened the contest meanwhile, and that list is better.
  const known = await storedContestProblems(contestId);
  if (known?.isWhole) return known;
  const problems = new Map((known?.problems ?? []).map((problem) => [problem.index, problem]));
  for (const { problem } of submissions) {
    const { index, name, rating = 0, tags } = problem;
    if (problem.contestId === contestId && !problems.has(index)) problems.set(index, { index, name, rating, tags });
  }
  return {
    name: known?.name ?? '',
    problems: [...problems.values()].toSorted((a, b) => indexOrder.compare(a.index, b.index)),
    isWhole: false,
    askedAtMs: Date.now(),
    ...(refused ? { refused } : {}),
  };
}

const storeContestProblems = (contestId: number, load: () => Promise<ContestProblems>): Promise<ContestProblems> =>
  cached(contestProblemsCacheKey(contestId), CONTEST_PROBLEMS_KEPT_MS, load, { force: true }).then(
    ({ value }) => value,
  );

/**
 * The problems of a finished round: the whole list when a page of the contest was open in the last 90 days, else those
 * that its newest submissions name, asked for once in 30 days. A refusal is kept for 24 hours. When Codeforces does not
 * answer, the older list is returned, or the promise rejects when there is none. Not for gyms.
 */
export async function getContestProblems(contestId: number, signal?: AbortSignal): Promise<ContestProblems> {
  const known = await storedContestProblems(contestId);
  if (known && isContestProblemsFresh(known)) return known;
  return storeContestProblems(contestId, () => findContestProblems(contestId, signal));
}

/**
 * Keeps what a page of a contest says about it, for 90 days: its name, and its problems when the page lists them. Writes
 * only what is new.
 */
export async function rememberContestPage({
  contestId,
  name,
  problems,
}: {
  readonly contestId: number;
  readonly name: string;
  readonly problems: readonly { readonly index: string; readonly name: string }[];
}): Promise<void> {
  const known = await storedContestProblems(contestId);
  const wordsOf = (list: typeof problems): string => list.map((problem) => `${problem.index} ${problem.name}`).join();
  const isListKnown = !problems.length || (known?.isWhole === true && wordsOf(known.problems) === wordsOf(problems));
  if ((isListKnown && (!name || known?.name === name)) || (!name && !problems.length)) return;
  const found = new Map((known?.problems ?? []).map((problem) => [problem.index, problem]));
  await storeContestProblems(contestId, () =>
    Promise.resolve({
      askedAtMs: known?.askedAtMs ?? 0,
      isWhole: problems.length > 0 || known?.isWhole === true,
      name: name || (known?.name ?? ''),
      problems: problems.length
        ? problems.map(({ index, name: title }) => {
            const { rating = 0, tags = [] } = found.get(index) ?? {};
            return { index, name: title, rating, tags };
          })
        : (known?.problems ?? []),
    }),
  );
}

// The bottom row of the official standings holds accepted and tried counts per problem, after system tests.
async function loadOfficialTotals(route: ContestListRoute): Promise<OfficialTotals> {
  const html = await readCodeforcesPage(
    `/${route.kind}/${route.contestId}/standings?showUnofficial=false`,
    'class="standingsStatisticsRow"',
    { askedBy: 'view' },
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const rows = [...doc.querySelectorAll('table.standings tr')];
  const statistics = rows.at(-1);
  if (!statistics?.matches('.standingsStatisticsRow')) throw new Error('no statistics row');
  const head = [...(rows[0]?.children ?? [])];
  const totals = [...statistics.children];
  const counts: Record<string, readonly [number, number]> = {};
  head.forEach((th, i) => {
    const index = th.querySelector('a[href*="/problem/"]')?.getAttribute('href')?.split('/').pop();
    const numbers = totals[i]?.querySelectorAll('span');
    if (index && numbers?.length) {
      counts[index] = [
        parseInt(numbers[0]?.textContent ?? '', 10) || 0,
        parseInt(numbers[1]?.textContent ?? '', 10) || 0,
      ];
    }
  });
  const pageNumbers = [...doc.querySelectorAll('.custom-links-pagination a, .pagination a')]
    .map((link) => /(\d+)\s*$/.exec(link.textContent)?.[1])
    .filter(Boolean)
    .map(Number);
  const contestants = pageNumbers.length ? Math.max(...pageNumbers) : rows.length - 2;
  if (Object.keys(counts).length < 1) throw new Error('no totals');
  return { ...counts, _n: contestants };
}

/** A contest's official totals, read from its standings page; cached for 30 days once it finished, else 1 minute. */
export function getOfficialTotals(route: ContestListRoute, finished: boolean): Promise<CacheResult<OfficialTotals>> {
  return cached(officialTotalsCacheKey(route), finished ? 30 * DAY_MS : MINUTE_MS, () => loadOfficialTotals(route));
}

/**
 * The cached submission summary of a user, without loading or checking its age. A reader has three cases to tell apart:
 * known, known but old (by `at`; say what it holds and read again), and `null`, which means not known, never "tried
 * nothing".
 */
export async function peekUserSummary(handle: string): Promise<CacheResult<SubmissionSummary> | null> {
  const stored = await peekCache<StoredSummary>(userSummaryCacheKey(handle));
  return stored && { ...stored, value: summaryOf(stored.value) };
}

/** No reader takes a summary this old as fresh: the problem page waits longest before it reads again, 10 minutes. */
const OLD_SUMMARY_MS = 10 * MINUTE_MS;

/**
 * Makes the next read of a user's summary ask Codeforces, because a submission was just sent. The summary stays
 * stored, marked old, so no page takes the user for one who solved nothing until the new one is there.
 */
export function forgetUserSummary(handle: string): Promise<void> {
  return ageCached(userSummaryCacheKey(handle), OLD_SUMMARY_MS);
}

/** The cached account details of a user, without loading or checking their age. */
export function peekUserInfo(handle: string): Promise<CacheResult<User | null> | null> {
  return peekCache(userInfoCacheKey(handle));
}

/** The cached rating changes of a user, without loading or checking their age. */
export function peekRatingHistory(handle: string): Promise<CacheResult<readonly RatingChange[]> | null> {
  return peekCache(ratingHistoryCacheKey(handle));
}

/** The cached problemset, without loading or checking its age. */
export function peekProblemset(): Promise<CacheResult<readonly ProblemsetProblem[]> | null> {
  return peekCache(PROBLEMSET_CACHE_KEY);
}

/** When something last happened on the posts of the newest 100 actions, cached for 2 minutes without any text. */
export function getRecentPosts(ownHandle: string): Promise<CacheResult<readonly RecentPost[]>> {
  return cached(`recentPosts:${ownHandle.toLowerCase()}`, FRESH_MS.recentPosts, async () =>
    recentPostsOf(await callApi('recentActions', { maxCount: 100 }), ownHandle),
  );
}

/** The cached contest metadata, without loading or checking its age. */
export function peekContestInfo(): Promise<CacheResult<ContestInfoById> | null> {
  return peekCache(CONTEST_INFO_CACHE_KEY);
}

/** The cached problem lists of these contests, in one storage read, without loading or checking their age. */
export async function peekContestProblems(contestIds: readonly number[]): Promise<Map<number, ContestProblems>> {
  const contestOfKey = new Map(contestIds.map((contestId) => [contestProblemsCacheKey(contestId), contestId]));
  // With no age limit and a load that brings nothing, this only reads what is stored.
  const stored = await cachedMany<ContestProblems>([...contestOfKey.keys()], Infinity, () => Promise.resolve([]));
  return new Map([...stored].map(([key, contest]) => [contestOfKey.get(key) ?? 0, contest]));
}

/** A contest's cached official totals, without loading or checking their age. */
export function peekOfficialTotals(route: ContestListRoute): Promise<CacheResult<OfficialTotals> | null> {
  return peekCache(officialTotalsCacheKey(route));
}

const PRACTICE_SNAPSHOT_KEPT_MS = 90 * DAY_MS;

/** The stored first draw of a user's practice log. */
export function peekPracticeSnapshot(handle: string): Promise<CacheResult<PracticeLog> | null> {
  return peekCache(practiceSnapshotCacheKey(handle));
}

/** Stores the first draw of a user's practice log for 90 days, in place of the one before. */
export async function storePracticeSnapshot(handle: string, snapshot: PracticeLog): Promise<void> {
  await cached(practiceSnapshotCacheKey(handle), PRACTICE_SNAPSHOT_KEPT_MS, () => Promise.resolve(snapshot), {
    force: true,
  });
}

const FRIEND_CARDS_KEPT_MS = 30 * DAY_MS;
const friendCardsCacheKey = (owner: string): string => `friendCards:${owner.toLowerCase()}`;

/** The stored cards of the friends of `owner`, without loading or checking their age. */
export function peekFriendCards(owner: string): Promise<CacheResult<FriendCards> | null> {
  return peekCache(friendCardsCacheKey(owner));
}

/** Stores the cards of the friends of `owner` for 30 days, in place of the ones before. */
export async function storeFriendCards(owner: string, cards: FriendCards): Promise<void> {
  await cached(friendCardsCacheKey(owner), FRIEND_CARDS_KEPT_MS, () => Promise.resolve(cards), { force: true });
}
