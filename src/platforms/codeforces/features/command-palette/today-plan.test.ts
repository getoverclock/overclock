import type { StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

import { buildTodayPlan, type TodayPlanInput } from './today-plan';

const NOW = 1_700_000_000;
const ABILITY: StoredAbility = {
  m: 1500,
  v: 100,
  tl: NOW,
  speed: { a: Math.log(30), b: 0.5, sigma: 0.5, n: 80, tags: { dp: 0.3, greedy: -0.1 } },
};

function problemset(): ProblemsetProblem[] {
  const problems: ProblemsetProblem[] = [];
  for (const rating of [1400, 1500, 1600]) {
    for (let i = 0; i < 60; i++) {
      const contestId = rating + i;
      problems.push({
        key: `${contestId}A`,
        contestId,
        index: 'A',
        name: `Problem ${contestId}`,
        rating,
        tags: [i % 2 ? 'greedy' : 'dp'],
        solvedCount: 1000,
      });
    }
  }
  return problems;
}

const UPSOLVE: ProblemProgress = {
  key: '999C',
  contestId: 999,
  index: 'C',
  name: 'Old attempt',
  rating: 1500,
  tags: ['greedy'],
  problemsetName: undefined,
  solvedAt: 0,
  tries: 3,
  triesBeforeAc: 3,
  lastAt: NOW - 86_400,
  contestSolve: false,
  lastVerdict: 'WRONG_ANSWER',
};

function input(overrides: Partial<TodayPlanInput> = {}): TodayPlanInput {
  return {
    ability: ABILITY,
    problems: problemset(),
    savedEntries: null,
    upsolve: [UPSOLVE],
    solved: new Set(),
    tried: new Set([UPSOLVE.key]),
    hideTags: false,
    date: new Date(2026, 11, 19),
    now: NOW,
    ...overrides,
  };
}

describe('buildTodayPlan', () => {
  it('starts with the upsolve, then a problem at the user level in the slowest topic', () => {
    const plan = buildTodayPlan(input());
    expect(plan.isNew).toBe(true);
    expect(plan.rows[0]).toMatchObject({ problem: UPSOLVE, why: 'upsolve, tried before', minutes: 27 });
    expect(plan.rows[1]?.why).toBe('dp, your slowest topic');
    expect(plan.rows[1]?.problem).toMatchObject({ rating: 1400, tags: ['dp'] });
    expect(plan.rows[1]?.chance).toBeGreaterThanOrEqual(0.55);
    expect(plan.rows[1]?.chance).toBeLessThanOrEqual(0.65);
  });

  it('keeps the plan within about 100 minutes once two rows are in', () => {
    const plan = buildTodayPlan(input());
    expect(plan.rows).toHaveLength(3);
    expect(plan.total).toBe(plan.rows.reduce((t, r) => t + r.minutes, 0));
    expect(plan.total).toBeLessThanOrEqual(100);
  });

  it('picks the same problems all day and other problems on other days', () => {
    const keys = (date: Date): string[] => buildTodayPlan(input({ date })).rows.map((r) => r.problem.key);
    expect(keys(new Date(2026, 11, 19))).toEqual(keys(new Date(2026, 11, 19)));
    const days = Array.from({ length: 5 }, (_, i) => keys(new Date(2026, 11, 20 + i)).join());
    expect(new Set(days).size).toBeGreaterThan(1);
  });

  it('names no topic while tags are hidden', () => {
    expect(buildTodayPlan(input({ hideTags: true })).rows[1]?.why).toBe('your slowest topic');
  });

  it('reuses the plan saved earlier today', () => {
    const plan = buildTodayPlan(
      input({
        savedEntries: [
          ['1555A', 'stretch'],
          ['42Z', 'gone'],
        ],
      }),
    );
    expect(plan.isNew).toBe(false);
    expect(plan.rows.map((r) => [r.problem.key, r.why])).toEqual([['1555A', 'stretch']]);
    expect(plan.rows[0]?.minutes).toBe(27);
  });
});
