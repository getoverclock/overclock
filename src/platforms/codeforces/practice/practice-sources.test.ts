import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OutsideTextError } from '@/core/features/error-log';
import { CACHE_KEPT_MS, deleteExpiredCacheEntries } from '@/core/storage/cache';

import type { ApiParams, CallOptions } from '../api/client';
import { rememberFavourites } from '../api/favourites';
import { getRatingHistory, rememberContestPage } from '../api/queries';
import type { ApiMethod, Contest, Problem, Submission } from '../api/types';
import { restoreNote } from '../notes/saved-notes';
import { STORAGE_KEYS } from '../storage-keys';
import { OUTSIDE_CONTEST_SECONDS } from '../submission-summary';
import type { PracticeLog } from './practice-log';
import {
  loadPracticeLog,
  type PracticeLoad,
  type PracticeStatus,
  readPracticeSnapshot,
  readPracticeUi,
  storePracticeUi,
} from './practice-sources';

const callApiMock = vi.hoisted(() => vi.fn<(method: ApiMethod, params: ApiParams) => Promise<unknown>>());
// The answers are made up, the pace of the requests is the real one.
vi.mock('../api/client', async () => {
  const { asWorkOfView, inBackground } = await import('../request-pace');
  return {
    callApi: (method: ApiMethod, params: ApiParams, options: CallOptions) =>
      options.askedBy === 'background'
        ? inBackground(() => callApiMock(method, params), options)
        : asWorkOfView(() => callApiMock(method, params)),
  };
});

const NOW = new Date(2026, 11, 22, 20);
const SECOND = 1000;
const HOUR = 3600;
const DAY_MS = 24 * HOUR * SECOND;
const nowSeconds = NOW.getTime() / 1000;

let submissions: Submission[] = [];
let contests: Contest[] = [];
let problems: Problem[] = [];
let refused = new Set<number>();
let gyms: Contest[] = [];
let calls: { method: ApiMethod; contestId: unknown; gym: unknown; at: number }[] = [];

const problemOf = (contestId: number, index: string): Problem => ({
  contestId,
  index,
  name: `Problem ${contestId.toString()}${index}`,
  rating: 1500,
  tags: ['greedy', 'math'],
});

function submit(contestId: number, index: string, start: number, inRun = true): void {
  submissions.push({
    id: submissions.length + 1,
    creationTimeSeconds: start + 600,
    relativeTimeSeconds: inRun ? 600 : OUTSIDE_CONTEST_SECONDS,
    problem: problemOf(contestId, index),
    author: { members: [{ handle: 'me' }], participantType: inRun ? 'VIRTUAL' : 'PRACTICE', ghost: false },
    programmingLanguage: 'C++',
    verdict: 'OK',
    passedTestCount: 1,
    timeConsumedMillis: 1,
    memoryConsumedBytes: 1,
  });
}

/** A round the problemset lists in full. */
function addRound(id: number, startTimeSeconds: number): void {
  contests.push({
    id,
    name: `Round ${id.toString()}`,
    type: 'CF',
    phase: 'FINISHED',
    frozen: false,
    durationSeconds: 2 * HOUR,
    startTimeSeconds,
  });
  problems.push(problemOf(id, 'A'), problemOf(id, 'B'));
}

/** The second of two rounds that start together: the problemset lists only problem A under it. */
function addSecondHalf(id: number, startTimeSeconds: number): void {
  addRound(id - 1000, startTimeSeconds);
  addRound(id, startTimeSeconds);
  problems = problems.filter((problem) => problem.contestId !== id || problem.index === 'A');
  submit(id, 'A', startTimeSeconds);
}

const methods = (): ApiMethod[] => calls.map((call) => call.method);
const askedLists = (): unknown[] =>
  calls.filter((call) => call.method === 'contest.status').map((call) => call.contestId);

let closers: AbortController[] = [];
function open(options: { handle?: string; force?: boolean } = {}): {
  changes: [PracticeLog, PracticeStatus][];
  load: PracticeLoad;
  close: () => void;
} {
  const controller = new AbortController();
  closers.push(controller);
  const changes: [PracticeLog, PracticeStatus][] = [];
  const load = loadPracticeLog(options.handle ?? 'Me', {
    force: options.force ?? false,
    signal: controller.signal,
    onChange: (log, status) => changes.push([log, status]),
  });
  return {
    changes,
    load,
    close: () => {
      controller.abort();
    },
  };
}

