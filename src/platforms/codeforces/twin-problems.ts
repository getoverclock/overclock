import type { ContestInfoById, ProblemsetProblem } from './api/queries';
import type { ProblemProgress } from './submission-summary';

type NamedProblem = Pick<ProblemProgress, 'key' | 'contestId' | 'name'>;

/** The rounds that start in the same second as another one: Div. 1 and Div. 2 share problems, each under its own number. */
function roundsWithTwin(contests: ContestInfoById | null): ReadonlyMap<number, number> {
  const roundsAt = Map.groupBy(Object.entries(contests ?? {}), ([, [, start]]) => start);
  return new Map(
    [...roundsAt].flatMap(([start, rounds]) =>
      start > 0 && rounds.length > 1 ? rounds.map(([id]) => [Number(id), start] as const) : [],
    ),
  );
}

/**
 * Finds what a person did on a problem, also under the number that the other round of a pair gives it. Two numbers are
 * one problem only when their rounds start in the same second and the names are equal; a name that a round has twice
 * tells nothing. A solve counts before a try, and the problem's own number before the other one. Without `contests`
 * only the own number counts.
 */
export function progressFinder(
  progress: readonly ProblemProgress[],
  problemset: readonly ProblemsetProblem[] | null,
  contests: ContestInfoById | null,
): (problem: NamedProblem) => ProblemProgress | undefined {
  const byKey = new Map(progress.map((problem) => [problem.key, problem]));
  const startOf = roundsWithTwin(contests);
  const sharedId = ({ contestId, name }: NamedProblem): string | null => {
    const start = startOf.get(contestId ?? 0);
    return start !== undefined && name ? `${start}|${name}` : null;
  };
  const keyOfName = new Map<string, string>();
  const isNameTwice = new Set<string>();
  for (const problem of [...(problemset ?? []), ...progress]) {
    const id = sharedId(problem);
    if (id === null) continue;
    const nameHere = `${problem.contestId}|${problem.name}`;
    const known = keyOfName.get(nameHere);
    if (known !== undefined && known !== problem.key) isNameTwice.add(id);
    keyOfName.set(nameHere, problem.key);
  }
  const byShared = new Map<string, ProblemProgress>();
  for (const problem of progress) {
    const id = sharedId(problem);
    if (id === null || isNameTwice.has(id)) continue;
    const known = byShared.get(id);
    if (!known || (!known.solvedAt && problem.solvedAt)) byShared.set(id, problem);
  }
  return (problem) => {
    const own = byKey.get(problem.key);
    if (own?.solvedAt) return own;
    const id = sharedId(problem);
    const shared = id === null ? undefined : byShared.get(id);
    return shared?.solvedAt ? shared : (own ?? shared);
  };
}
