import type { GraphContest } from '@/platforms/codeforces/rating-graph/model';

import { ageText, longBreakText } from './last-change';

it.each([
  [0, 'today'],
  [1, '1 d ago'],
  [13, '13 d ago'],
  [14, '2 w ago'],
  [59, '8 w ago'],
  [60, '2 mo ago'],
  [365, '11 mo ago'],
  [800, '2 y ago'],
])('writes an age of %i days as "%s"', (days, text) => {
  expect(ageText(days)).toBe(text);
});

describe('longBreakText', () => {
  const now = new Date(2026, 11, 24);
  const contest = (daysAgo: number, rated = true): GraphContest =>
    ({ time: now.getTime() - daysAgo * 86_400_000, rated }) as GraphContest;

  it('counts from the last rated contest, only after 60 days, and claims nothing without one', () => {
    expect(longBreakText([contest(1050), contest(3, false)], now)).toBe('Last rated contest 34 months ago.');
    expect(longBreakText([contest(61)], now)).toBe('Last rated contest 2 months ago.');
    expect(longBreakText([contest(60)], now)).toBeNull();
    expect(longBreakText([contest(400, false)], now)).toBeNull();
    expect(longBreakText([], now)).toBeNull();
  });
});
