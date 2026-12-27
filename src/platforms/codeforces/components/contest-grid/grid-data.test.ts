import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OutsideTextError } from '@/core/features/error-log';
import type { CallOptions } from '@/platforms/codeforces/api/client';
import { forgetUserSummary, rememberContestPage } from '@/platforms/codeforces/api/queries';
import { parseContestName } from '@/platforms/codeforces/contest-name';

import { siblingLabel } from './contest-grid';
import { type GridData, type GridLoad, loadGridData } from './grid-data';
import { type GridContest, gridRow } from './model';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn<(method: string, params: unknown) => Promise<unknown>>() }));
// The answers are made up, the pace of the requests is the real one.
vi.mock('@/platforms/codeforces/api/client', async () => {
  const { asWorkOfView, inBackground } = await import('@/platforms/codeforces/request-pace');
  return {
    callApi: (method: string, params: unknown, options: CallOptions) =>
      options.askedBy === 'background'
        ? inBackground(() => callApi(method, params), options)
        : asWorkOfView(() => callApi(method, params)),
  };
});

const contest = (id: number): GridContest => ({
  id,
  name: parseContestName(`Codeforces Round ${String(id)} (Div. 3)`),
  start: String(id),
});
const CONTESTS = [contest(2003), contest(2002), contest(2001)];

const problem = (contestId: number, index: string): object => ({ contestId, index, name: `${index} of it`, tags: [] });

/** When the submissions of a contest were asked for, to find its problems. */
let listCalls: [contestId: number, at: number][] = [];
let refuse = false;
let statusCalls = 0;
let refuseStatus = false;
let running: AbortController[] = [];

function answer(method: string, params: unknown): Promise<unknown> {
  switch (method) {
    case 'problemset.problems':
      // The problemset misses two of the three contests.
      return Promise.resolve({ problems: [problem(2001, 'A'), problem(2001, 'B')], problemStatistics: [] });
    case 'user.status':
      statusCalls++;
      return refuseStatus ? Promise.reject(new Error('busy')) : Promise.resolve([]);
    case 'contest.status': {
      const { contestId } = params as { contestId: number };
      listCalls.push([contestId, Date.now()]);
      if (refuse)
        return Promise.reject(new OutsideTextError('contestId: You have to be authenticated to use this method'));
      return Promise.resolve([{ problem: problem(contestId, 'A') }]);
    }
    default:
      return Promise.reject(new Error(method));
  }
}

function load(onScreen = [2003, 2002, 2001]): { readonly grid: GridLoad; readonly last: () => GridData | undefined } {
  const stop = new AbortController();
  running.push(stop);
  let last: GridData | undefined;
  const grid = loadGridData(CONTESTS, 'me', siblingLabel, {
    signal: stop.signal,
    onChange: (data) => {
      last = data;
    },
  });
  grid.showContests(onScreen, true);
  return { grid, last: () => last };
}

const listOf = (data: GridData | undefined, id: number): string | undefined =>
  data && gridRow(contest(id), [], data.sources).list;

