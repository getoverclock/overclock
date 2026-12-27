import { describe, expect, it } from 'vitest';

import { formatShortDay, rewriteCalendarDay } from './calendar-day-dates';

describe('calendar day dates', () => {
  const now = new Date(2026, 11, 20);

  it('drops the year in the current year and keeps it otherwise', () => {
    expect(formatShortDay(new Date(2026, 11, 7), now)).toBe('Dec 7');
    expect(formatShortDay(new Date(2025, 0, 3), now)).toBe('Jan 3, 2025');
  });

  it('rewrites the leading Codeforces date of the tooltip and keeps the rest', () => {
    const tip = document.createElement('div');
    tip.innerHTML = '12/07/2026 <br>2 problems';
    expect(rewriteCalendarDay(tip, now)).toBe(true);
    expect(tip.innerHTML).toBe('Dec 7 <br>2 problems');
    expect(rewriteCalendarDay(tip, now)).toBe(false);
  });
});
