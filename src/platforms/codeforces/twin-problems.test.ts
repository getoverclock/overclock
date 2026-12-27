import type { ContestInfoById, ProblemsetProblem } from './api/queries';
import type { ProblemProgress } from './submission-summary';
import { progressFinder } from './twin-problems';

const CONTESTS: ContestInfoById = {
  1817: [7200, 1000, 'Round 869 (Div. 1)', 1],
  1818: [7200, 1000, 'Round 869 (Div. 2)', 1],
  1900: [7200, 2000, 'Round 900 (Div. 2)', 1],
};

const did = (contestId: number, index: string, name: string, solvedAt: number): ProblemProgress =>
  ({ key: `${contestId}${index}`, contestId, index, name, solvedAt }) as ProblemProgress;
const listed = (contestId: number, index: string, name: string): ProblemsetProblem =>
  ({ key: `${contestId}${index}`, contestId, index, name }) as ProblemsetProblem;

describe('progressFinder', () => {
  it('finds a solve under the number of the other round of the pair', () => {
    const find = progressFinder([did(1818, 'D', 'Fish Graph', 5)], null, CONTESTS);
    expect(find(listed(1817, 'B', 'Fish Graph'))?.key).toBe('1818D');
  });

  it('takes a solve over a try, and the own number over the other one', () => {
    const tried = did(1817, 'B', 'Fish Graph', 0);
    const solved = did(1818, 'D', 'Fish Graph', 5);
    expect(progressFinder([tried, solved], null, CONTESTS)(tried)).toBe(solved);
    const both = did(1817, 'B', 'Fish Graph', 9);
    expect(progressFinder([both, solved], null, CONTESTS)(both)).toBe(both);
  });

  it('matches no equal name of a round that is not of the pair', () => {
    const find = progressFinder([did(1900, 'A', 'Fish Graph', 5)], null, CONTESTS);
    expect(find(listed(1817, 'B', 'Fish Graph'))).toBeUndefined();
  });

  it('matches no other name of the pair, and no name that a round has twice', () => {
    const progress = [did(1818, 'D', 'Fish Graph', 5)];
    expect(progressFinder(progress, null, CONTESTS)(listed(1817, 'C', 'Other'))).toBeUndefined();
    const list = [listed(1817, 'B', 'Fish Graph'), listed(1817, 'C', 'Fish Graph')];
    expect(progressFinder(progress, list, CONTESTS)(listed(1817, 'B', 'Fish Graph'))).toBeUndefined();
  });

  it('knows only the own number without the contest list', () => {
    const solved = did(1818, 'D', 'Fish Graph', 5);
    const find = progressFinder([solved], null, null);
    expect(find(solved)).toBe(solved);
    expect(find(listed(1817, 'B', 'Fish Graph'))).toBeUndefined();
  });
});
