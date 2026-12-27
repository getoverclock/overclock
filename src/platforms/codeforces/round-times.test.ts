import { rememberedRoundEnds, rememberRoundTimes } from './round-times';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 26, 12);
const inSeconds = (time: number): number => time / 1000;
const stored = (): unknown => JSON.parse(localStorage.getItem('oc-round-times') ?? 'null');

describe('the copy of the round times', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: NOW });
    rememberRoundTimes(
      {
        2290: [7200, inSeconds(NOW - 30 * HOUR), 'Over', 1],
        2294: [7200, inSeconds(NOW - HOUR), 'Runs', 0],
        2295: [7200, inSeconds(NOW + 5 * HOUR), 'Next', 0],
        2299: [7200, inSeconds(NOW + 90 * HOUR), 'Later', 0],
      },
      NOW,
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds only the ids and times of the rounds that run or start within a day', () => {
    expect(stored()).toEqual({
      at: NOW,
      rounds: [
        [2294, NOW - HOUR, NOW + HOUR],
        [2295, NOW + 5 * HOUR, NOW + 7 * HOUR],
      ],
    });
  });

  it('gives the rounds that run now, and drops the ones that ended', () => {
    expect([...(rememberedRoundEnds() ?? [])]).toEqual([[2294, NOW + HOUR]]);
    vi.setSystemTime(NOW + 6 * HOUR);
    expect([...(rememberedRoundEnds() ?? [])]).toEqual([[2295, NOW + 7 * HOUR]]);
    expect(stored()).toEqual({ at: NOW, rounds: [[2295, NOW + 5 * HOUR, NOW + 7 * HOUR]] });
  });

  it('knows nothing once the contest list is a day old, or when it comes from the future', () => {
    vi.setSystemTime(NOW + 24 * HOUR);
    expect(rememberedRoundEnds()).toBeNull();
    vi.setSystemTime(NOW - 1);
    expect(rememberedRoundEnds()).toBeNull();
  });

  it('knows nothing without a copy or with one that cannot be read', () => {
    localStorage.setItem('oc-round-times', '{');
    expect(rememberedRoundEnds()).toBeNull();
    localStorage.clear();
    expect(rememberedRoundEnds()).toBeNull();
  });
});
