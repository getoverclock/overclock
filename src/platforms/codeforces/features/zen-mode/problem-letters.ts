import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

/** The user's state on one problem of the contest; `unknown` while their submissions are not known. */
export type LetterState = 'solved' | 'tried' | 'untouched' | 'unknown';

/** One chip of the Zen bar: a problem of the current contest. */
export interface ProblemLetter {
  readonly index: string;
  readonly name: string;
  readonly href: string;
  readonly state: LetterState;
  readonly current: boolean;
}

/**
 * The chips for the contest of `problem`, from `problems` (index and name, in any order) and the user's `progress`.
 * Empty when the list does not hold the current problem, so a wrong list is never shown.
 */
export function problemLetters(
  problem: ProblemRoute,
  problems: readonly { readonly index: string; readonly name: string }[],
  progress: readonly ProblemProgress[] | null,
): ProblemLetter[] {
  if (!problems.some((candidate) => candidate.index === problem.index)) return [];
  const byKey = new Map(progress?.map((entry) => [entry.key, entry]));
  return [...problems]
    .sort((a, b) => a.index.localeCompare(b.index, undefined, { numeric: true }))
    .map(({ index, name }) => {
      const entry = byKey.get(`${problem.contestId}${index}`);
      return {
        index,
        name,
        href:
          problem.kind === 'problemset'
            ? `/problemset/problem/${problem.contestId}/${index}`
            : `${problem.basePath}/problem/${index}`,
        state: entry?.solvedAt ? 'solved' : entry ? 'tried' : progress ? 'untouched' : 'unknown',
        current: index === problem.index,
      };
    });
}
