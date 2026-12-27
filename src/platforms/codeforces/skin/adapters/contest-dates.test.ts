import { serverOffsetMinutes } from './codeforces-time';
import { contestShortDates, shortDate } from './contest-dates';

const NOW = new Date(2026, 11, 19, 20, 0, 0);

describe('shortDate', () => {
  it('shows only the time for today', () => {
    expect(shortDate('Dec/19/2026 19:25', NOW, false, null)?.short).toBe('19:25');
  });

  it('shows month, day and time for this year', () => {
    expect(shortDate('Sep/26/2026 17:35', NOW, false, null)?.short).toBe('Sep 26, 17:35');
  });

  it('shows the date without time for other years', () => {
    expect(shortDate('Jan/05/2024 01:50', NOW, false, null)?.short).toBe('Jan 5, 2024');
    expect(shortDate('Jan/05/2024 01:50', NOW, true, null)?.short).toBe('Fri, Jan 5, 2024');
  });

  it('adds the weekday to a contest start and keeps the date today', () => {
    expect(shortDate('Dec/08/2026 14:00', NOW, true, null)?.short).toBe('Tue, Dec 8, 14:00');
    expect(shortDate('Dec/19/2026 19:25', NOW, true, null)?.short).toBe('Sat, Dec 19, 19:25');
    expect(shortDate('Jan/05/2027 20:05', NOW, true, null)?.short).toBe('Tue, Jan 5, 2027');
  });

  it('writes the full value with seconds and zone', () => {
    expect(shortDate('Dec/19/2026 19:25:07', NOW, false, null)?.full).toMatch(
      /^Sat, Dec 19, 2026, 19:25:07 UTC[+-]\d+(:\d\d)?$/,
    );
  });

  it('converts from the zone Codeforces prints in to the local zone', () => {
    const local = new Date(2026, 11, 8, 14, 0);
    const offset = -local.getTimezoneOffset() + 60;
    expect(shortDate('Dec/08/2026 14:00', NOW, true, offset)?.short).toBe('Tue, Dec 8, 13:00');
    expect(serverOffsetMinutes('+03:00')).toBe(180);
    expect(serverOffsetMinutes('-05:30')).toBe(-330);
    expect(serverOffsetMinutes(undefined)).toBeNull();
  });

  it('leaves other text alone', () => {
    expect(shortDate('3 days', NOW, false, null)).toBeNull();
    expect(shortDate('02:00', NOW, false, null)).toBeNull();
  });
});

describe('contestShortDates', () => {
  it('runs on the contest, gym and group lists and the contest dashboard only', () => {
    const runs = (path: string) => contestShortDates.matches?.(new URL(`https://codeforces.com${path}`));
    expect(runs('/contests')).toBe(true);
    expect(runs('/contests/page/2')).toBe(true);
    expect(runs('/gyms')).toBe(true);
    expect(runs('/groups')).toBe(true);
    expect(runs('/contest/2294')).toBe(true);
    expect(runs('/group/MWSDmqGsZm/contest/219158')).toBe(true);
    expect(runs('/contest/2294/problem/A')).toBe(false);
    expect(runs('/problemset/status')).toBe(false);
  });

  it('writes the short form, keeps the original in the title and reverts', () => {
    const cell = document.createElement('td');
    cell.innerHTML =
      '<a href="https://www.timeanddate.com/worldclock/fixedtime.html"><span class="format-time">Dec/08/2026 14:00</span></a>';
    const span = cell.querySelector('span') as HTMLElement;
    contestShortDates.adapt(span);
    contestShortDates.adapt(span);
    expect(span.textContent).toMatch(/^Tue, Dec 8(, 2026)?, 14:00$/);
    expect(span.querySelector('[data-oc-when-clock]')?.textContent).toBe('14:00');
    expect(span.getAttribute('data-oc-when')).toBe('Dec/08/2026 14:00');
    expect(span.classList.contains('format-time')).toBe(false);
    expect(span.title).toMatch(/^Tue, Dec 8, 2026, 14:00:00 UTC/);
    contestShortDates.revert?.(span);
    expect(span.textContent).toBe('Dec/08/2026 14:00');
    expect(span.className).toBe('format-time');
    expect(span.hasAttribute('title')).toBe(false);
    expect(span.hasAttribute('data-oc-when')).toBe(false);
  });

  it('wraps the time of a contest question and restores the text node', () => {
    const table = document.createElement('table');
    table.innerHTML =
      '<tbody><tr class="problem-question"><td data-oc-col="time">\n  2026-12-05 18:37:10\n  <br></td><td>Q</td></tr></tbody>';
    const cell = table.querySelector('td') as HTMLElement;
    contestShortDates.adapt(cell);
    const span = cell.querySelector('span[data-oc-when]');
    expect(span?.textContent).toMatch(/^Dec [56], \d\d:\d\d$/);
    expect(span?.getAttribute('title')).toMatch(/^[A-Z][a-z]{2}, Dec [56], 2026, \d\d:\d\d:10 UTC/);
    contestShortDates.revert?.(cell);
    expect(cell.querySelector('span')).toBeNull();
    expect(cell.textContent.trim()).toBe('2026-12-05 18:37:10');
  });

  it('leaves a span that holds no Codeforces date untouched', () => {
    const span = document.createElement('span');
    span.className = 'format-date';
    span.textContent = 'soon';
    contestShortDates.adapt(span);
    expect(span.textContent).toBe('soon');
    expect(span.hasAttribute('data-oc-when')).toBe(false);
  });
});
