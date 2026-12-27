// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  buildFavouriteRequest,
  expectFavourite,
  peekFavourite,
  peekSavedStates,
  readNativeStars,
  refreshContestFavourites,
  rememberFavourites,
  sendFavourite,
} from './favourites';

const inBackground = vi.hoisted(() => vi.fn((ask: () => Promise<unknown>) => ask()));
vi.mock('../request-pace', async (original) => ({ ...(await original<object>()), inBackground }));

const DAY_MS = 24 * 3_600_000;
const START = new Date('2026-12-22T10:00:00Z');
const problemA = { contestId: 2294, index: 'A', basePath: '/contest/2294' };
const problemB = { ...problemA, index: 'B' };

/** A row as Codeforces writes it, whitespace and `entityId` case included (contest.html and favourites.html). */
const row = (href: string, entityId: string, saved: boolean): string => `
  <tr><td class="id"><a href="${href}">
      A </a></td><td><a href="${href}">Domino String</a></td>
  <td class="act"><span class="act-item"><span>
    <img style="cursor: pointer" class="toggle-favourite ${saved ? 'remove' : 'add'}-favourite" data-type="PROBLEM" data-entityId="${entityId}" data-size="16"/>
  </span></span></td></tr>`;
const CONTEST_STAR =
  '<table><tr><td class="bottom"><img class="toggle-favourite add-favourite" data-type="CONTEST" data-entityId="2294"/></td></tr></table>';
const contestPage = (savedA = true): string =>
  `${CONTEST_STAR}<table class="problems">${row('/contest/2294/problem/A', '4553052', savedA)}${row('/contest/2294/problem/B', '4553053', false)}</table>`;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fakeBrowser.reset();
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  fetchMock.mockReset().mockImplementation(() => Promise.resolve(new Response(contestPage())));
  vi.stubGlobal('fetch', fetchMock);
  document.head.innerHTML = '<meta name="X-Csrf-Token" content="tok"/>';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('readNativeStars', () => {
  it('reads problems from contest, gym, problemset and favourites rows and leaves the contest star out', () => {
    document.body.innerHTML = `${contestPage()}<table>${row('/problemset/problem/2297/D2', '4574893', false)}${row('/gym/106905/problem/L', '4574745', true)}</table>`;
    expect(readNativeStars(document)).toEqual([
      { contestId: 2294, index: 'A', entityId: '4553052', saved: true },
      { contestId: 2294, index: 'B', entityId: '4553053', saved: false },
      { contestId: 2297, index: 'D2', entityId: '4574893', saved: false },
      { contestId: 106905, index: 'L', entityId: '4574745', saved: true },
    ]);
  });
});

describe('the favourites request', () => {
  it("is the one Codeforces' own star sends", () => {
    const { url, init } = buildFavouriteRequest('4553052', true, 'tok');
    expect(url).toMatch(/^\/data\/favourite\?rv=[a-z0-9]+$/);
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    expect(init.headers).toMatchObject({ 'X-Csrf-Token': 'tok', 'X-Requested-With': 'XMLHttpRequest' });
    expect(Object.fromEntries(new URLSearchParams(init.body))).toEqual({
      entityId: '4553052',
      type: 'PROBLEM',
      isFavourite: 'true',
      csrf_token: 'tok',
    });
    expect(buildFavouriteRequest('4553052', false, 'tok').init.body).toContain('isFavourite=false');
  });

  it("rejects with Codeforces' reason, on a refusal and without a connection", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ success: 'false', message: 'Too many favourites' }));
    await expect(sendFavourite('1', true)).rejects.toThrow('Too many favourites');
    fetchMock.mockResolvedValueOnce(new Response('the lab is read only', { status: 403 }));
    await expect(sendFavourite('1', true)).rejects.toThrow('Codeforces refused the change.');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(sendFavourite('1', true)).rejects.toThrow('Could not reach Codeforces. Try again.');
    fetchMock.mockResolvedValueOnce(Response.json({ success: 'true' }));
    await expect(sendFavourite('1', true)).resolves.toBeUndefined();
  });
});

