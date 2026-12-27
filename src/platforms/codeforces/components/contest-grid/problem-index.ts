import { cachedMany, type CacheResult, updateCached } from '@/core/storage/cache';
import { FRESH_MS, getProblemset, peekProblemset, type ProblemsetProblem } from '@/platforms/codeforces/api/queries';

import type { GridProblem } from './model';

/** The problemset cut into runs of contest ids, so a page reads the two or three it needs and not 2.3 MB. */
const CONTESTS_PER_SHELF = 100;

type StoredProblem = readonly [contestId: number, index: string, name: string, rating: number];

interface Shelf {
  /** When the problemset it was cut from was loaded, in milliseconds. */
  readonly at: number;
  readonly problems: readonly StoredProblem[];
}

const shelfOf = (contestId: number): number => Math.floor(contestId / CONTESTS_PER_SHELF);
const shelfKey = (shelf: number): string => `gridProblems:${String(shelf)}`;

export type ProblemsByContest = ReadonlyMap<number, readonly GridProblem[]>;

export interface ProblemIndex {
  readonly at: number;
  readonly problems: ProblemsByContest;
}

function byContest(problems: Iterable<StoredProblem>): ProblemsByContest {
  const lists = new Map<number, GridProblem[]>();
  for (const [contestId, index, name, rating] of problems) {
    const list = lists.get(contestId);
    if (list) list.push({ index, name, rating });
    else lists.set(contestId, [{ index, name, rating }]);
  }
  return lists;
}

/** The stored problems around these contests; `null` unless every part is stored. Nothing is asked for. */
export async function peekProblemIndex(contestIds: readonly number[]): Promise<ProblemIndex | null> {
  const keys = [...new Set(contestIds.map(shelfOf))].map(shelfKey);
  if (keys.length === 0) return null;
  // With no age limit and a load that brings nothing, this only reads what is stored.
  const shelves = await cachedMany<Shelf>(keys, Infinity, () => Promise.resolve([]));
  if (shelves.size < keys.length) return null;
  return {
    at: Math.min(...[...shelves.values()].map(({ at }) => at)),
    problems: byContest([...shelves.values()].flatMap(({ problems }) => problems)),
  };
}

/**
 * The stored problems of these contests, also when only the whole problemset is stored; the index cut from it is then
 * kept for the next visit. `null` when neither is stored. Nothing is asked for.
 */
export async function storedProblemIndex(contestIds: readonly number[]): Promise<ProblemIndex | null> {
  const index = await peekProblemIndex(contestIds);
  if (index) return index;
  const problemset = await peekProblemset();
  return problemset && storeProblemIndex(contestIds, problemset);
}

export const isProblemIndexFresh = ({ at }: ProblemIndex): boolean => Date.now() - at < FRESH_MS.problemset;

/** Reads the problemset, which may ask Codeforces for it, and stores the index of it for the next visit. */
export async function loadProblemIndex(contestIds: readonly number[]): Promise<ProblemIndex> {
  return storeProblemIndex(contestIds, await getProblemset());
}

async function storeProblemIndex(
  contestIds: readonly number[],
  { value, at }: CacheResult<readonly ProblemsetProblem[]>,
): Promise<ProblemIndex> {
  // A contest newer than the problemset still needs its part, or the next visit would read the problemset again.
  const shelves = new Map<number, StoredProblem[]>(contestIds.map((id) => [shelfOf(id), []]));
  for (const { contestId, index, name, rating } of value) {
    const shelf = shelves.get(shelfOf(contestId));
    if (shelf) shelf.push([contestId, index, name, rating]);
    else shelves.set(shelfOf(contestId), [[contestId, index, name, rating]]);
  }
  const partOf = new Map([...shelves].map(([shelf, problems]) => [shelfKey(shelf), { at, problems }]));
  await updateCached<Shelf>([...partOf.keys()], (key) => partOf.get(key) ?? { at, problems: [] }).catch(
    () => undefined,
  );
  const parts = [...new Set(contestIds.map(shelfOf))];
  return { at, problems: byContest(parts.flatMap((shelf) => shelves.get(shelf) ?? [])) };
}
