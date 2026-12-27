import { describe, expect, it } from 'vitest';

import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

import { problemLetters } from './problem-letters';

const progress = (key: string, solvedAt: number): ProblemProgress => ({
  key,
  contestId: Number(/^\d+/.exec(key)?.[0]),
  index: key.replace(/^\d+/, ''),
  name: '',
  rating: 0,
  tags: [],
  problemsetName: undefined,
  solvedAt,
  tries: 1,
  triesBeforeAc: 1,
  lastAt: 0,
  contestSolve: false,
  lastVerdict: solvedAt ? 'OK' : 'WRONG_ANSWER',
});

const problems = [
  { index: 'C', name: 'Third' },
  { index: 'A', name: 'First' },
  { index: 'B2', name: 'Hard' },
  { index: 'B1', name: 'Easy' },
];

describe('problem letters in the Zen bar', () => {
  it('lists the contest in index order with solved, tried and untouched, and marks the current problem', () => {
    const route = parseProblemRoute('/contest/2294/problem/B1')!;
    const letters = problemLetters(route, problems, [progress('2294A', 1_700_000_000), progress('2294C', 0)]);
    expect(letters.map((letter) => [letter.index, letter.state, letter.current])).toEqual([
      ['A', 'solved', false],
      ['B1', 'untouched', true],
      ['B2', 'untouched', false],
      ['C', 'tried', false],
    ]);
    expect(letters[0]?.href).toBe('/contest/2294/problem/A');
  });

  it('says nothing of a state while the submissions are not known', () => {
    const route = parseProblemRoute('/contest/2294/problem/B1')!;
    expect(new Set(problemLetters(route, problems, null).map(({ state }) => state))).toEqual(new Set(['unknown']));
  });

  it('links problemset problems inside the problemset', () => {
    const route = parseProblemRoute('/problemset/problem/2294/C')!;
    expect(problemLetters(route, problems, []).map((letter) => letter.href)).toContain('/problemset/problem/2294/C');
  });

  it('shows nothing when the list does not hold the current problem', () => {
    const route = parseProblemRoute('/gym/106905/problem/D')!;
    expect(problemLetters(route, problems, [])).toEqual([]);
    expect(problemLetters(route, problems, null)).toEqual([]);
    expect(problemLetters(route, [], [])).toEqual([]);
  });
});
