import { describe, expect, it } from 'vitest';

import { formatSpreads, interleavedRuns, launchFor, spread } from './compare';

describe('comparing builds', () => {
  it('starts every run with the next build, so no build is always the cold first load', () => {
    expect(interleavedRuns(['before', 'after'], 3)).toEqual([
      ['before', 'after'],
      ['after', 'before'],
      ['before', 'after'],
    ]);
    expect(interleavedRuns(['a', 'b', 'c'], 2)).toEqual([
      ['a', 'b', 'c'],
      ['b', 'c', 'a'],
    ]);
  });

  it('loads a page without a build and with a paused one', () => {
    const launch = { build: 'a', viewport: { width: 1, height: 1 }, scale: 1, keepProfile: false };
    expect(launchFor(launch, 'none', 'nord').extension).toBe(false);
    expect(launchFor(launch, 'b:paused', 'nord')).toMatchObject({ build: 'b', pausedTheme: 'nord' });
    expect(launchFor(launch, 'b', 'nord')).toMatchObject({ build: 'b', pausedTheme: undefined });
    expect(() => launchFor(launch, 'b:off', 'nord')).toThrow('the only state of a build is paused');
  });

  it('keeps the median and the range of the runs', () => {
    expect(spread([30, 10, 20.04])).toEqual({ median: 20, min: 10, max: 30, values: [30, 10, 20] });
    expect(spread([4, 1, 2, 3]).median).toBe(2.5);
  });

  it('prints one row per measure and one column per build', () => {
    const table = formatSpreads({
      before: { scriptMs: spread([10, 12, 11]) },
      after: { scriptMs: spread([8, 9, 7]) },
    });
    expect(table.split('\n')).toEqual(['measure   before         after', 'scriptMs  11 (10 to 12)  8 (7 to 9)']);
  });
});
