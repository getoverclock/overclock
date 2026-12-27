import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OutsideTextError } from '@/core/features/error-log';
import { loadUpcomingContests } from '@/platforms/codeforces/features/command-palette/next-contest';

import {
  getContestInfo,
  getContestProblems,
  getGymInfo,
  getLeaderboardPeople,
  getProblemset,
  getRatingHistory,
  getRecentPosts,
  getUserCardInfo,
  getUserInfo,
  getUsersInfo,
  getUserSummary,
} from './queries';

/** The words of Codeforces for a refused standings call, with HTTP 400. Any method may be closed the same way. */
const REFUSAL =
  'contestId: Non-gym contest standings for non-admin users are available only via anonymous GET requests with no extra parameters: https://codeforces.com/api/contest.standings?contestId=<id>';

interface ApiCall {
  readonly method: string;
  readonly query: string;
  readonly run: () => Promise<unknown>;
  /** The answer of Codeforces that holds nothing. */
  readonly empty: unknown;
  readonly whenEmpty: unknown;
  /** What a caller gets when Codeforces refuses and nothing is stored; without it the call rejects with the reason. */
  readonly whenRefused?: unknown;
  /** Asked while nobody waits, so it never goes twice. */
  readonly isBackground?: true;
}

const noProblems = { name: '', problems: [], isWhole: false, askedAtMs: expect.any(Number) as number };

/** Every call that `queries.ts` makes, and the one of the palette. */
const CALLS: readonly ApiCall[] = [
  {
    method: 'user.status',
    query: 'handle=me',
    run: () => getUserSummary('me').then(({ value }) => value.totalSubmissions),
    empty: [],
    whenEmpty: 0,
  },
  { method: 'user.info', query: 'handles=me', run: () => valueOf(getUserInfo('me')), empty: [], whenEmpty: null },
  { method: 'user.info', query: 'handles=me', run: () => valueOf(getUserCardInfo('me')), empty: [], whenEmpty: null },
  { method: 'user.info', query: 'handles=a%3Bb', run: () => getUsersInfo(['a', 'b']), empty: [], whenEmpty: [] },
  {
    method: 'user.info',
    query: 'handles=a',
    run: () => getLeaderboardPeople(['a']),
    empty: [],
    whenEmpty: new Map([['a', { name: '', joinYear: null }]]),
  },
  { method: 'user.rating', query: 'handle=me', run: () => valueOf(getRatingHistory('me')), empty: [], whenEmpty: [] },
  {
    method: 'problemset.problems',
    query: '',
    run: () => valueOf(getProblemset()),
    empty: { problems: [], problemStatistics: [] },
    whenEmpty: [],
  },
  { method: 'contest.list', query: 'gym=false', run: () => valueOf(getContestInfo()), empty: [], whenEmpty: {} },
  { method: 'contest.list', query: 'gym=false', run: loadUpcomingContests, empty: [], whenEmpty: [] },
  {
    method: 'contest.list',
    query: 'gym=true',
    run: () => getGymInfo([100_001]),
    empty: [],
    whenEmpty: {},
    whenRefused: {},
  },
  {
    method: 'contest.status',
    query: 'contestId=2280&from=1&count=500',
    run: () => getContestProblems(2280),
    empty: [],
    whenEmpty: noProblems,
    whenRefused: { ...noProblems, refused: true },
    isBackground: true,
  },
  {
    method: 'recentActions',
    query: 'maxCount=100',
    run: () => valueOf(getRecentPosts('me')),
    empty: [],
    whenEmpty: [],
  },
];

/** `queries.ts`, and features that ask at the moment they show the answer. */
const DIRECT_CALLERS = [
  'platforms/codeforces/api/queries.ts',
  'platforms/codeforces/features/command-palette/next-contest.ts',
  'platforms/codeforces/features/problem-page/find-sent-submission.ts',
  'platforms/codeforces/features/problem-page/solutions-sidebar.ts',
  'platforms/codeforces/live-poller.ts',
];

const valueOf = <T>(result: Promise<{ readonly value: T }>): Promise<T> => result.then(({ value }) => value);

const SRC = join(import.meta.dirname, '../../..');
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });

const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

let testStart = Date.parse('2026-12-26T12:00:00Z');

describe.each(CALLS)('$method?$query', ({ method, query, run, empty, whenEmpty, whenRefused, isBackground }) => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    // The page remembers a refusal for 5 minutes, so each test starts an hour after the one before.
    vi.useFakeTimers({ now: (testStart += 3_600_000) });
    vi.stubGlobal('fetch', request);
    request.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('takes a refusal as final: one request, and the reason or an honest "not known"', async () => {
    request.mockImplementation(() => Promise.resolve(answer({ status: 'FAILED', comment: REFUSAL }, 400)));
    const result = run().catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    if (whenRefused === undefined) expect(await result).toEqual(new OutsideTextError(REFUSAL));
    else expect(await result).toEqual(whenRefused);
    expect(request.mock.calls.map(([url]) => url)).toEqual([`/api/${method}${query && `?${query}`}`]);
  });

  it('takes an empty answer as one', async () => {
    request.mockImplementation(() => Promise.resolve(answer({ status: 'OK', result: empty })));
    const result = run();
    await vi.runAllTimersAsync();
    expect(await result).toEqual(whenEmpty);
    expect(request.mock.calls[0]?.[1]?.credentials).toBe('omit');
    expect(request).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'says that the call limit is exceeded',
      () => Promise.resolve(answer({ status: 'FAILED', comment: 'Call limit exceeded' })),
    ],
    ['is busy', () => Promise.resolve(answer({}, 503))],
    [
      'never answers',
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    ],
  ])('when Codeforces %s, asks at most once more, 3 s or more later, and stores nothing', async (_what, respond) => {
    const sentAt: number[] = [];
    request.mockImplementation((url: string, init?: RequestInit) => {
      sentAt.push(Date.now());
      return respond(url, init);
    });
    const result = run().catch((error: unknown) => String(error));
    await vi.runAllTimersAsync();
    expect(await result).toContain('Codeforces API is busy');
    expect(sentAt).toHaveLength(isBackground ? 1 : 2);
    for (const [i, at] of sentAt.entries()) if (i) expect(at - (sentAt[i - 1] ?? 0)).toBeGreaterThanOrEqual(3000);
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
  });
});

describe('the table above', () => {
  const callsIn = (file: string): string[] =>
    [...readFileSync(file, 'utf8').matchAll(/\bcallApi\(\s*'([\w.]+)'/g)].map(([, method = '']) => method);

  it('holds every method that queries.ts asks for', () => {
    const asked = new Set(callsIn(join(SRC, 'platforms/codeforces/api/queries.ts')));
    expect([...asked].toSorted()).toEqual([...new Set(CALLS.map(({ method }) => method))].toSorted());
  });

  it('is passed by only for the direct callers that are named', () => {
    const direct = sourceFiles(SRC)
      .filter((file) =>
        /import .*\bcallApi\b.* from '(?:@\/platforms\/codeforces\/api|\.(?:\/api)?)\/client'/.test(
          readFileSync(file, 'utf8'),
        ),
      )
      .map((file) => relative(SRC, file));
    expect(direct.toSorted()).toEqual(DIRECT_CALLERS);
  });

  it('has no call for contest.standings, which Codeforces refuses since April 2026', () => {
    const hits = sourceFiles(SRC).filter((file) => callsIn(file).includes('contest.standings'));
    expect(hits).toEqual([]);
  });
});
