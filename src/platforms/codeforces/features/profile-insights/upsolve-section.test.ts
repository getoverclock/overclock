import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { isInRatingRange } from './panel-state';
import { upsolveOrder } from './upsolve-section';

const tried = (key: string, rating: number, lastAt: number): ProblemProgress => ({
  key,
  contestId: 1,
  index: 'A',
  name: key,
  rating,
  tags: [],
  problemsetName: undefined,
  solvedAt: 0,
  tries: 1,
  triesBeforeAc: 1,
  lastAt,
  contestSolve: false,
  lastVerdict: 'WRONG_ANSWER',
});

describe('upsolveOrder', () => {
  const list = [
    tried('1500-new', 1500, 30),
    tried('1400-old', 1400, 10),
    tried('800', 800, 20),
    tried('unrated', 0, 40),
  ];
  const keys = (mode: 'shown' | 'color' | 'hidden'): string[] => upsolveOrder(list, mode).map((p) => p.key);

  it('orders by number only while numbers show, by level in the color mode, by the last try while hidden', () => {
    expect(keys('shown')).toEqual(['800', '1400-old', '1500-new', 'unrated']);
    expect(keys('color')).toEqual(['800', '1500-new', '1400-old', 'unrated']);
    expect(keys('hidden')).toEqual(['unrated', '1500-new', '800', '1400-old']);
  });
});

describe('isInRatingRange', () => {
  const narrow = { ...DEFAULT_SETTINGS, minRating: 1500, maxRating: 1500 };

  it('cannot tell the rating of a problem whose number does not show', () => {
    const inRange = (rating: number): boolean =>
      isInRatingRange({ ...narrow, ratingDisplay: 'hidden' }, { rating }, false);
    expect([1300, 1400, 1500, 1600].map(inRange)).toEqual([false, true, true, false]);
  });

  it('is exact while numbers show and for a solved problem that is revealed', () => {
    expect(isInRatingRange(narrow, { rating: 1400 }, false)).toBe(false);
    expect(isInRatingRange({ ...narrow, ratingDisplay: 'hidden' }, { rating: 1400 }, true)).toBe(false);
  });
});
