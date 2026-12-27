import { isRatedFor } from '@/platforms/codeforces/contest-name';

import { msToNewWords, pickNextContest, shortContestName, startsIn, type UpcomingContest } from './next-contest';

describe('isRatedFor', () => {
  it('follows the division rating limits', () => {
    expect(isRatedFor('Codeforces Round 990 (Div. 4)', 1399)).toBe(true);
    expect(isRatedFor('Codeforces Round 990 (Div. 4)', 1400)).toBe(false);
    expect(isRatedFor('Codeforces Round 991 (Div. 3)', 1599)).toBe(true);
    expect(isRatedFor('Educational Codeforces Round 171 (Rated for Div. 2)', 2099)).toBe(true);
    expect(isRatedFor('Codeforces Round 992 (Div. 2)', 2100)).toBe(false);
    expect(isRatedFor('Codeforces Round 993 (Div. 1)', 1899)).toBe(false);
    expect(isRatedFor('Codeforces Round 993 (Div. 1)', 1900)).toBe(true);
  });

  it('rates combined rounds for everyone and unrated rounds for nobody', () => {
    expect(isRatedFor('Codeforces Round 994 (Div. 1 + Div. 2)', 3000)).toBe(true);
    expect(isRatedFor('Codeforces Global Round 28', 0)).toBe(true);
    expect(isRatedFor('Good Bye 2026', 0)).toBe(true);
    expect(isRatedFor('Codeforces Round 995 (Div. 2, unrated)', 1200)).toBe(false);
    expect(isRatedFor('Kotlin Heroes: Practice', 1200)).toBe(false);
    expect(isRatedFor('Codeforces Round 996', 1200)).toBe(true);
  });
});

describe('pickNextContest', () => {
  const upcoming: UpcomingContest[] = [
    [1, 'Codeforces Round 1 (Div. 1)', 1000, 7200],
    [2, 'Codeforces Round 2 (Div. 1)', 2000, 7200],
    [3, 'Codeforces Round 3 (Div. 2)', 3000, 7200],
  ];

  it('picks the first future contest rated for the user', () => {
    expect(pickNextContest(upcoming, 1500, 1500)?.[0]).toBe(3);
    expect(pickNextContest(upcoming, 2000, 1500)?.[0]).toBe(2);
  });

  it('falls back to the next contest, then to null', () => {
    expect(pickNextContest(upcoming.slice(0, 2), 1500, 500)?.[0]).toBe(1);
    expect(pickNextContest(upcoming, 1500, 5000)).toBeNull();
    expect(pickNextContest(null, 1500, 0)).toBeNull();
  });
});

describe('msToNewWords', () => {
  it.each([2 * 86_400 + 4 * 3600 + 59, 3 * 3600 + 5 * 60 + 9, 3601, 3600, 3599, 61, 1])(
    'lets the words of %i seconds stand until they change',
    (left) => {
      const wait = msToNewWords(left, 0) ?? 0;
      expect(startsIn(left, (wait - 2) / 1000)).toBe(startsIn(left, 0));
      if (left < 86_400) expect(startsIn(left, wait / 1000)).not.toBe(startsIn(left, 0));
    },
  );

  it('ends with the start', () => {
    expect(msToNewWords(10, 10_000)).toBeNull();
  });
});

describe('startsIn', () => {
  it('counts down in days, hours or minutes', () => {
    expect(startsIn(2 * 86_400 + 4 * 3600 + 59, 0)).toBe('starts in 2d 4h');
    expect(startsIn(3 * 3600 + 5 * 60 + 9, 0)).toBe('starts in 3h 5m');
    expect(startsIn(4 * 60 + 9, 0)).toBe('starts in 04:09');
    expect(startsIn(0, 100)).toBe('starts in 00:00');
  });
});

describe('shortContestName', () => {
  it('drops the bracket of long names only', () => {
    expect(shortContestName('Codeforces Round 1000 (Div. 2)')).toBe('Codeforces Round 1000 (Div. 2)');
    expect(shortContestName('Codeforces Round 1001 (Div. 1 + Div. 2, based on a very long olympiad name)')).toBe(
      'Codeforces Round 1001',
    );
  });
});
