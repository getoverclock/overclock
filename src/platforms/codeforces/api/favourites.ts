import { browser } from 'wxt/browser';

import { OutsideTextError } from '@/core/features/error-log';
import { cachedMany, cacheStorageKey, peekCache, updateCached } from '@/core/storage/cache';

import { pageCsrfToken } from '../components/user-handle/friend-request';
import { rememberContestOfPage } from '../contest-page-facts';
import { parseProblemRoute, type ProblemRoute } from '../page-routes';
import { fetchNow, inBackground } from '../request-pace';

const DAY_MS = 24 * 3_600_000;

/** A request exactly as Codeforces' own script sends it when a favourite star is clicked. */
export interface FavouriteRequest {
  readonly url: string;
  readonly init: RequestInit & { readonly body: string; readonly headers: Record<string, string> };
}

/** A problem's favourite star on a Codeforces list page. */
export interface NativeStar {
  readonly contestId: number;
  readonly index: string;
  /** Codeforces' own problem id, which its favourites request needs and a problem page does not carry. */
  readonly entityId: string;
  readonly saved: boolean;
}

/** What is known about one problem in the user's favourites; a `null` part has not been read yet. */
export interface KnownFavourite {
  readonly entityId: string | null;
  readonly saved: boolean | null;
}

/** How a read of a contest's problem list ended: `skipped` when the cache or the daily limit made it unnecessary. */
export type FavouriteRead = 'read' | 'skipped' | 'failed';

/** Codeforces' problem ids of one contest by problem index. They never change. */
type EntityIds = Readonly<Record<string, string>>;

/** One user's saved states of one contest. */
interface SavedStates {
  /** When the contest page was last asked for, answered or not. */
  readonly askedAt: number;
  readonly byIndex: Readonly<Record<string, SavedState>>;
}

interface SavedState {
  readonly saved: boolean;
  readonly at: number;
  /** A request for this state left, and no answer came back to say whether Codeforces has it. */
  readonly unconfirmed?: true;
}

type ContestProblem = Pick<ProblemRoute, 'contestId' | 'index' | 'basePath'>;

const NO_STATES: SavedStates = { askedAt: 0, byIndex: {} };

const idsCacheKey = (contestId: number): string => `favouriteIds:${String(contestId)}`;
const statesCacheKey = (handle: string, contestId: number): string =>
  `favourites:${handle.toLowerCase()}:${String(contestId)}`;

/** The star image of a problem as {@link NativeStar}, from the problem link of its row; `null` for any other star. */
export function readNativeStar(image: Element): NativeStar | null {
  const entityId = image.getAttribute('data-entityId');
  const href = image.closest('tr')?.querySelector('td.id a[href]')?.getAttribute('href');
  if (image.getAttribute('data-type') !== 'PROBLEM' || !entityId || !href) return null;
  const route = parseProblemRoute(new URL(href, 'https://codeforces.com').pathname);
  if (!route) return null;
  return {
    contestId: route.contestId,
    index: route.index,
    entityId,
    saved: image.classList.contains('remove-favourite'),
  };
}

/** Every problem star of a Codeforces list page. */
export function readNativeStars(page: ParentNode): NativeStar[] {
  return [...page.querySelectorAll('img.toggle-favourite')].flatMap((image) => readNativeStar(image) ?? []);
}

/**
 * Codeforces' own save or remove request: the script beside each star posts `entityId`, `type` and `isFavourite` to
 * `/data/favourite`, and the page's jQuery setup adds `csrf_token`, the `X-Csrf-Token` header and a random `rv`.
 */
export function buildFavouriteRequest(entityId: string, save: boolean, csrfToken: string): FavouriteRequest {
  const body = new URLSearchParams({ entityId, type: 'PROBLEM', isFavourite: String(save), csrf_token: csrfToken });
  return {
    url: `/data/favourite?rv=${Math.random().toString(36).slice(2, 11)}`,
    init: {
      method: 'POST',
      credentials: 'include',
      // The person may leave the page right after the click.
      keepalive: true,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Csrf-Token': csrfToken,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
    },
  };
}

/**
 * Saves a problem to the signed-in user's Codeforces favourites, or removes it. Runs only from a click of the user.
 * Rejects with Codeforces' reason, or a plain one, when Codeforces does not confirm.
 */
export async function sendFavourite(entityId: string, save: boolean): Promise<void> {
  const csrf = pageCsrfToken();
  if (!csrf) throw new Error('Sign in to Codeforces again.');
  const request = buildFavouriteRequest(entityId, save, csrf);
  const response = await fetchNow(request.url, { ...request.init, signal: AbortSignal.timeout(30_000) }).catch(
    () => null,
  );
  if (!response) throw new Error('Could not reach Codeforces. Try again.');
  if (!response.ok) throw new Error('Codeforces refused the change.');
  const result = (await response.json().catch(() => null)) as { success?: string; message?: string } | null;
  if (result?.success !== 'true') throw new OutsideTextError(result?.message ?? 'Codeforces refused the change.');
}

/** What the cache knows about a problem. A state older than a day is still returned, until the next read replaces it. */
export async function peekFavourite(handle: string, problem: ContestProblem): Promise<KnownFavourite> {
  const [ids, states] = await Promise.all([
    peekCache<EntityIds>(idsCacheKey(problem.contestId)),
    peekCache<SavedStates>(statesCacheKey(handle, problem.contestId)),
  ]);
  return {
    entityId: ids?.value[problem.index] ?? null,
    saved: states?.value.byIndex[problem.index]?.saved ?? null,
  };
}

