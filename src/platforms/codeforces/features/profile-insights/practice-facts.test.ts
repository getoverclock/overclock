import type { LogSubmission, Participation, RatingHistoryPoint } from '@/platforms/codeforces/analytics/skill-model';

import { daysToUpsolve, practiceSpread } from './practice-facts';

const DAY = 86_400;
const accepted = (key: string, t: number, rating = 1500, pt: LogSubmission['pt'] = 'P'): LogSubmission => ({
  cid: 1,
  idx: 'A',
  verdict: 'OK',
  t,
  rel: 0,
  pt,
  passed: 1,
  rating,
  team: 0,
  key,
});
const hist = [{ t: 100 }] as RatingHistoryPoint[];
const ratingAt = (): number => 1500;
const practised = (...ratings: number[]): LogSubmission[] => ratings.map((r, i) => accepted(String(i), 200, r));
const times = (count: number, rating: number): number[] => Array.from({ length: count }, () => rating);

describe('practiceSpread', () => {
  it('names the side that stands out', () => {
    expect(practiceSpread({ hist, ratingAt, log: practised(...times(9, 1900), ...times(11, 1600)) })).toBe(
      '45% of your practice was 400 or more above your rating.',
    );
    expect(practiceSpread({ hist, ratingAt, log: practised(...times(15, 1200), ...times(5, 1600)) })).toBe(
      '75% of your practice was 100 or more below your rating.',
    );
    expect(practiceSpread({ hist, ratingAt, log: practised(...times(20, 1600)) })).toBeNull();
    // Rounding, and a rating above every problem, are not practice that is too easy.
    expect(practiceSpread({ hist, ratingAt: () => 1550, log: practised(...times(20, 1500)) })).toBeNull();
    expect(practiceSpread({ hist, ratingAt: () => 3800, log: practised(...times(20, 3500)) })).toBeNull();
  });

  it('says nothing about few problems, problems without a rating or the time before the first rated contest', () => {
    expect(practiceSpread({ hist, ratingAt, log: practised(...times(19, 1900)) })).toBeNull();
    expect(practiceSpread({ hist, ratingAt, log: practised(...times(19, 1900), ...times(30, 0)) })).toBeNull();
    expect(practiceSpread({ hist: [], ratingAt, log: practised(...times(40, 1900)) })).toBeNull();
    const early = practised(...times(40, 1900)).map((s) => ({ ...s, t: 50 }));
    expect(practiceSpread({ hist, ratingAt, log: early })).toBeNull();
  });
});

describe('daysToUpsolve', () => {
  const contest = (count: number): Participation =>
    ({
      rated: true,
      start: 0,
      dur: 0,
      rows: Array.from({ length: count }, (_, i) => ({ key: String(i), y: 0 })),
    }) as unknown as Participation;

  it('counts the days within which 9 of 10 were done, from 10 upsolved problems on', () => {
    const log = Array.from({ length: 10 }, (_, i) => accepted(String(i), (i + 1) * DAY - 10));
    expect(daysToUpsolve({ log, parts: [contest(12)] })).toBe(9);
    expect(daysToUpsolve({ log: log.slice(1), parts: [contest(12)] })).toBeNull();
  });
});
