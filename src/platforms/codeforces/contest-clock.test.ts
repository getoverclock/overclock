import {
  contestLineLabel,
  contestLineTone,
  contestShareGone,
  countdownSeconds,
  myRankWords,
  parseContestPage,
  rememberMyRank,
} from './contest-clock';

describe('countdownSeconds', () => {
  it('reads the exact time from the title when a long contest shows a word', () => {
    expect(countdownSeconds('2 days', '53:06:52')).toBe(53 * 3600 + 6 * 60 + 52);
  });

  it('reads HH:MM:SS text in the last day', () => {
    expect(countdownSeconds('01:12:40', null)).toBe(3600 + 12 * 60 + 40);
    expect(countdownSeconds(' 00:04:00 ', null)).toBe(240);
  });

  it('reads hours above 99', () => {
    expect(countdownSeconds('14 days', '335:59:59')).toBe(335 * 3600 + 59 * 60 + 59);
  });

  it('falls back to the text when the title is not a time', () => {
    expect(countdownSeconds('00:14:00', 'Contest time')).toBe(840);
  });

  it('returns null for garbage', () => {
    expect(countdownSeconds('2 days', null)).toBeNull();
    expect(countdownSeconds('', '')).toBeNull();
    expect(countdownSeconds('1:75:00', null)).toBeNull();
    expect(countdownSeconds('12:00', null)).toBeNull();
    expect(countdownSeconds('-01:00:00', null)).toBeNull();
  });
});

describe('contestShareGone', () => {
  it('is length minus time left over length, for official and virtual runs alike', () => {
    expect(contestShareGone(7200, 3384)).toBeCloseTo(0.53, 2);
    expect(contestShareGone(7200, 7200)).toBe(0);
  });

  it('stays between 0 and 1', () => {
    expect(contestShareGone(7200, 9000)).toBe(0);
    expect(contestShareGone(7200, -5)).toBe(1);
    expect(contestShareGone(0, 10)).toBe(1);
  });
});

describe('contestLineTone', () => {
  it('uses the accent, then the warning role in the last 15 minutes, then the danger role in the last 5', () => {
    expect(contestLineTone(15 * 60 + 1)).toBe('accent');
    expect(contestLineTone(15 * 60)).toBe('warn');
    expect(contestLineTone(5 * 60 + 1)).toBe('warn');
    expect(contestLineTone(5 * 60)).toBe('bad');
    expect(contestLineTone(1)).toBe('bad');
  });
});

describe('contestLineLabel', () => {
  it('shows a clock with seconds, and the share gone', () => {
    expect(contestLineLabel(3600 + 12 * 60 + 40, 0.534)).toBe('1:12:40 left, 53% gone');
    expect(contestLineLabel(14 * 60, 0.88)).toBe('14:00 left, 88% gone');
  });

  it('says only the time left while the length of the contest is not known', () => {
    expect(contestLineLabel(14 * 60, null)).toBe('14:00 left');
  });

  it('shows days and hours for long contests', () => {
    expect(contestLineLabel(2 * 86_400 + 5 * 3600 + 120, 0.84)).toBe('2d 5h left, 84% gone');
  });
});

describe('parseContestPage', () => {
  it('matches every page of a contest or gym', () => {
    expect(parseContestPage('/contest/2291')).toEqual({ contestId: 2291, gym: false });
    expect(parseContestPage('/contest/2291/problem/A')).toEqual({ contestId: 2291, gym: false });
    expect(parseContestPage('/gym/106905/standings')).toEqual({ contestId: 106905, gym: true });
    expect(parseContestPage('/group/MWSDmqGsZm/contest/219158/my')).toEqual({ contestId: 219158, gym: true });
  });

  it('skips practice and other pages', () => {
    expect(parseContestPage('/problemset/problem/2291/A')).toBeNull();
    expect(parseContestPage('/contests')).toBeNull();
    expect(parseContestPage('/contest/abc')).toBeNull();
  });
});

describe('myRankWords', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says the place of the standings that were open, with its age, and forgets it after an hour', () => {
    expect(myRankWords(2291)).toBe(', open the standings to see your rank');
    rememberMyRank(2291, 1204);
    expect(myRankWords(2291)).toBe(', rank 1,204 (just now)');
    expect(myRankWords(2292)).toBe(', open the standings to see your rank');
    vi.setSystemTime(Date.now() + 6 * 60_000);
    expect(myRankWords(2291)).toBe(', rank 1,204 (6 min ago)');
    vi.setSystemTime(Date.now() + 60 * 60_000);
    expect(myRankWords(2291)).toBe(', open the standings to see your rank');
  });
});
