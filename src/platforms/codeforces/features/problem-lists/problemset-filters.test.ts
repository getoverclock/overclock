import { ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';

import { parseProblemsetFilter, problemsetFilterHref, ratingRanges } from './problemset-filters';

describe('parseProblemsetFilter', () => {
  it('splits the rating range from the other tags', () => {
    expect(parseProblemsetFilter('dp, 1300-1600,greedy')).toEqual({
      ratingTag: '1300-1600',
      low: 1300,
      high: 1600,
      otherTags: ['dp', 'greedy'],
    });
  });

  it.each([
    ['dp,1900-', { ratingTag: '1900-', low: 1900, high: 0, otherTags: ['dp'] }],
    ['-1500,dp', { ratingTag: '-1500', low: 0, high: 1500, otherTags: ['dp'] }],
    ['1900-,800-1200', { ratingTag: '1900-', low: 1900, high: 0, otherTags: [] }],
    ['*special,2-sat', { ratingTag: undefined, low: 0, high: 0, otherTags: ['*special', '2-sat'] }],
  ])('reads the range with an open end in %s, as the site writes it', (tags, filter) => {
    expect(parseProblemsetFilter(tags)).toEqual(filter);
  });

  it('reads a missing parameter as no filter', () => {
    expect(parseProblemsetFilter(null)).toEqual({ ratingTag: undefined, low: 0, high: 0, otherTags: [] });
  });
});

describe('ratingRanges', () => {
  it('puts the practice band first and drops the preset it equals', () => {
    const ranges = ratingRanges(1420, { ratingDisplay: 'shown' });
    expect(ranges[0]).toEqual(['Near my level 1300\u20131600', 1300, 1600]);
    expect(ranges.map(([label]) => label)).toEqual([
      'Near my level 1300\u20131600',
      '800\u20131200',
      '1700\u20132000',
      '2100+',
    ]);
  });

  it('keeps every preset when the band matches none', () => {
    expect(ratingRanges(1500, { ratingDisplay: 'shown' })).toHaveLength(5);
  });

  it('offers only whole levels while numbers do not show', () => {
    for (const ratingDisplay of ['color', 'hidden'] as const) {
      const ranges = ratingRanges(1420, { ratingDisplay });
      expect(ranges[0]?.slice(1)).toEqual([1200, 1800]);
      for (const [, low, high] of ranges) {
        expect(ratingRangeFor({ ratingDisplay }, low, high)).toEqual([low, high]);
      }
    }
  });
});

describe('problemsetFilterHref', () => {
  it('sets the range after the other tags and keeps other parameters', () => {
    expect(problemsetFilterHref('?order=BY_RATING_ASC&tags=dp', ['dp'], 1300, 1600)).toBe(
      '/problemset?order=BY_RATING_ASC&tags=dp%2C1300-1600',
    );
  });

  it('clears the tags parameter when nothing is left', () => {
    expect(problemsetFilterHref('?tags=1300-1600', [], 0, 0)).toBe('/problemset?');
  });
});