describe('a Codeforces that does not answer within 30 s', () => {
  const limit = new AbortController();
  const spyOnTimeout = () => vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
  let timeout: ReturnType<typeof spyOnTimeout>;
  beforeEach(() => {
    timeout = spyOnTimeout();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const expectTimeLimit = (): void => {
    expect(timeout).toHaveBeenCalledWith(30_000);
    expect(fetchMock.mock.lastCall?.[1]?.signal).toBe(limit.signal);
  };

  it('ends the change of a star', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('too slow', 'TimeoutError'));
    await expect(sendFavourite('1', true)).rejects.toThrow('Could not reach Codeforces. Try again.');
    expectTimeLimit();
  });

  it('ends a read that stops inside the page, so the lock of all tabs is free again', async () => {
    const page = new Response('');
    vi.spyOn(page, 'text').mockRejectedValue(new DOMException('too slow', 'TimeoutError'));
    fetchMock.mockResolvedValueOnce(page);
    expect(await refreshContestFavourites('me', problemA)).toBe('failed');
    expectTimeLimit();
  });
});

describe('peekSavedStates', () => {
  it('gives the stored states of many contests by problem key, and never makes a request', async () => {
    const stars = [
      { contestId: 2294, index: 'A', entityId: '1', saved: true },
      { contestId: 2294, index: 'B', entityId: '2', saved: false },
      { contestId: 106905, index: 'L', entityId: '3', saved: true },
    ];
    await rememberFavourites('Me', stars, Date.now());
    expect([...(await peekSavedStates('me', [2294, 106905, 7]))]).toEqual([
      ['2294A', true],
      ['2294B', false],
      ['106905L', true],
    ]);
    expect((await peekSavedStates('other', [2294])).size).toBe(0);
    expect((await peekSavedStates('me', [])).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('refreshContestFavourites', () => {
  it('learns every problem of the contest from one read a day', async () => {
    inBackground.mockClear();
    await refreshContestFavourites('me', problemA);
    await refreshContestFavourites('me', problemB);
    expect(inBackground).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.lastCall?.[0]).toBe('/contest/2294');
    expect(fetchMock.mock.lastCall?.[1]?.credentials).toBe('include');
    expect(await peekFavourite('Me', problemA)).toEqual({ entityId: '4553052', saved: true });
    expect(await peekFavourite('me', problemB)).toEqual({ entityId: '4553053', saved: false });
    expect(await peekFavourite('other', problemA)).toEqual({ entityId: '4553052', saved: null });
  });

  it('reads the states again after a day, but not while the contest runs', async () => {
    await refreshContestFavourites('me', problemA);
    vi.setSystemTime(START.getTime() + DAY_MS + 1);
    await refreshContestFavourites('me', problemA, { contestRunning: true });
    expect(fetchMock).toHaveBeenCalledOnce();
    await refreshContestFavourites('me', problemA);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice on one day after a refusal or for a problem the page does not list', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    await refreshContestFavourites('me', problemA);
    await refreshContestFavourites('me', problemA);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await peekFavourite('me', problemA)).toEqual({ entityId: null, saved: null });
  });

  it('asks again for a click after a failed read, once for two clicks at the same time', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 502 }));
    expect(await refreshContestFavourites('me', problemA)).toBe('failed');
    inBackground.mockClear();
    expect(await refreshContestFavourites('me', problemA, { clicked: true })).toBe('read');
    expect(inBackground).not.toHaveBeenCalled();
    expect(await refreshContestFavourites('me', problemA, { clicked: true })).toBe('skipped');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('checks a state whose request got no answer once at the next visit, inside the daily limit', async () => {
    await refreshContestFavourites('me', problemA);
    await expectFavourite('me', problemA, false);
    expect((await peekFavourite('me', problemA)).saved).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response('', { status: 502 }));
    await refreshContestFavourites('me', problemA);
    await refreshContestFavourites('me', problemA);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await peekFavourite('me', problemA)).saved).toBe(false);
  });

  it('keeps a state the user changed while the page was on its way', async () => {
    fetchMock.mockImplementationOnce(async () => {
      vi.setSystemTime(START.getTime() + 500);
      await rememberFavourites('me', [{ contestId: 2294, index: 'A', entityId: '4553052', saved: false }], Date.now());
      return new Response(contestPage(true));
    });
    await refreshContestFavourites('me', problemA);
    expect((await peekFavourite('me', problemA)).saved).toBe(false);
  });
});

it('stores the stars of a page with many contests in one write', async () => {
  const set = vi.spyOn(fakeBrowser.storage.local, 'set');
  await rememberFavourites(
    'me',
    [2294, 2297, 4].map((contestId) => ({ contestId, index: 'A', entityId: String(contestId), saved: true })),
    Date.now(),
  );
  expect(set).toHaveBeenCalledOnce();
  expect(await peekFavourite('me', { ...problemA, contestId: 4 })).toEqual({ entityId: '4', saved: true });
  set.mockRestore();
});