/** The saved states the cache knows of these contests, by problem key. One storage read, no request. */
export async function peekSavedStates(
  handle: string,
  contestIds: readonly number[],
): Promise<ReadonlyMap<string, boolean>> {
  const contestOfKey = new Map(contestIds.map((contestId) => [statesCacheKey(handle, contestId), contestId]));
  // With no age limit and a load that brings nothing, this only reads what is stored.
  const states = await cachedMany<SavedStates>([...contestOfKey.keys()], Infinity, () => Promise.resolve([]));
  return new Map(
    [...states].flatMap(([key, { byIndex }]) =>
      Object.entries(byIndex).map(([index, { saved }]) => [`${String(contestOfKey.get(key))}${index}`, saved] as const),
    ),
  );
}

/** Calls `listener` whenever the cache learns something about the contest of `problem`, in any tab. */
export function onFavouritesLearned(handle: string, problem: ContestProblem, listener: () => void): void {
  const keys = [idsCacheKey(problem.contestId), statesCacheKey(handle, problem.contestId)].map(cacheStorageKey);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && keys.some((key) => key in changes)) listener();
  });
}

/**
 * Stores stars seen at `seenAt`, those of a whole page with one read and one write. A state learned later than that
 * stays, so a slow page never undoes a click.
 */
export async function rememberFavourites(handle: string, stars: readonly NativeStar[], seenAt: number): Promise<void> {
  if (!stars.length) return;
  const byContest = new Map<number, NativeStar[]>();
  for (const star of stars) byContest.set(star.contestId, [...(byContest.get(star.contestId) ?? []), star]);
  const idsOf = new Map([...byContest].map(([id, ofContest]) => [idsCacheKey(id), ofContest]));
  const statesOf = new Map([...byContest].map(([id, ofContest]) => [statesCacheKey(handle, id), ofContest]));
  await updateCached<EntityIds | SavedStates>([...idsOf.keys(), ...statesOf.keys()], (key, value) => {
    const named = idsOf.get(key);
    if (named) return { ...(value as EntityIds), ...Object.fromEntries(named.map((s) => [s.index, s.entityId])) };
    const states = (value as SavedStates | undefined) ?? NO_STATES;
    const newer = (statesOf.get(key) ?? []).filter((star) => (states.byIndex[star.index]?.at ?? 0) <= seenAt);
    return {
      ...states,
      byIndex: {
        ...states.byIndex,
        ...Object.fromEntries(newer.map((star) => [star.index, { saved: star.saved, at: seenAt }])),
      },
    };
  });
}

/**
 * Notes that a request for `saved` is about to leave. When its answer never comes back, because the person left the
 * page, the next visit shows this state and reads the contest page once to check it, whatever the daily limit says.
 */
export async function expectFavourite(handle: string, problem: ContestProblem, saved: boolean): Promise<void> {
  await updateStates(handle, problem.contestId, (states) => ({
    ...states,
    byIndex: { ...states.byIndex, [problem.index]: { saved, at: 0, unconfirmed: true } },
  }));
}

const updateStates = (handle: string, contestId: number, change: (states: SavedStates) => SavedStates): Promise<void> =>
  updateCached<SavedStates>([statesCacheKey(handle, contestId)], (_key, states = NO_STATES) => change(states));

/**
 * Reads the ids and saved states of a whole contest from its problem list, with one request, when the cache does not
 * know this problem or its state is a day old. The time is stored before the request and under a lock, so many tabs
 * of one contest, a failed answer or a closed tab never lead to a second request on the same day. While the contest
 * runs, a cached state is good enough at any age. A read that a click of the user needs (`clicked`) skips the daily
 * limit; the lock still lets one read run at a time, and the second then finds the answer of the first.
 */
export async function refreshContestFavourites(
  handle: string,
  problem: ContestProblem,
  { contestRunning = false, clicked = false }: { readonly contestRunning?: boolean; readonly clicked?: boolean } = {},
): Promise<FavouriteRead> {
  const isKnownWellEnough = async (): Promise<boolean> => {
    const now = Date.now();
    const known = await peekFavourite(handle, problem);
    const states = (await peekCache<SavedStates>(statesCacheKey(handle, problem.contestId)))?.value ?? NO_STATES;
    const state = states.byIndex[problem.index];
    const isKnown = known.entityId !== null && known.saved !== null;
    if (isKnown && (clicked || contestRunning || now - (state?.at ?? 0) < DAY_MS)) return true;
    return !clicked && ((now - states.askedAt < DAY_MS && !state?.unconfirmed) || !navigator.onLine);
  };
  const refresh = async (): Promise<FavouriteRead> => {
    if (await isKnownWellEnough()) return 'skipped';
    const now = Date.now();
    await updateStates(handle, problem.contestId, (stored) => {
      const { [problem.index]: mine, ...others } = stored.byIndex;
      return {
        askedAt: now,
        byIndex: mine ? { ...others, [problem.index]: { saved: mine.saved, at: mine.at } } : others,
      };
    });
    const html = await fetchNow(problem.basePath, { credentials: 'include', signal: AbortSignal.timeout(30_000) })
      .then((response) => (response.ok ? response.text() : null))
      .catch(() => null);
    if (html === null) return 'failed';
    const page = new DOMParser().parseFromString(html, 'text/html');
    await rememberFavourites(handle, readNativeStars(page), now);
    await rememberContestOfPage(page, problem.basePath);
    return 'read';
  };
  const alone = (): Promise<FavouriteRead> => {
    const locks = (navigator as { locks?: LockManager | null }).locks;
    return locks ? locks.request(`overclock-favourites:${String(problem.contestId)}`, refresh) : refresh();
  };
  if (clicked) return alone();
  // The turn comes before the lock, so a click never waits for a read that nobody asked for.
  return (await isKnownWellEnough()) ? 'skipped' : inBackground(alone);
}
