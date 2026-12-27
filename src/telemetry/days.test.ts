import { describe, expect, it } from 'vitest';

import { dayAfter, monthOf, utcDay, weekOf } from './days';

describe('days', () => {
  it('names the UTC day, not the local one', () => {
    expect(utcDay(new Date('2027-01-05T23:59:59+05:30'))).toBe('2027-01-05');
    expect(utcDay(new Date('2027-01-05T01:00:00+05:30'))).toBe('2027-01-04');
  });

  it.each([
    ['2026-12-31', '2026-W53'],
    ['2027-01-03', '2026-W53'],
    ['2027-01-04', '2027-W01'],
    ['2024-12-30', '2025-W01'],
    ['2023-01-01', '2022-W52'],
    ['2026-12-27', '2026-W52'],
    ['2026-12-28', '2026-W53'],
    ['2027-12-31', '2027-W52'],
    ['2028-01-02', '2027-W52'],
    ['2028-12-31', '2028-W52'],
    ['2029-12-31', '2030-W01'],
    ['2032-12-31', '2032-W53'],
    ['2033-01-02', '2032-W53'],
    ['2033-01-03', '2033-W01'],
  ])('puts %s in ISO week %s', (day, week) => {
    expect(weekOf(day)).toBe(week);
  });

  it('names week 53 only in the years that have one', () => {
    const years = new Set<string>();
    for (let day = '2026-01-01'; day < '2050-01-01'; day = dayAfter(day, 1)) {
      const [year = '', week] = weekOf(day).split('-W');
      if (week === '53') years.add(year);
    }
    expect([...years]).toEqual(['2026', '2032', '2037', '2043', '2048']);
  });

  it('steps over months and years', () => {
    expect(dayAfter('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayAfter('2027-03-01', -1)).toBe('2027-02-28');
    expect(monthOf('2027-03-01')).toBe('2027-03');
  });
});