const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(async () =>
    Object.keys(await fakeBrowser.storage.local.get(null)),
  );
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  submissions = [];
  contests = [];
  problems = [];
  refused = new Set();
  gyms = [];
  calls = [];
  closers = [];
  localStorage.clear();
  callApiMock.mockReset().mockImplementation((method, params) => {
    const contestId = params.contestId;
    calls.push({ method, contestId, gym: params.gym, at: Date.now() });
    if (method === 'user.status') return Promise.resolve(submissions);
    if (method === 'contest.list') return Promise.resolve(params.gym ? gyms : contests);
    if (method === 'problemset.problems') return Promise.resolve({ problems, problemStatistics: [] });
    if (method === 'user.rating') return Promise.resolve([]);
    if (refused.has(Number(contestId)))
      return Promise.reject(new OutsideTextError('contestId: You have to be authenticated to use this method'));
    return Promise.resolve([
      { problem: problemOf(Number(contestId), 'B') },
      { problem: problemOf(Number(contestId), 'A') },
    ]);
  });
});

afterEach(() => {
  for (const controller of closers) controller.abort();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('loading the log', () => {
  beforeEach(() => {
    addRound(100, nowSeconds - 48 * HOUR);
    submit(100, 'A', nowSeconds - 24 * HOUR);
  });

  it('makes 3 calls on a first visit, in order, and draws the log after the first', async () => {
    const { changes } = open();
    await pass(10 * SECOND);
    expect(methods()).toEqual(['user.status', 'contest.list', 'problemset.problems']);
    const rows = changes.map(([log]) => log.days[0]?.items[0]);
    expect(rows).toMatchObject([
      { name: null, listComplete: false, marks: [{ index: 'A', state: 'in' }] },
      { name: 'Round 100', listComplete: false },
      { name: 'Round 100', listComplete: true, marks: [{ index: 'A' }, { index: 'B', state: 'untried' }] },
    ]);
  });

  it('makes no call on a visit within 5 minutes and one after that', async () => {
    const first = open();
    await pass(10 * SECOND);
    first.close();
    calls = [];
    const second = open();
    await pass(10 * SECOND);
    expect(calls).toEqual([]);
    expect(second.changes).toHaveLength(1);
    second.close();
    await pass(5 * 60 * SECOND);
    open();
    await pass(10 * SECOND);
    expect(methods()).toEqual(['user.status']);
  });

  it('reads the submissions again on Reload', async () => {
    open();
    await pass(10 * SECOND);
    calls = [];
    open({ force: true });
    await pass(10 * SECOND);
    expect(methods()).toEqual(['user.status']);
  });

  it('keeps the stored log as stale when a reload fails, and gives the reason when nothing is stored', async () => {
    callApiMock.mockRejectedValueOnce(new Error('handle: not found'));
    const failed = open();
    await pass(10 * SECOND);
    expect(failed.changes.at(-1)?.[1]).toEqual({ loadedAt: null, stale: false, error: 'handle: not found' });
    expect(await readPracticeSnapshot('me')).toBeNull();
    open();
    await pass(10 * SECOND);
    callApiMock.mockRejectedValueOnce(new Error('busy'));
    const reloaded = open({ force: true });
    await pass(10 * SECOND);
    expect(reloaded.changes.at(-1)?.[1]).toMatchObject({ stale: true, error: null });
    expect(reloaded.changes.at(-1)?.[0].days).toHaveLength(1);
  });

  it('gives the reason when the browser storage cannot be read, so the view never waits for good', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockRejectedValue(new Error('storage is gone'));
    const { changes } = open();
    await pass(10 * SECOND);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.[1].error).toBe('storage is gone');
  });

  it('lists what was worked on, noted or planned without a call when signed out and the problemset is stored', async () => {
    await restoreNote('100B', { text: 'secret idea', t: Date.now(), name: 'B. From the page' });
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.timer('100A', '')]: { spent: 1_260_000, since: null, startedAt: Date.now() },
      [STORAGE_KEYS.practiceChoices]: {
        '100C': { at: Date.now(), retryOn: '2027-01-01' },
        '100D': { at: Date.now() },
      },
    });
    open();
    await pass(10 * SECOND);
    calls = [];
    const { changes } = open({ handle: '' });
    await pass(10 * SECOND);
    expect(calls).toEqual([]);
    const log = changes.at(-1)?.[0];
    expect(log?.open.map((item) => item.key).sort()).toEqual(['100A', '100B', '100C']);
    expect(log?.notes).toEqual({ total: 1, notReviewed: 1 });
    expect(JSON.stringify(log)).not.toContain('secret idea');
  });

  it('reads saved states from the browser only', async () => {
    await rememberFavourites('me', [{ contestId: 100, index: 'A', entityId: '1', saved: true }], Date.now());
    const { changes } = open();
    await pass(10 * SECOND);
    const log = changes.at(-1)?.[0];
    expect(log?.anySaved).toBe(true);
    expect(log?.days[0]?.items[0]).toMatchObject({ marks: [{ saved: true }, { saved: null }] });
  });

  it('reports and requests nothing after the view closed', async () => {
    const { changes, close } = open();
    close();
    await pass(30 * SECOND);
    expect(changes).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe('background calls for problem lists', () => {
  it('ask once per round, first for the Continue line, then newest first, 3 s or more apart', async () => {
    addSecondHalf(2000, nowSeconds - 48 * HOUR);
    addSecondHalf(2001, nowSeconds - 20 * HOUR);
    addSecondHalf(2002, nowSeconds - 30 * 24 * HOUR);
    open();
    await pass(60 * SECOND);
    expect(askedLists()).toEqual([2001, 2000, 2002]);
    const times = calls.map((call) => call.at);
    for (const [i, call] of calls.entries()) {
      if (call.method === 'contest.status') expect(call.at - (times[i - 1] ?? 0)).toBeGreaterThanOrEqual(3000);
    }
  });

  it('show the problems they find, without a total, and let the Continue line name the next one', async () => {
    addSecondHalf(2000, nowSeconds - 48 * HOUR);
    const { changes } = open();
    await pass(20 * SECOND);
    const log = changes.at(-1)?.[0];
    expect(log?.days[0]?.items[0]).toMatchObject({
      listComplete: false,
      marks: [
        { index: 'A', state: 'in' },
        { index: 'B', state: 'untried' },
      ],
    });
  });

  it('are not made for a round whose own page was open', async () => {
    addSecondHalf(2000, nowSeconds - 48 * HOUR);
    await rememberContestPage({
      contestId: 2000,
      name: 'Round 2000',
      problems: ['A', 'B', 'C'].map((index) => ({ index, name: `Problem 2000${index}` })),
    });
    const { changes } = open();
    await pass(60 * SECOND);
    expect(askedLists()).toEqual([]);
    expect(changes.at(-1)?.[0].days[0]?.items[0]).toMatchObject({ listComplete: true, marks: { length: 3 } });
  });

  it('are not made for a gym or for a round that still runs', async () => {
    submit(100_001, 'A', nowSeconds - 5 * HOUR);
    addSecondHalf(2000, nowSeconds - HOUR);
    contests = contests.map((contest) => ({ ...contest, phase: 'CODING' }));
    open();
    await pass(60 * SECOND);
    expect(askedLists()).toEqual([]);
  });

  it('wait while the query of another part of Overclock is on its way, and 3 s after its answer', async () => {
    addSecondHalf(2000, nowSeconds - 5 * HOUR);
    open();
    await pass(2 * SECOND);
    callApiMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve([] as never);
          }, 4 * SECOND);
        }),
    );
    void getRatingHistory('tourist');
    await pass(6 * SECOND);
    expect(askedLists()).toEqual([]);
    await pass(4 * SECOND);
    expect(askedLists()).toEqual([2000]);
    expect((calls.at(-1)?.at ?? 0) - NOW.getTime()).toBeGreaterThanOrEqual(9 * SECOND);
  });

  it('are at most 20 per opening, a Reload included', async () => {
    for (let i = 0; i < 30; i++) addSecondHalf(2000 + i, nowSeconds - (i + 20) * 1200);
    const first = open();
    await pass(200 * SECOND);
    expect(askedLists()).toHaveLength(20);
    first.close();
    const reloaded = open({ force: true });
    await pass(200 * SECOND);
    expect(askedLists()).toHaveLength(20);
    reloaded.close();
    open();
    await pass(200 * SECOND);
    expect(askedLists()).toHaveLength(30);
  });

  it('reach rows past the first draw only when they scroll into view', async () => {
    for (let i = 0; i < 20; i++) addSecondHalf(2000 + i, nowSeconds - (i * 24 + 5) * HOUR);
    const { load } = open();
    await pass(200 * SECOND);
    expect(askedLists()).toHaveLength(14);
    load.showContests([2018, 2001]);
    await pass(10 * SECOND);
    expect(askedLists().slice(14)).toEqual([2018]);
  });

  it('wait while the tab is hidden', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    addSecondHalf(2000, nowSeconds - 5 * HOUR);
    open();
    await pass(60 * SECOND);
    expect(askedLists()).toEqual([]);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(SECOND);
    expect(askedLists()).toEqual([2000]);
  });

  it('do not ask for a round again for 24 hours after a refusal, and keep its known marks', async () => {
    refused.add(2000);
    addSecondHalf(2000, nowSeconds - 5 * HOUR);
    const first = open();
    await pass(20 * SECOND);
    expect(askedLists()).toEqual([2000]);
    expect(first.changes.at(-1)?.[0].days[0]?.items[0]).toMatchObject({
      listComplete: false,
      marks: [{ index: 'A' }],
    });
    first.close();
    const sameDay = open();
    await pass(60 * SECOND);
    sameDay.close();
    expect(askedLists()).toHaveLength(1);
    await pass(DAY_MS);
    open();
    await pass(20 * SECOND);
    expect(askedLists()).toHaveLength(2);
  });

  it('stop for this opening when Codeforces does not answer', async () => {
    addSecondHalf(2000, nowSeconds - 5 * HOUR);
    addSecondHalf(2001, nowSeconds - 9 * HOUR);
    const answer = callApiMock.getMockImplementation();
    callApiMock.mockImplementation((method, params) =>
      method === 'contest.status'
        ? Promise.reject(new Error('Codeforces API is busy. Try again in a minute.'))
        : (answer?.(method, params) as never),
    );
    open();
    await pass(60 * SECOND);
    expect(callApiMock.mock.calls.filter(([method]) => method === 'contest.status')).toHaveLength(1);
  });
});

