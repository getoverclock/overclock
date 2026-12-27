import { dayKey } from '@/core/format/time';

import { PRACTICE_FIXTURE_NOW, PRACTICE_LOG_FIXTURE } from './practice-log.fixture';

const nowSeconds = PRACTICE_FIXTURE_NOW.getTime() / 1000;

describe('the fixture log', () => {
  const { days, open, openRecent, strip, week } = PRACTICE_LOG_FIXTURE;

  it('ends on the day it calls now, with nothing later than that', () => {
    expect(strip).toHaveLength(28);
    expect(strip.at(-1)?.day).toBe(dayKey(nowSeconds));
    expect(days[0]?.day).toBe(dayKey(nowSeconds));
    const times = [...days.flatMap((day) => day.items), ...open].map((item) => item.lastAt);
    expect(Math.max(...times)).toBeLessThan(nowSeconds);
  });

  it('counts what its rows say, as the real log does', () => {
    const solvedOf = (index: number): number =>
      (days[index]?.items ?? []).reduce(
        (sum, item) => sum + (item.type === 'contest' ? item.solvedThatDay : Number(item.state === 'solved')),
        0,
      );
    expect(days.map((_, i) => solvedOf(i))).toEqual(days.map((day) => day.solved));
    expect(week.solved).toBe(solvedOf(0) + solvedOf(1));
    expect(open.filter((item) => item.lastAt > nowSeconds - 30 * 86_400)).toHaveLength(openRecent);
  });
});
