import { peekContestProblems } from '@/platforms/codeforces/api/queries';
import { siblingLabel } from '@/platforms/codeforces/components/contest-grid/contest-grid';
import {
  attemptsOf,
  type GridCell,
  type GridContest,
  gridRow,
  type GridSources,
  rolesOf,
  siblingsOf,
} from '@/platforms/codeforces/components/contest-grid/model';
import { storedProblemIndex } from '@/platforms/codeforces/components/contest-grid/problem-index';
import type { SubmissionSummary } from '@/platforms/codeforces/submission-summary';

/** The problems of one past contest that the user took part in or practiced. */
export interface OwnProblems {
  readonly cells: readonly GridCell[];
  readonly solved: number;
  /** False when the contest may have more problems than `cells` holds. */
  readonly isWhole: boolean;
}

/**
 * The problems of the contests that the user has a submission in, with the states of the Grid. Everything comes from
 * what is stored. Without the whole list of a contest only the problems the user tried are told: the others would look
 * like all that is left.
 */
export async function ownProblems(
  summary: SubmissionSummary,
  contests: readonly GridContest[],
): Promise<ReadonlyMap<number, OwnProblems>> {
  const submittedTo = new Set(summary.log.map(([contestId]) => contestId));
  const touched = contests.filter(({ id }) => submittedTo.has(id));
  if (!touched.length) return new Map();
  const ids = contests.map(({ id }) => id);
  const [index, exact] = await Promise.all([storedProblemIndex(ids), peekContestProblems(touched.map(({ id }) => id))]);
  const siblings = siblingsOf(contests, siblingLabel);
  const roles = rolesOf(summary, []);
  const sources: GridSources = {
    problemset: index?.problems ?? null,
    exact,
    unanswered: new Set(),
    attempts: attemptsOf(summary, ids),
    roles,
  };
  const own = new Map<number, OwnProblems>();
  for (const contest of touched) {
    const { cells, list, solved } = gridRow(contest, siblings.get(contest.id) ?? [], sources);
    const isWhole = list === 'complete';
    const known = isWhole ? cells : cells.filter(({ state }) => state !== 'untried');
    // A submission that did not compile is not a try, as in My practice.
    const isTouched = roles.tookPart.has(contest.id) || cells.some(({ did, state }) => did && state !== 'untried');
    if (isTouched && known.length) own.set(contest.id, { cells: known, solved, isWhole });
  }
  return own;
}
