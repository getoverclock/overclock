import type { PreparedModel } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

import { halfChanceRating, pickPracticeProblems } from './practice-section';
import { topicsFewestFirst } from './topics-section';

const progress = (key: string, rating: number, tags: string[], solvedAt = 1): ProblemProgress => ({
  key,
  contestId: 1,
  index: 'A',
  name: key,
  rating,
  tags,
  problemsetName: undefined,
  solvedAt,
  tries: 1,
  triesBeforeAc: 1,
  lastAt: 1,
  contestSolve: false,
  lastVerdict: 'OK',
});

const problem = (key: string, contestId: number, rating: number, tags: string[]): ProblemsetProblem => ({
  key,
  contestId,
  index: 'A',
  name: key,
  rating,
  tags,
  solvedCount: 1000,
});

describe('topicsFewestFirst', () => {
  const band = [1400, 1700] as const;
  const greedy = Array.from({ length: 29 }, (_, i) => progress(`${i}A`, 1500, ['greedy']));

  it('compares topics only from 30 solves near the level on', () => {
    expect(topicsFewestFirst(greedy, band)).toBeNull();
    expect(topicsFewestFirst([...greedy, progress('90A', 1500, ['dp'], 0)], band)).toBeNull();
    expect(topicsFewestFirst([...greedy, progress('90A', 2500, ['dp'])], band)).toBeNull();
  });

  it('lists the trained topics with the fewest solves first, without rare ones', () => {
    const topics = topicsFewestFirst([...greedy, progress('90A', 1600, ['dp', 'games'])], band) ?? [];
    expect(topics.at(-1)).toEqual({ tag: 'greedy', solved: 29 });
    expect(topics.at(-2)).toEqual({ tag: 'dp', solved: 1 });
    expect(topics.map(({ tag }) => tag)).not.toContain('games');
  });
});

describe('halfChanceRating', () => {
  const now = Date.now() / 1000;
  const model = (m: number, v: number, contests = 5): Parameters<typeof halfChanceRating>[0] => ({
    ability: { m, v, tl: now },
    traj: Array.from({ length: contests }, () => ({}) as PreparedModel['traj'][number]),
  });

  it('names a problem rating that exists, and nothing while the level is not known or above every problem', () => {
    expect((halfChanceRating(model(1500, 80 ** 2)) ?? 0) % 100).toBe(0);
    expect(halfChanceRating(model(1500, 80 ** 2, 2))).toBeNull();
    expect(halfChanceRating(model(1500, 300 ** 2))).toBeNull();
    expect(halfChanceRating(model(4200, 80 ** 2))).toBeNull();
  });
});

describe('pickPracticeProblems', () => {
  const solvedOnly =
    (...keys: string[]) =>
    ({ key }: ProblemsetProblem): ProblemProgress | undefined =>
      keys.includes(key) ? progress(key, 1500, []) : undefined;

  it('picks unsolved problems in the band, the same way for the same seed', () => {
    const problemset = [
      problem('10A', 10, 1500, ['dp']),
      problem('11A', 11, 1600, ['math']),
      problem('12A', 12, 1900, ['dp']),
      problem('13A', 13, 1500, ['*special']),
      problem('14A', 14, 1500, ['greedy']),
    ];
    const picks = pickPracticeProblems(problemset, solvedOnly('14A'), [1500, 1700], ['dp'], 7);
    expect(picks.map((pick) => pick.problem.key).toSorted()).toEqual(['10A', '11A']);
    expect(picks.find((pick) => pick.problem.key === '10A')?.hits).toEqual(['dp']);
    expect(pickPracticeProblems(problemset, solvedOnly(), [1500, 1700], ['dp'], 7)).toEqual(
      pickPracticeProblems(problemset, solvedOnly(), [1500, 1700], ['dp'], 7),
    );
  });
});
