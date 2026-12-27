import { describe, expect, it } from 'vitest';

import { withLaterContests } from './invented-site';

describe('withLaterContests', () => {
  it('moves the day of a contest by four weeks, over the end of a year, and keeps the hour', () => {
    expect(withLaterContests('<span class="format-time">Dec/22/2026 17:35</span>')).toBe(
      '<span class="format-time">Jan/19/2027 17:35</span>',
    );
  });

  it('leaves a text alone that is no day of a contest', () => {
    expect(withLaterContests('Abc/22/2026 17:35, Dec/22/2026')).toBe('Abc/22/2026 17:35, Dec/22/2026');
  });
});
