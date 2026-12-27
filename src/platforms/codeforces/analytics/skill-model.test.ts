import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { RatingChange } from '../api/types';
import { STORAGE_KEYS } from '../storage-keys';
import { abilityNow, contestType, readStoredAbility, solveProbability, trueRatingHistory } from './skill-model';

const change = (oldRating: number, newRating: number, contestId = 1): RatingChange => ({
  contestId,
  contestName: `Round ${contestId.toString()}`,
  handle: 'tester',
  rank: 10,
  ratingUpdateTimeSeconds: 1000 * contestId,
  oldRating,
  newRating,
});

describe('contestType', () => {
  it.each([
    ['Codeforces Round 920 (Div. 3)', 'Div. 3'],
    ['Codeforces Round 640 (Div. 4)', 'Div. 4'],
    ['Educational Codeforces Round 160 (Rated for Div. 2)', 'Educational'],
    ['Codeforces Round 921 (Div. 1 + Div. 2)', 'Div. 1 + 2'],
    ['Codeforces Global Round 25', 'Div. 1 + 2'],
    ['Good Bye 2023', 'Div. 1 + 2'],
    ['Hello 2024', 'Div. 1 + 2'],
    ['Codeforces Round 919 (Div. 2)', 'Div. 2'],
    ['Codeforces Round 919 (Div. 1)', 'Div. 1'],
    ['Kotlin Heroes: Episode 10', 'Other'],
  ])('%s is %s', (name, type) => {
    expect(contestType(name)).toBe(type);
  });
});

describe('trueRatingHistory', () => {
  it('undoes the new account display offsets for the first six contests', () => {
    const history = trueRatingHistory([
      change(0, 500, 1),
      change(500, 900, 2),
      change(900, 1100, 3),
      change(1100, 1250, 4),
      change(1250, 1350, 5),
      change(1350, 1400, 6),
      change(1400, 1450, 7),
    ]);
    expect(history.map((point) => [point.old, point.new])).toEqual([
      [1400, 1400],
      [1400, 1450],
      [1450, 1400],
      [1400, 1400],
      [1400, 1400],
      [1400, 1400],
      [1400, 1450],
    ]);
    expect(history[0]?.shown).toBe(500);
    expect(history[6]?.perf).toBe(1400 + 4 * 50);
  });

  it('keeps old accounts as they are', () => {
    const [point] = trueRatingHistory([change(1500, 1540, 9)]);
    expect(point).toEqual({
      t: 9000,
      cid: 9,
      old: 1500,
      new: 1540,
      shown: 1540,
      perf: 1660,
      name: 'Round 9',
      rank: 10,
    });
  });

  it('returns nothing for no contests', () => {
    expect(trueRatingHistory([])).toEqual([]);
  });
});

describe('abilityNow', () => {
  it('grows the variance by 150 per idle day, up to 350²', () => {
    const ability = { m: 1600, v: 10_000, tl: 0 };
    expect(abilityNow(ability, 0)).toEqual({ m: 1600, v: 10_000, sd: 100 });
    expect(abilityNow(ability, 10 * 86_400).v).toBeCloseTo(11_500);
    expect(abilityNow(ability, 10_000 * 86_400)).toEqual({ m: 1600, v: 350 * 350, sd: 350 });
  });
});

describe('solveProbability', () => {
  const ability = { m: 1600, v: 50 * 50, tl: 0 };

  it('is about 97% of one half at the ability itself', () => {
    expect(solveProbability(ability, 1600, 0)).toBeCloseTo(0.485, 3);
  });

  it('falls as problems get harder and never passes the 97% cap', () => {
    const chances = [800, 1200, 1600, 2000, 2400].map((rating) => solveProbability(ability, rating, 0));
    expect(chances).toEqual(chances.toSorted((a, b) => b - a));
    expect(chances[0]).toBeLessThan(0.97);
    expect(chances[0]).toBeGreaterThan(0.95);
  });

  it('moves toward one half when the ability is uncertain', () => {
    const sure = solveProbability(ability, 2000, 0);
    const vague = solveProbability({ ...ability, v: 350 * 350 }, 2000, 0);
    expect(vague).toBeGreaterThan(sure);
  });
});

describe('readStoredAbility', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const store = (value: unknown): Promise<void> =>
    fakeBrowser.storage.local.set({ [STORAGE_KEYS.ability('tourist')]: value });

  it('gives the stored ability when it has the fields its readers use', async () => {
    const ability = {
      m: 1900,
      v: 2500,
      tl: 1_700_000_000,
      speed: { a: 3, b: 0.4, sigma: 0.6, n: 12, tags: { dp: 0.1 } },
      traj: [[1_700_000_000, 1900, 50]],
      stuck: null,
      resubmitQuick: 0.3,
      at: 1_700_000_000_000,
    };
    await store(ability);
    expect(await readStoredAbility('tourist')).toEqual(ability);
  });

  it.each([
    ['nothing stored', undefined],
    ['a string', 'ability'],
    ['no mean', { v: 2500, tl: 1 }],
    ['a mean that is text', { m: '1900', v: 2500, tl: 1 }],
    ['a trajectory that is not a list', { m: 1900, v: 2500, tl: 1, traj: {} }],
    ['a speed fit without its numbers', { m: 1900, v: 2500, tl: 1, speed: { tags: {} } }],
    ['a resubmit rate that is text', { m: 1900, v: 2500, tl: 1, resubmitQuick: 'often' }],
  ])('reads %s as no ability', async (_case, value) => {
    if (value !== undefined) await store(value);
    expect(await readStoredAbility('tourist')).toBeNull();
  });
});
