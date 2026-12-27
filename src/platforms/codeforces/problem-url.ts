import type { Problem } from './api/types';
import { isGymContest } from './submission-summary';

/** The page of a problem: named problemsets, gym problems and regular problemset problems. */
export function problemUrl(problem: Pick<Problem, 'contestId' | 'problemsetName' | 'index'>): string {
  if (problem.problemsetName) return `/problemsets/${problem.problemsetName}/problem/99999/${problem.index}`;
  const contestId = problem.contestId ?? 0;
  if (isGymContest(contestId)) return `/gym/${contestId.toString()}/problem/${problem.index}`;
  return `/problemset/problem/${contestId.toString()}/${problem.index}`;
}
