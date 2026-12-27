import { dayKey, formatComingTime, formatShortDate, timeAgo, timeAgoShort } from './time';

describe('timeAgoShort', () => {
  const now = Date.UTC(2031, 0, 8);
  const minute = 60_000;
  const day = 1440 * minute;
  it.each([
    [0, 'now'],
    [4 * minute, '4m'],
    [9 * 60 * minute, '9h'],
    [12 * day, '12d'],
    [90 * day, '3mo'],
    [730 * day, '2y'],
    [-5 * minute, 'now'],
  ])('writes %d ms as %s', (ago, expected) => {
    expect(timeAgoShort(now - ago, now)).toBe(expected);
  });
});

describe('formatComingTime', () => {
  const now = new Date(2031, 0, 8, 22, 0);
  it.each([
    [new Date(2031, 0, 8, 23, 5), 'Today, 23:05'],
    [new Date(2031, 0, 9, 1, 5), 'Tomorrow, 01:05'],
    [new Date(2031, 0, 10, 17, 35), 'Fri, 17:35'],
    [new Date(2031, 0, 15, 17, 35), 'Jan 15, 17:35'],
  ])('writes %s as %s', (date, expected) => {
    expect(formatComingTime(date, now)).toBe(expected);
  });
});

describe('timeAgo', () => {
  const now = Date.UTC(2026, 0, 31, 12);
  it.each([
    [30_000, 'just now'],
    [5 * 60_000, '5 min ago'],
    [3 * 3_600_000, '3 h ago'],
    [86_400_000, 'yesterday'],
    [10 * 86_400_000, '10 days ago'],
    [90 * 86_400_000, '3 months ago'],
    [365 * 86_400_000, 'a year ago'],
    [3 * 365 * 86_400_000, '3 years ago'],
    [59_400, 'just now'],
    [59_600, '1 min ago'],
    [3_569_000, '59 min ago'],
    [3_570_000, '1 h ago'],
    [23 * 3_600_000 + 29 * 60_000, '23 h ago'],
    [23.6 * 3_600_000, 'yesterday'],
    [44 * 86_400_000, '44 days ago'],
    [45 * 86_400_000, '1 month ago'],
    [61 * 86_400_000, '2 months ago'],
    [349 * 86_400_000, '11 months ago'],
    [350 * 86_400_000, 'a year ago'],
  ])('formats %i ms ago as %s', (ago, expected) => {
    expect(timeAgo(now - ago, now)).toBe(expected);
  });
});

describe('dayKey', () => {
  it('pads month and day', () => {
    const local = new Date(2025, 2, 5, 10).getTime() / 1000;
    expect(dayKey(local)).toBe('2025-03-05');
  });
});

describe('formatShortDate', () => {
  const now = new Date(2026, 11, 19, 22, 0);
  it.each([
    [new Date(2026, 11, 19, 19, 25), '19:25'],
    [new Date(2026, 2, 5, 9, 7), 'Mar 5, 09:07'],
    [new Date(2025, 11, 19, 19, 25), 'Dec 19, 2025'],
  ])('formats %s as %s', (date, expected) => {
    expect(formatShortDate(date, now)).toBe(expected);
  });
});