describe('the names of gyms', () => {
  const askedGyms = (): number => calls.filter((call) => call.gym === true).length;

  beforeEach(() => {
    submit(100_001, 'A', nowSeconds - 5 * HOUR);
    gyms = [
      { id: 100_001, name: 'Winter Camp', type: 'ICPC', phase: 'FINISHED', frozen: false, durationSeconds: 5 * HOUR },
    ];
  });

  it('come from the list of public gyms, asked for once', async () => {
    const first = open();
    await pass(20 * SECOND);
    expect(first.changes.at(-1)?.[0].days[0]?.items[0]).toMatchObject({ name: 'Winter Camp', listComplete: false });
    first.close();
    await pass(DAY_MS);
    open();
    await pass(20 * SECOND);
    expect(askedGyms()).toBe(1);
  });

  it('come from the page of a private gym, which no list holds, and that list is not asked for again', async () => {
    gyms = [];
    await rememberContestPage({ contestId: 100_001, name: 'Our training', problems: [] });
    const first = open();
    await pass(20 * SECOND);
    expect(first.changes.at(-1)?.[0].days[0]?.items[0]).toMatchObject({ name: 'Our training' });
    first.close();
    await pass(2 * DAY_MS);
    open();
    await pass(20 * SECOND);
    expect(askedGyms()).toBe(1);
  });

  it('are not asked for without a gym in the log', async () => {
    submissions = [];
    addRound(100, nowSeconds - 48 * HOUR);
    submit(100, 'A', nowSeconds - 24 * HOUR);
    open();
    await pass(20 * SECOND);
    expect(askedGyms()).toBe(0);
  });
});

