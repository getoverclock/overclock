import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OutsideTextError } from '@/core/features/error-log';

import { PRACTICE_LOG_FIXTURE } from '../practice/practice-log.fixture';
import { callApi } from './client';
import {
  forgetUserSummary,
  getContestProblems,
  getGymInfo,
  getLeaderboardPeople,
  getOfficialTotals,
  getUserSummary,
  peekContestProblems,
  peekPracticeSnapshot,
  peekUserSummary,
  rememberContestPage,
  storePracticeSnapshot,
} from './queries';
import type { User } from './types';

vi.mock('./client', () => ({ callApi: vi.fn() }));

const callApiMock = vi.mocked(callApi);
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function answerUserInfo(names: Readonly<Record<string, Partial<User>>> = {}): void {
  callApiMock.mockImplementation((_method, params) =>
    Promise.resolve(
      String(params.handles)
        .split(';')
        .map((handle) => ({ handle, ...names[handle] })),
    ),
  );
}

function requestedHandles(): string[][] {
  return callApiMock.mock.calls.map(([, params]) => String(params.handles).split(';'));
}

describe('getLeaderboardPeople', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    callApiMock.mockReset();
  });

  it('joins the first and last name, and gives an empty name to a user who gave neither', async () => {
    answerUserInfo({
      both: { firstName: 'Ada', lastName: 'Rivers' },
      first: { firstName: ' Bruno ' },
      last: { lastName: 'Okafor' },
      blank: { firstName: ' ', lastName: '' },
    });
    const names = await getLeaderboardPeople(['both', 'first', 'last', 'blank', 'none']);
    expect([...names].map(([handle, person]) => [handle, person.name])).toEqual([
      ['both', 'Ada Rivers'],
      ['first', 'Bruno'],
      ['last', 'Okafor'],
      ['blank', ''],
      ['none', ''],
    ]);
  });

  it('asks for every handle of a page in one request, and for none on the next visit', async () => {
    answerUserInfo({ tourist: { firstName: 'Ada' } });
    const page = ['tourist', ...Array.from({ length: 199 }, (_, i) => `contestant_${String(i).padStart(13, '0')}`)];
    await getLeaderboardPeople(page);
    expect(callApiMock).toHaveBeenCalledOnce();
    expect(callApiMock.mock.calls[0]?.[0]).toBe('user.info');
    expect(requestedHandles()[0]).toHaveLength(200);
    const again = await getLeaderboardPeople(page);
    expect(callApiMock).toHaveBeenCalledOnce();
    expect(again.get('tourist')?.name).toBe('Ada');
    expect(again.get('contestant_0000000000000')).toEqual({ name: '', joinYear: null });
  });

  it('asks only for the handles whose name is not cached, whatever their case', async () => {
    answerUserInfo({ Benq: { firstName: 'Bruno' } });
    await getLeaderboardPeople(['Benq', 'jiangly']);
    callApiMock.mockClear();
    const names = await getLeaderboardPeople(['benq', 'jiangly', 'Um_nik']);
    expect(requestedHandles()).toEqual([['Um_nik']]);
    expect(names.get('benq')?.name).toBe('Bruno');
  });

  it('keeps the peak and the organization of the same answer', async () => {
    answerUserInfo({ tourist: { maxRating: 4009, organization: ' ITMO University ' }, Benq: { organization: ' ' } });
    const people = await getLeaderboardPeople(['tourist', 'Benq']);
    expect(people.get('tourist')).toMatchObject({ peak: 4009, organization: 'ITMO University' });
    expect(people.get('Benq')).toEqual({ name: '', joinYear: null });
    expect(callApiMock).toHaveBeenCalledOnce();
  });

  it('asks once for a person whom an older version stored without them', async () => {
    const stored = { t: Date.now(), v: { name: 'Ada', joinYear: 2010 }, x: Date.now() + DAY_MS };
    await fakeBrowser.storage.local.set({ 'cache:leaderboard:tourist': stored });
    answerUserInfo({ tourist: { maxRating: 4009 } });
    await getLeaderboardPeople(['tourist']);
    expect((await getLeaderboardPeople(['tourist'])).get('tourist')?.peak).toBe(4009);
    expect(callApiMock).toHaveBeenCalledOnce();
  });

  it('asks again for a name older than 7 days', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      answerUserInfo();
      await getLeaderboardPeople(['tourist']);
      vi.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
      await getLeaderboardPeople(['tourist']);
      expect(callApiMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('splits the handles into a second request only when one URL would pass 6,000 characters', async () => {
    answerUserInfo();
    const longest = Array.from({ length: 200 }, (_, i) => `h${String(i).padStart(23, '0')}`);
    await getLeaderboardPeople(longest);
    expect(callApiMock).toHaveBeenCalledOnce();
    callApiMock.mockClear();
    const more = Array.from({ length: 300 }, (_, i) => `x${String(i).padStart(23, '0')}`);
    const names = await getLeaderboardPeople(more);
    const batches = requestedHandles();
    expect(batches).toHaveLength(2);
    expect(batches.flat()).toEqual(more);
    for (const batch of batches) {
      const url = `https://codeforces.com/api/user.info?${new URLSearchParams({ handles: batch.join(';') }).toString()}`;
      expect(url.length).toBeLessThanOrEqual(6000);
    }
    expect(names.size).toBe(300);
  });

  it('matches names by handle when Codeforces answers in another order or case', async () => {
    callApiMock.mockResolvedValue([
      { handle: 'Jiangly', firstName: 'Lingyu' },
      { handle: 'tourist', firstName: 'Gennady' },
    ] as User[]);
    const names = await getLeaderboardPeople(['TOURIST', 'jiangly']);
    expect([...names].map(([handle, person]) => [handle, person.name])).toEqual([
      ['TOURIST', 'Gennady'],
      ['jiangly', 'Lingyu'],
    ]);
  });

  it('drops a renamed handle that fails the batch and asks again for the rest', async () => {
    callApiMock
      .mockRejectedValueOnce(new Error('handles: User with handle Gone_Handle not found'))
      .mockResolvedValueOnce([{ handle: 'tourist', firstName: 'Gennady' }] as User[]);
    const names = await getLeaderboardPeople(['tourist', 'gone_handle']);
    expect(requestedHandles()).toEqual([['tourist', 'gone_handle'], ['tourist']]);
    expect([...names].map(([handle, person]) => [handle, person.name])).toEqual([
      ['tourist', 'Gennady'],
      ['gone_handle', ''],
    ]);
  });

  it('takes the join year from the answer that has the name, and keeps both', async () => {
    answerUserInfo({ tourist: { firstName: 'Ada', registrationTimeSeconds: Date.UTC(2010, 0, 2) / 1000 } });
    await getLeaderboardPeople(['tourist', 'Benq']);
    const people = await getLeaderboardPeople(['tourist', 'Benq']);
    expect(callApiMock).toHaveBeenCalledOnce();
    expect(people.get('tourist')).toEqual({ name: 'Ada', joinYear: 2010 });
    expect(people.get('Benq')?.joinYear).toBeNull();
  });

  it('shows no names when the request fails and nothing is cached', async () => {
    callApiMock.mockRejectedValue(new Error('Codeforces API is busy. Try again in a minute.'));
    await expect(getLeaderboardPeople(['tourist'])).rejects.toThrow('busy');
  });
});

