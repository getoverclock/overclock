import { changeAge, changeTone, daysBetween, describeLastChange, signedChange } from './last-change';
import type { GraphContest } from './model';

const contest = (patch: Partial<GraphContest> = {}): GraphContest => ({
  time: new Date(2026, 11, 19, 20).getTime(),
  rating: 1424,
  change: 42,
  place: 10,
  name: 'Codeforces Round 1070 (Div. 2)',
  url: '/contest/1',
  rated: true,
  ...patch,
});

describe('the last rating change', () => {
  it.each([
    [0, 'today', 'up'],
    [1, '1 d ago', 'up'],
    [13, '13 d ago', 'up'],
    [14, '2 w ago', 'up'],
    [59, '8 w ago', 'up'],
    [60, '2 mo ago', 'up'],
    [180, '6 mo ago', 'up'],
    [181, '6 mo ago', 'stale'],
    [719, '23 mo ago', 'stale'],
    [725, '2 y ago', 'stale'],
    [800, '2 y ago', 'stale'],
  ])('is %i days old: %s, %s', (days, age, tone) => {
    expect(changeAge(days)).toBe(age);
    expect(changeTone(42, days)).toBe(tone);
  });

  it('has a flat tone for no change and a true minus for a loss', () => {
    expect(changeTone(0, 3)).toBe('flat');
    expect(changeTone(-17, 3)).toBe('down');
    expect([42, -17, 0].map(signedChange)).toEqual(['+42', '\u221217', '0']);
  });

  it('counts calendar days, not periods of 24 hours', () => {
    expect(daysBetween(new Date(2026, 11, 19, 23, 50).getTime(), new Date(2026, 11, 20, 0, 10).getTime())).toBe(1);
    expect(daysBetween(new Date(2026, 11, 21).getTime(), new Date(2026, 11, 20).getTime())).toBe(0);
  });

  it('fills the chip, the age, the tone and the sentence from the last rated contest', () => {
    document.body.innerHTML =
      '<div id="box"><span data-oc-hero-last-change></span><span data-oc-hero-last-change-age></span></div>';
    const unrated = contest({ time: new Date(2026, 11, 21).getTime(), rated: false, change: 0 });
    describeLastChange([contest(), unrated], new Date(2026, 11, 22, 4).getTime());
    const box = document.querySelector<HTMLElement>('#box');
    expect([...(box?.children ?? [])].map((node) => node.textContent)).toEqual(['+42', '3 d ago']);
    expect(box?.dataset.ocTone).toBe('up');
    expect(box?.title).toBe('Last rated contest: +42 on 19 Dec 2026, Codeforces Round 1070 (Div. 2)');
  });

  it('writes nothing without a rated contest', () => {
    document.body.innerHTML =
      '<div id="box"><span data-oc-hero-last-change></span><span data-oc-hero-last-change-age></span></div>';
    const before = document.body.innerHTML;
    describeLastChange([contest({ rated: false })], Date.now());
    expect(document.body.innerHTML).toBe(before);
  });
});
