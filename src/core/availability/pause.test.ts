import { pauseAt, pauseFrom } from './pause';

const NOW = Date.parse('2026-12-22T12:00:00Z');

describe('pause', () => {
  it('lasts 3 hours, or until the person turns Overclock on', () => {
    expect(pauseFrom('hours', NOW)).toEqual({ until: NOW + 3 * 3_600_000 });
    expect(pauseFrom('open', NOW)).toEqual({ until: null });
  });

  it('holds until its end and not after', () => {
    const { until } = pauseFrom('hours', NOW);
    expect(pauseAt({ until }, Number(until) - 1)).toEqual({ until });
    expect(pauseAt({ until }, Number(until))).toBeNull();
    expect(pauseAt({ until: null }, NOW)).toEqual({ until: null });
  });

  it.each([undefined, null, true, 'paused', 5, [], {}, { until: '9999999999999' }, { until: Number.NaN }])(
    'reads %j as no pause, so a broken record never keeps Overclock off',
    (stored) => {
      expect(pauseAt(stored, NOW)).toBeNull();
    },
  );
});