describe('peekUserSummary and forgetUserSummary', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    callApiMock.mockReset();
  });

  it('tell a summary that is not known from one of a user without a submission', async () => {
    await forgetUserSummary('tourist');
    expect(await peekUserSummary('tourist')).toBeNull();
    callApiMock.mockResolvedValue([]);
    await getUserSummary('tourist');
    expect((await peekUserSummary('tourist'))?.value.problems).toEqual([]);
  });

  it('read the summary getUserSummary stored and make the next read ask again, whatever the case of the handle', async () => {
    callApiMock.mockResolvedValue([]);
    const loaded = await getUserSummary('Tourist');
    expect((await peekUserSummary('tourist'))?.value).toEqual(loaded.value);
    await getUserSummary('Tourist');
    expect(callApiMock).toHaveBeenCalledTimes(1);
    await forgetUserSummary('TOURIST');
    const old = await peekUserSummary('tourist');
    expect(old?.value).toEqual(loaded.value);
    // The problem page reads again when the summary is older than 10 minutes.
    expect(Date.now() - (old?.at ?? Date.now())).toBeGreaterThanOrEqual(10 * MINUTE_MS);
    await getUserSummary('Tourist');
    expect(callApiMock).toHaveBeenCalledTimes(2);
  });
});

describe('getContestProblems', () => {
  const START = new Date('2026-12-22T10:00:00Z');
  const later = (ms: number): unknown => vi.setSystemTime(START.getTime() + ms);
  const sent = (contestId: number, index: string, name: string): unknown => ({
    problem: { contestId, index, name, rating: 1700, tags: ['dp'] },
  });

  beforeEach(() => {
    fakeBrowser.reset();
    callApiMock.mockReset();
    vi.useFakeTimers({ toFake: ['Date'], now: START });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('finds the problems that the newest submissions name, and says that some can be missing', async () => {
    callApiMock.mockResolvedValue([
      sent(2280, 'C', 'Third'),
      sent(2280, 'A', 'First'),
      sent(2280, 'C', 'Third'),
      sent(2279, 'A', 'Of the other half'),
    ] as never);
    const contest = await getContestProblems(2280);
    expect(contest).toEqual({
      name: '',
      problems: [
        { index: 'A', name: 'First', rating: 1700, tags: ['dp'] },
        { index: 'C', name: 'Third', rating: 1700, tags: ['dp'] },
      ],
      isWhole: false,
      askedAtMs: START.getTime(),
    });
    expect(callApiMock.mock.calls).toEqual([
      ['contest.status', { contestId: 2280, from: 1, count: 500 }, { askedBy: 'background' }],
    ]);
    later(30 * DAY_MS - 1);
    await getContestProblems(2280);
    expect(callApiMock).toHaveBeenCalledTimes(1);
    later(30 * DAY_MS);
    await getContestProblems(2280);
    expect(callApiMock).toHaveBeenCalledTimes(2);
  });

  it('asks nothing when a page of the contest was open, and keeps that list when it opens during the call', async () => {
    const page = { contestId: 2280, name: 'Round', problems: [{ index: 'A', name: 'First' }] };
    await rememberContestPage(page);
    expect(await getContestProblems(2280)).toMatchObject({ isWhole: true, name: 'Round' });
    expect(callApiMock).not.toHaveBeenCalled();
    callApiMock.mockImplementation(async () => {
      await fakeBrowser.storage.local.set({
        'cache:contestList:2281': (await fakeBrowser.storage.local.get('cache:contestList:2280'))[
          'cache:contestList:2280'
        ],
      });
      return [sent(2281, 'B', 'Second')] as never;
    });
    expect(await getContestProblems(2281)).toMatchObject({ isWhole: true, problems: [{ index: 'A' }] });
  });

  it('keeps a refusal for 24 hours, with what was known before it', async () => {
    await rememberContestPage({ contestId: 2280, name: 'Round', problems: [] });
    callApiMock.mockRejectedValue(new OutsideTextError('contestId: You have to be authenticated to use this method'));
    expect(await getContestProblems(2280)).toMatchObject({ refused: true, name: 'Round', problems: [] });
    later(DAY_MS - 1);
    await getContestProblems(2280);
    expect(callApiMock).toHaveBeenCalledTimes(1);
    later(DAY_MS);
    await getContestProblems(2280);
    expect(callApiMock).toHaveBeenCalledTimes(2);
  });

  it('never takes a busy Codeforces for a refusal', async () => {
    callApiMock.mockRejectedValue(new Error('Codeforces API is busy. Try again in a minute.'));
    await expect(getContestProblems(2280)).rejects.toThrow('busy');
    expect((await peekContestProblems([2280])).size).toBe(0);
  });
});

describe('getGymInfo', () => {
  const START = new Date('2026-12-22T10:00:00Z');
  const later = (ms: number): unknown => vi.setSystemTime(START.getTime() + ms);
  const gym = { id: 100_001, name: 'Winter Camp', phase: 'FINISHED', durationSeconds: 18_000, startTimeSeconds: 7 };

  beforeEach(() => {
    fakeBrowser.reset();
    callApiMock.mockReset().mockResolvedValue([gym] as never);
    vi.useFakeTimers({ toFake: ['Date'], now: START });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the public gyms once in 7 days, and never again for a private gym it does not hold', async () => {
    expect(await getGymInfo([100_001, 500_123])).toEqual({ 100001: [18_000, 7, 'Winter Camp', 1] });
    expect(callApiMock.mock.calls).toEqual([['contest.list', { gym: true }, { askedBy: 'view' }]]);
    later(3 * DAY_MS);
    await getGymInfo([500_123]);
    expect(callApiMock).toHaveBeenCalledTimes(1);
    later(7 * DAY_MS);
    await getGymInfo([500_123]);
    expect(callApiMock).toHaveBeenCalledTimes(2);
  });

  it('asks a day later for a gym that nobody wanted before', async () => {
    await getGymInfo([100_001]);
    later(DAY_MS - 1);
    await getGymInfo([100_002]);
    expect(callApiMock).toHaveBeenCalledTimes(1);
    later(DAY_MS);
    await getGymInfo([100_002]);
    expect(callApiMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the gyms it knows through a refusal, and asks again a day later', async () => {
    await getGymInfo([100_001]);
    later(DAY_MS);
    callApiMock.mockRejectedValue(new OutsideTextError('gym: no'));
    expect(await getGymInfo([100_002])).toHaveProperty('100001');
    await getGymInfo([100_002]);
    expect(callApiMock).toHaveBeenCalledTimes(2);
    later(2 * DAY_MS);
    await getGymInfo([100_002]);
    expect(callApiMock).toHaveBeenCalledTimes(3);
  });
});

describe('the practice snapshot', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('comes back as it was stored, one per user, whatever the case of the handle', async () => {
    await storePracticeSnapshot('Tourist', PRACTICE_LOG_FIXTURE);
    expect((await peekPracticeSnapshot('tourist'))?.value).toEqual(PRACTICE_LOG_FIXTURE);
    await storePracticeSnapshot('TOURIST', { ...PRACTICE_LOG_FIXTURE, firstDraw: 1 });
    expect((await peekPracticeSnapshot('tourist'))?.value.firstDraw).toBe(1);
    expect(await peekPracticeSnapshot('other')).toBeNull();
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual(['cache:practice2:tourist']);
  });
});

describe('getOfficialTotals', () => {
  const route = { kind: 'contest', contestId: 1 } as const;
  const HEAD = '<tr><th>#</th><th>Who</th><th><a href="/contest/1/problem/A">A</a></th></tr>';
  const PERSON = '<tr><td>1</td><td>ann</td><td><span>+2</span><span>00:31</span></td></tr>';
  const TOTALS =
    '<tr class="standingsStatisticsRow"><td></td><td>Accepted</td><td><span>13303</span><br><span>13678</span></td></tr>';
  const answerStandings = (rows: string, status = 200): void => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(`<table class="standings">${rows}</table>`, { status }))),
    );
  };
  beforeEach(() => {
    fakeBrowser.reset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the accepted and tried counts from the statistics row', async () => {
    answerStandings(HEAD + PERSON + TOTALS);
    expect((await getOfficialTotals(route, true)).value).toEqual({ A: [13303, 13678], _n: 1 });
  });

  it.each([
    ['has no statistics row', HEAD + PERSON, 200],
    ['names the row only in a script', `${HEAD}${PERSON}<script>'class="standingsStatisticsRow"'</script>`, 200],
    ['comes with an error', HEAD + PERSON + TOTALS, 503],
  ])('rejects and stores nothing when the page %s', async (_name, rows, status) => {
    answerStandings(rows, status);
    await expect(getOfficialTotals(route, true)).rejects.toThrow();
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
  });
});