describe('what the grid loads', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fakeBrowser.reset();
    localStorage.clear();
    callApi.mockReset().mockImplementation(answer);
    listCalls = [];
    refuse = false;
    [statusCalls, refuseStatus] = [0, false];
    running = [];
  });

  afterEach(() => {
    for (const stop of running) stop.abort();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('asks only for the lists the problemset misses, one at a time and 3 seconds apart, and never twice', async () => {
    const { last } = load();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(listCalls.map(([id]) => id)).toEqual([2003, 2002]);
    expect(listCalls[1]![1] - listCalls[0]![1]).toBeGreaterThanOrEqual(3000);
    expect(listOf(last(), 2003)).toBe('partial');
    running[0]?.abort();
    callApi.mockClear();
    const again = load();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(callApi).not.toHaveBeenCalled();
    expect(listOf(again.last(), 2002)).toBe('partial');
  });

  it('asks nothing for a contest whose own page was open, and shows its whole list', async () => {
    await rememberContestPage({ contestId: 2003, name: 'Round', problems: [{ index: 'A', name: 'First' }] });
    const { last } = load([2003]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listCalls).toEqual([]);
    expect(listOf(last(), 2003)).toBe('complete');
  });

  it('does not ask again within a day for a list Codeforces refused', async () => {
    refuse = true;
    const { last } = load([2003]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listCalls).toHaveLength(1);
    expect(listOf(last(), 2003)).toBe('none');
    running[0]?.abort();
    load([2003]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listCalls).toHaveLength(1);
    running[1]?.abort();
    await vi.advanceTimersByTimeAsync(86_400_000);
    load([2003]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listCalls).toHaveLength(2);
  });

  it('tells "not known" apart from "nothing solved", and asks again on Retry', async () => {
    refuseStatus = true;
    const { grid, last } = load([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(last()?.submissions).toBe('failed');
    expect(last()?.sources.attempts).toBeNull();
    refuseStatus = false;
    grid.retry();
    expect(last()?.submissions).toBe('loading');
    await vi.advanceTimersByTimeAsync(0);
    expect(last()?.submissions).toBe('known');
    expect(last()?.sources.attempts).toEqual(new Map());
  });

  it('reads the submissions again when the tab shows, at most once in 5 minutes', async () => {
    const show = async (after: number): Promise<void> => {
      await vi.advanceTimersByTimeAsync(after);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    };
    const { grid, last } = load([]);
    await show(1000);
    expect(statusCalls).toBe(1);
    await show(60_000);
    expect(statusCalls).toBe(1);
    await show(300_000);
    expect(statusCalls).toBe(2);
    expect(last()?.oldSince).toBeNull();
    const loadedAt = Date.now();
    refuseStatus = true;
    await show(300_000);
    await show(60_000);
    expect(statusCalls).toBe(3);
    expect(last()?.submissions).toBe('known');
    expect(last()?.oldSince).toBe(loadedAt);
    refuseStatus = false;
    grid.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(statusCalls).toBe(4);
    expect(last()?.oldSince).toBeNull();
  });

  it('reads them again after a submission from another tab, and keeps the cells until the answer', async () => {
    const { last } = load([]);
    await vi.advanceTimersByTimeAsync(1000);
    await forgetUserSummary('me');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(last()?.submissions).toBe('known');
    await vi.advanceTimersByTimeAsync(0);
    expect(statusCalls).toBe(2);
    expect(last()?.submissions).toBe('known');
  });

  it('asks for no contest that is off the screen', async () => {
    const { grid } = load([2001]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listCalls).toEqual([]);
    grid.showContests([2002], true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listCalls.map(([id]) => id)).toEqual([2002]);
  });

  it('keeps two tabs 3 seconds apart through a lock', async () => {
    const queues = new Map<string, Promise<unknown>>();
    const request = vi.fn((name: string, ...rest: unknown[]) => {
      const turn = (queues.get(name) ?? Promise.resolve()).then(rest.at(-1) as () => unknown);
      queues.set(
        name,
        turn.catch(() => undefined),
      );
      return turn;
    });
    vi.stubGlobal('navigator', { locks: { request, query: () => Promise.resolve({ held: [], pending: [] }) } });
    load([2003]);
    load([2002]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(listCalls).toHaveLength(2);
    expect(listCalls[1]![1] - listCalls[0]![1]).toBeGreaterThanOrEqual(3000);
    expect(request.mock.calls.filter(([name]) => name === 'overclock-contest-lists')).toHaveLength(2);
  });

  it('leaves the lists for the next visit when Codeforces does not answer', async () => {
    callApi.mockImplementation((method, params) => {
      if (method !== 'contest.status') return answer(method, params);
      listCalls.push([0, Date.now()]);
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    const { last } = load();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(listCalls).toHaveLength(1);
    expect(listOf(last(), 2003)).toBe('partial');
  });
});
