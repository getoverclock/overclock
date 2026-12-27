import type { Submission } from './api/types';
import { isGymContest, problemKey, summarizeSubmissions } from './submission-summary';

function submission(overrides: Partial<Submission> & { id: number; creationTimeSeconds: number }): Submission {
  return {
    problem: { contestId: 1932, index: 'C', name: 'LR-remainders', rating: 1400, tags: ['math'] },
    author: { members: [{ handle: 'alice' }], participantType: 'PRACTICE', ghost: false },
    programmingLanguage: 'GNU G++20 13.2',
    verdict: 'OK',
    passedTestCount: 10,
    timeConsumedMillis: 15,
    memoryConsumedBytes: 0,
    ...overrides,
  };
}

describe('problemKey', () => {
  it('joins the contest or problemset with the index', () => {
    expect(problemKey({ contestId: 1932, index: 'C' })).toBe('1932C');
    expect(problemKey({ problemsetName: 'acmsguru', index: '100' })).toBe('acmsguru100');
  });
});

describe('isGymContest', () => {
  it('treats ids from 100000 as gym contests', () => {
    expect(isGymContest(99_999)).toBe(false);
    expect(isGymContest(100_000)).toBe(true);
  });
});

describe('summarizeSubmissions', () => {
  const summary = summarizeSubmissions([
    submission({ id: 3, creationTimeSeconds: 300 }),
    submission({ id: 1, creationTimeSeconds: 100, verdict: 'WRONG_ANSWER' }),
    submission({
      id: 2,
      creationTimeSeconds: 200,
      relativeTimeSeconds: 900,
      verdict: 'TIME_LIMIT_EXCEEDED',
      author: { members: [{ handle: 'alice' }], participantType: 'CONTESTANT', ghost: false },
    }),
    submission({ id: 4, creationTimeSeconds: 400, problem: { contestId: 100_500, index: 'A', name: 'Gym', tags: [] } }),
  ]);

  it('counts tries in time order, before and after the first accept', () => {
    const progress = summary.problems.find((p) => p.key === '1932C');
    expect(progress).toMatchObject({
      tries: 3,
      triesBeforeAc: 3,
      solvedAt: 300,
      lastVerdict: 'OK',
      contestSolve: false,
    });
  });

  it('counts verdicts and languages', () => {
    expect(summary.verdicts).toEqual({ OK: 2, WRONG_ANSWER: 1, TIME_LIMIT_EXCEEDED: 1 });
    expect(summary.languages).toEqual({ 'GNU G++20 13.2': 4 });
    expect(summary.totalSubmissions).toBe(4);
  });

  it('marks contest attempts and keeps gym submissions out of the log', () => {
    expect(summary.attemptedInContest).toEqual({ '1932C': true });
    expect(summary.log.map((entry) => entry[3])).toEqual([100, 200, 300]);
    expect(summary.log[1]).toEqual([1932, 'C', 'TIME_LIMIT_EXCEEDED', 200, 900, 'C', 10, 1400, 0]);
  });

  it('keeps gym submissions, and only those, in their own log', () => {
    expect(summary.gymLog.map((entry) => [entry[0], entry[1], entry[3]])).toEqual([[100_500, 'A', 400]]);
  });
});