describe('a round that was not judged when the contests were read', () => {
  const askedCatalog = (): number => calls.filter((call) => call.method === 'contest.list').length;

  it('is read again after 10 minutes until it is finished, and then not', async () => {
    addRound(100, nowSeconds - 3 * HOUR);
    submit(100, 'A', nowSeconds - 3 * HOUR);
    const finished = contests;
    contests = contests.map((contest) => ({ ...contest, phase: 'SYSTEM_TEST' }));
    for (const [minutes, asked] of [
      [0, 1],
      [5, 1],
      [6, 2],
      [11, 2],
    ] as const) {
      await pass(minutes * 60 * SECOND);
      if (minutes === 6) contests = finished;
      const view = open();
      await pass(20 * SECOND);
      view.close();
      expect(askedCatalog()).toBe(asked);
    }
  });
});

describe('the stored snapshot', () => {
  beforeEach(() => {
    for (let i = 0; i < 80; i++) submit(100 + i, 'A', nowSeconds - (Math.floor(i / 6) * 24 + 2) * HOUR, false);
    for (let i = 0; i < 80; i++) addRound(100 + i, nowSeconds - (400 + i) * 24 * HOUR);
  });

  it('is the first draw, under 100 KB, with day keys and no label', async () => {
    open();
    await pass(10 * SECOND);
    const snapshot = await readPracticeSnapshot('ME');
    const rows = snapshot?.value.days.flatMap((day) => day.items) ?? [];
    expect(rows).toHaveLength(60);
    expect(snapshot?.value.complete).toBe(false);
    const text = JSON.stringify(snapshot);
    expect(text.length).toBeLessThan(100_000);
    expect(text).not.toMatch(/today|yesterday/i);
  });

  it('is under 100 KB for 60 contest rows of 8 problems', async () => {
    submissions = [];
    problems = [];
    for (let i = 0; i < 60; i++) {
      submit(100 + i, 'A', nowSeconds - (Math.floor(i / 6) * 24 + 5) * HOUR + i);
      problems.push(...Array.from('ABCDEFGH', (index) => problemOf(100 + i, index)));
    }
    open();
    await pass(10 * SECOND);
    const snapshot = await readPracticeSnapshot('me');
    const rows = snapshot?.value.days.flatMap((day) => day.items) ?? [];
    expect(rows).toHaveLength(60);
    expect(rows.every((row) => row.type === 'contest' && row.marks.length === 8)).toBe(true);
    expect(JSON.stringify(snapshot).length).toBeLessThan(100_000);
  });

  it('lives 90 days, through the daily cleanup of expired data, and not longer', async () => {
    const view = open();
    await pass(10 * SECOND);
    view.close();
    vi.setSystemTime(NOW.getTime() + 89 * DAY_MS);
    expect(89 * DAY_MS).toBeGreaterThan(CACHE_KEPT_MS);
    await deleteExpiredCacheEntries();
    expect(await readPracticeSnapshot('me')).not.toBeNull();
    vi.setSystemTime(NOW.getTime() + 91 * DAY_MS);
    await deleteExpiredCacheEntries();
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
  });

  it('needs no call and belongs to one user', async () => {
    const view = open();
    await pass(10 * SECOND);
    view.close();
    calls = [];
    expect(await readPracticeSnapshot('other')).toBeNull();
    expect(await readPracticeSnapshot('')).toBeNull();
    expect((await readPracticeSnapshot('me'))?.value.days[0]?.day).toBe('2026-12-22');
    expect(calls).toEqual([]);
  });
});

describe('the stored filter', () => {
  it('opens on All until one of the three stored filters was chosen', async () => {
    expect(await readPracticeUi()).toEqual({ filter: 'all' });
    await storePracticeUi({ filter: 'contests' });
    expect(await readPracticeUi()).toEqual({ filter: 'contests' });
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.practiceUi]: { filter: 'open' } });
    expect(await readPracticeUi()).toEqual({ filter: 'all' });
  });
});
