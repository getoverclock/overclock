import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';

import { type ApiParams, callApi as sendCall, type CallOptions } from './client';
import type { ApiMethod } from './types';

/** A call for the page on the screen, unless a test says otherwise. */
const forView =
  (send: typeof sendCall) =>
  (method: ApiMethod, params: ApiParams = {}, options: Partial<CallOptions> = {}): Promise<unknown> =>
    send(method, params, { askedBy: 'view', ...options });
const callApi = forView(sendCall);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Settles only when `signal` aborts, as a request to a server that never answers does. */
function untilAborted(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      reject(new DOMException('aborted', 'AbortError'));
    });
  });
}

describe('callApi', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('retries a rate-limited call and returns the result', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 429))
      .mockResolvedValueOnce(jsonResponse({ status: 'OK', result: [{ handle: 'tourist' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const result = callApi('user.info', { handles: 'tourist' });
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual([{ handle: 'tourist' }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/user.info?handles=tourist');
  });

  it('throws the API comment on a failed call', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ status: 'FAILED', comment: 'handle: not found' })));
    const result = callApi('user.rating', { handle: 'nobody' });
    const assertion = expect(result).rejects.toThrow('handle: not found');
    await vi.runAllTimersAsync();
    await assertion;
  });

  it('asks once more when a request never answers, and then runs the next call', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      url.includes('user.rating')
        ? untilAborted(init?.signal)
        : Promise.resolve(jsonResponse({ status: 'OK', result: [{ handle: 'tourist' }] })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const stuck = expect(callApi('user.rating', { handle: 'tourist' })).rejects.toThrow('Codeforces API is busy');
    const next = expect(callApi('user.info', { handles: 'tourist' })).resolves.toEqual([{ handle: 'tourist' }]);
    await vi.runAllTimersAsync();
    await stuck;
    await next;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not ask again when Codeforces forbids the call', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response('<html>Just a moment</html>', { status: 403 })));
    vi.stubGlobal('fetch', fetchMock);
    const result = expect(callApi('user.rating', { handle: 'tourist' })).rejects.toThrow('Codeforces API is busy');
    await vi.runAllTimersAsync();
    await result;
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  describe('after an answer', () => {
    const notFound = (): Response =>
      new Response('not here', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    const never = (_url: string, init?: RequestInit): Promise<Response> => untilAborted(init?.signal);
    const good = (): Response => jsonResponse({ status: 'OK', result: [] });

    it.each<[string, () => Response, string]>([
      ['404 in plain text', notFound, '404'],
      ['400 in HTML', () => new Response('<html></html>', { status: 400 }), '400'],
      [
        'FAILED in JSON',
        () => jsonResponse({ status: 'FAILED', comment: 'handle: not found' }, 400),
        'handle: not found',
      ],
      ['FAILED with status 200', () => jsonResponse({ status: 'FAILED', comment: 'not allowed' }), 'not allowed'],
    ])(
      '%s only this call ends: one request, no rest, and the page does not ask the same soon',
      async (what, answer, words) => {
        // The memory of the page outlives a test.
        const handle = what.replaceAll(' ', '-');
        const fetchMock = vi.fn((url: string) => Promise.resolve(url.includes('user.rating') ? answer() : good()));
        vi.stubGlobal('fetch', fetchMock);
        const ask = async (askedBy: 'view' | 'background' | 'press' | 'verdict'): Promise<void> => {
          const result = expect(callApi('user.rating', { handle }, { askedBy })).rejects.toThrow(words);
          await vi.advanceTimersByTimeAsync(10_000);
          await result;
        };
        await ask('view');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('oc-request-rest')).toBeNull();
        const other = callApi('user.info', { handles: 'tourist' });
        await vi.advanceTimersByTimeAsync(2100);
        await expect(other).resolves.toEqual([]);
        expect(fetchMock).toHaveBeenCalledTimes(2);

        await ask('view');
        await ask('background');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        await ask('press');
        await ask('verdict');
        expect(fetchMock).toHaveBeenCalledTimes(4);
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        await ask('view');
        expect(fetchMock).toHaveBeenCalledTimes(5);
      },
    );

    it('an internal error may be asked again at once, because it can be over', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ status: 'FAILED', comment: 'Internal error' })));
      vi.stubGlobal('fetch', fetchMock);
      for (const calls of [1, 2]) {
        const result = expect(callApi('user.rating', { handle: 'internal' }, { askedBy: 'view' })).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(10_000);
        await result;
        expect(fetchMock).toHaveBeenCalledTimes(calls);
      }
    });

    it.each<[string, (url: string, init?: RequestInit) => Promise<Response>]>([
      ['429', () => Promise.resolve(jsonResponse({}, 429))],
      ['503', () => Promise.resolve(new Response('<html></html>', { status: 503 }))],
      ['403', () => Promise.resolve(new Response('<html></html>', { status: 403 }))],
      [
        'a call limit that is exceeded',
        () => Promise.resolve(jsonResponse({ status: 'FAILED', comment: 'Call limit exceeded' }, 400)),
      ],
      ['no answer', never],
      ['HTML with status 200', () => Promise.resolve(new Response('<html></html>'))],
    ])('%s lets the whole API rest', async (_what, respond) => {
      const fetchMock = vi.fn(respond);
      vi.stubGlobal('fetch', fetchMock);
      const first = expect(callApi('user.rating', { handle: 'a' }, { askedBy: 'verdict' })).rejects.toThrow('busy');
      for (let k = 0; k < 200 && !localStorage.getItem('oc-request-rest'); k++) await vi.advanceTimersByTimeAsync(100);
      await first;
      expect(localStorage.getItem('oc-request-rest')).toContain('"api"');
      fetchMock.mockImplementation(() => Promise.resolve(good()));
      const other = callApi('user.info', { handles: 'tourist' }).catch(() => []);
      await vi.advanceTimersByTimeAsync(2800);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.runAllTimersAsync();
      await expect(other).resolves.toEqual([]);
    });
  });

  it('asks once more when the body of the answer never ends', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve({ status: 200, headers: new Headers(), json: () => untilAborted(init?.signal) }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = expect(callApi('user.rating', { handle: 'tourist' })).rejects.toThrow('Codeforces API is busy');
    await vi.runAllTimersAsync();
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries an answer whose body stops halfway', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_url: string, init?: RequestInit) =>
        Promise.resolve({ status: 200, headers: new Headers(), json: () => untilAborted(init?.signal) }),
      )
      .mockResolvedValueOnce(jsonResponse({ status: 'OK', result: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const result = expect(callApi('user.rating', { handle: 'tourist' })).resolves.toEqual([]);
    await vi.runAllTimersAsync();
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

interface LockRequest {
  readonly mode: LockMode;
  readonly grant: () => void;
  readonly lose: () => void;
}

/** Web Locks as all tabs of one host share them: a line of waiters per name, `mode`, `signal`, `steal` and `query`. */
class SharedLocks {
  private readonly held = new Map<string, LockRequest[]>();
  private readonly lines = new Map<string, LockRequest[]>();

  private listOf(lists: Map<string, LockRequest[]>, name: string): LockRequest[] {
    const list = lists.get(name) ?? [];
    lists.set(name, list);
    return list;
  }

  private grantNext(name: string): void {
    const [held, line] = [this.listOf(this.held, name), this.listOf(this.lines, name)];
    while (line[0] && held.every(({ mode }) => mode === 'shared' && line[0]?.mode === 'shared')) {
      const next = line.shift()!;
      held.push(next);
      next.grant();
    }
  }

  query(): Promise<LockManagerSnapshot> {
    const listed = (lists: Map<string, LockRequest[]>): LockInfo[] =>
      [...lists].flatMap(([name, requests]) => requests.map(({ mode }) => ({ name, mode })));
    return Promise.resolve({ held: listed(this.held), pending: listed(this.lines) });
  }

  request<T>(name: string, options: LockOptions, run: () => Promise<T>): Promise<T> {
    const [held, line] = [this.listOf(this.held, name), this.listOf(this.lines, name)];
    const runInPage = AsyncResource.bind(run);
    return new Promise<T>((resolve, reject) => {
      const drop = (list: LockRequest[]): boolean => {
        const place = list.indexOf(request);
        if (place >= 0) list.splice(place, 1);
        return place >= 0;
      };
      const request: LockRequest = {
        mode: options.mode ?? 'exclusive',
        lose: () => {
          reject(new DOMException('the lock is gone', 'AbortError'));
        },
        grant: () => {
          void Promise.resolve()
            .then(runInPage)
            .then(resolve, reject)
            .finally(() => {
              if (drop(held)) this.grantNext(name);
            });
        },
      };
      if (options.steal) {
        for (const holder of held.splice(0)) holder.lose();
        held.push(request);
        request.grant();
        return;
      }
      if (options.signal?.aborted) {
        request.lose();
        return;
      }
      options.signal?.addEventListener('abort', () => {
        if (!drop(line)) return;
        request.lose();
        this.grantNext(name);
      });
      line.push(request);
      this.grantNext(name);
    });
  }
}

describe('one API limit for all tabs of a host', () => {
  const START = Date.parse('2026-12-25T12:00:00Z');
  let sent: { readonly at: number; readonly url: string; readonly isRefused: boolean }[];
  let visibility: DocumentVisibilityState;

  const useLocks = (locks: SharedLocks | undefined): void => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
  };
  /** A new copy of the module is a new page: its own queue, the same locks, storage and server. */
  const openPage = async (): Promise<typeof callApi> => {
    vi.resetModules();
    return forView((await import('./client')).callApi);
  };
  /** One after the other: imports that run together would share one copy. */
  const openPages = async (count: number): Promise<(typeof callApi)[]> => {
    const pages: (typeof callApi)[] = [];
    while (pages.length < count) pages.push(await openPage());
    return pages;
  };
  const sentAt = (): number[] => sent.map(({ at }) => at);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    localStorage.clear();
    useLocks(new SharedLocks());
    sent = [];
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    // Unlike Date, this clock never steps back.
    const startedAt = performance.now();
    let lastTaken = -Infinity;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const at = performance.now() - startedAt;
        const isRefused = at - lastTaken < 2000;
        if (!isRefused) lastTaken = at;
        sent.push({ at, url, isRefused });
        return Promise.resolve(isRefused ? jsonResponse({}, 503) : jsonResponse({ status: 'OK', result: [] }));
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'locks');
    localStorage.clear();
  });

  it('lets 10 tabs ask 3 times each without a refusal, and the visible tab goes first', async () => {
    const pages = await openPages(10);
    const calls: Promise<unknown>[] = [];
    visibility = 'hidden';
    for (const [tab, call] of pages.slice(1).entries())
      for (let k = 0; k < 3; k++) calls.push(call('user.info', { handles: `hidden-${String(tab)}-${String(k)}` }));
    await vi.advanceTimersByTimeAsync(100);
    visibility = 'visible';
    calls.push(pages[0]!('user.info', { handles: 'visible' }));
    await vi.advanceTimersByTimeAsync(0);
    visibility = 'hidden';
    for (let k = 1; k < 3; k++) calls.push(pages[0]!('user.info', { handles: `later-${String(k)}` }));
    const all = Promise.allSettled(calls);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect((await all).filter(({ status }) => status === 'rejected')).toEqual([]);
    expect(sent.filter(({ isRefused }) => isRefused)).toEqual([]);
    expect(sent).toHaveLength(30);
    expect(sent.find(({ url }) => url.endsWith('=visible'))?.at).toBeLessThanOrEqual(4200);
  });

  it.each([
    ['with Web Locks', () => new SharedLocks()],
    ['without Web Locks', () => undefined],
  ])('sends the calls of one tab at once and then every 2.1 s, %s', async (_name, makeLocks) => {
    useLocks(makeLocks());
    const call = await openPage();
    const all = Promise.all([1, 2, 3].map((k) => call('user.info', { handles: String(k) })));
    await vi.advanceTimersByTimeAsync(4200);
    await all;
    expect(sentAt()).toEqual([0, 2100, 4200]);
  });

  it('waits for the call of the page before in the same tab, whose lock ended with it', async () => {
    await (
      await openPage()
    )('user.info', { handles: 'before' });
    await vi.advanceTimersByTimeAsync(500);
    useLocks(new SharedLocks());
    void (await openPage())('user.info', { handles: 'after' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sentAt()).toEqual([0, 2100]);
  });

  it('waits one interval at most after the clock was set back', async () => {
    const call = await openPage();
    await call('user.info', { handles: 'a' });
    vi.setSystemTime(START - 3_600_000);
    void call('user.info', { handles: 'b' });
    await vi.advanceTimersByTimeAsync(4300);
    expect(sent).toHaveLength(2);
  });

  it('takes the turn for a visible tab after 6 s from a hidden tab that holds it too long', async () => {
    const locks = new SharedLocks();
    useLocks(locks);
    const lost = expect(locks.request('overclock-api', {}, () => new Promise(() => undefined))).rejects.toThrow();
    const call = await openPage();
    void call('user.info', { handles: 'me' });
    await vi.advanceTimersByTimeAsync(5900);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(sentAt()).toEqual([6000]);
    await lost;
  });

  it('asks for the turn again when it was taken away before the call left, and goes on when after', async () => {
    const locks = new SharedLocks();
    useLocks(locks);
    const call = await openPage();
    const first = call('user.info', { handles: 'first' });
    await vi.advanceTimersByTimeAsync(1000);
    const takeAway = (): Promise<unknown> => locks.request('overclock-api', { steal: true }, () => Promise.resolve());
    await takeAway();
    await expect(first).resolves.toEqual([]);
    const second = call('user.info', { handles: 'second' });
    await vi.advanceTimersByTimeAsync(500);
    await takeAway();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(second).resolves.toEqual([]);
    expect(sentAt()).toEqual([0, 2100]);
  });

  it('puts a waiting tab before the hidden ones as soon as the person opens it', async () => {
    const pages = await openPages(6);
    visibility = 'hidden';
    for (const [tab, call] of pages.entries()) void call('user.info', { handles: String(tab) });
    await vi.advanceTimersByTimeAsync(100);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(2100);
    expect(sent).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent.map(({ isRefused }) => isRefused)).toEqual(Array(6).fill(false));
  });

  it('leaves the line when the caller aborts', async () => {
    const first = await openPage();
    const second = await openPage();
    const third = await openPage();
    void first('user.info', { handles: 'first' });
    await vi.advanceTimersByTimeAsync(100);
    const leaving = new AbortController();
    const aborted = expect(second('user.info', { handles: 'second' }, { signal: leaving.signal })).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(100);
    void third('user.info', { handles: 'third' });
    leaving.abort();
    await aborted;
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent.map(({ url }) => url.split('=')[1])).toEqual(['first', 'third']);
    expect(sentAt()).toEqual([0, 2100]);
  });
});

/** One tab: its own copy of the client, its own visibility and focus. */
class Tab {
  static readonly current = new AsyncLocalStorage<Tab>();
  readonly events = new EventTarget();
  private callApi: typeof callApi | undefined;

  constructor(
    readonly name: string,
    public isVisible: boolean,
    public hasFocus = isVisible,
  ) {}

  async load(): Promise<this> {
    vi.resetModules();
    this.callApi = forView((await import('./client')).callApi);
    return this;
  }

  call(what: string, isUrgent = false, beforeSend?: () => Promise<void>): Promise<unknown> {
    return Tab.current.run(this, () =>
      this.callApi!(
        'user.info',
        { handles: `${this.name}-${what}` },
        { askedBy: isUrgent ? 'verdict' : 'view', beforeSend },
      ),
    );
  }

  /** Calls one after the other, each made out of the answer before. */
  async callInTurn(count: number): Promise<void> {
    for (let k = 1; k <= count; k++) await this.call(String(k));
  }

  show(isVisible: boolean): void {
    this.isVisible = isVisible;
    this.hasFocus = isVisible;
    this.events.dispatchEvent(new Event('visibilitychange'));
  }
}

describe('the order of the calls of several tabs', () => {
  let locks: SharedLocks;
  let sent: { readonly at: number; readonly call: string }[];
  const order = (): string[] => sent.map(({ call }) => call);
  const open = (name: string, isVisible: boolean, hasFocus = isVisible): Promise<Tab> =>
    new Tab(name, isVisible, hasFocus).load();
  const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    locks = new SharedLocks();
    sent = [];
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
    const fakeTimeout = globalThis.setTimeout;
    vi.stubGlobal('setTimeout', (run: () => void, ms?: number) => fakeTimeout(AsyncResource.bind(run), ms));
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
      Tab.current.getStore()?.isVisible ? 'visible' : 'hidden',
    );
    vi.spyOn(document, 'hasFocus').mockImplementation(() => Tab.current.getStore()?.hasFocus ?? false);
    vi.spyOn(document, 'addEventListener').mockImplementation((type: string, listener: unknown) => {
      Tab.current.getStore()?.events.addEventListener(type, AsyncResource.bind(listener as () => void));
    });
    const startedAt = Date.now();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        sent.push({ at: Date.now() - startedAt, call: url.split('=')[1]! });
        await new Promise((resolve) => setTimeout(resolve, 300));
        return jsonResponse({ status: 'OK', result: [] });
      }),
    );
  });
  afterEach(() => {
    const gaps = sent.slice(1).map(({ at }, k) => at - sent[k]!.at);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'locks');
    localStorage.clear();
    // The limit of Codeforces holds in every case of this group.
    expect(gaps.filter((gap) => gap < 2100)).toEqual([]);
  });

  it('sends all calls of the visible tab first, and then those of the hidden one', async () => {
    const [seen, hidden] = [await open('seen', true), await open('hidden', false)];
    for (const k of [1, 2, 3]) void hidden.call(String(k));
    void seen.callInTurn(4);
    await pass(60_000);
    expect(order().filter((call) => call.startsWith('seen'))).toHaveLength(4);
    expect(order().slice(0, 4)).toEqual(['seen-1', 'seen-2', 'seen-3', 'seen-4']);
    expect(order().slice(4)).toEqual(['hidden-1', 'hidden-2', 'hidden-3']);
    expect(sent[3]?.at).toBe(3 * 2100);
  });

  it('moves a tab to the front when the person opens it, and back when the person leaves it', async () => {
    const [first, second] = [await open('first', true), await open('second', false)];
    for (const k of [1, 2, 3, 4]) {
      void first.call(String(k));
      void second.call(String(k));
    }
    await pass(2200);
    expect(order()).toEqual(['first-1', 'first-2']);
    first.show(false);
    second.show(true);
    await pass(60_000);
    expect(order().slice(2)).toEqual(['second-1', 'second-2', 'second-3', 'second-4', 'first-3', 'first-4']);
  });

  it('takes turns between two visible windows, the focused one first', async () => {
    const [beside, focused] = [await open('beside', true, false), await open('focused', true)];
    for (const k of [1, 2, 3]) {
      void beside.call(String(k));
      void focused.call(String(k));
    }
    await pass(60_000);
    expect(order()).toEqual(['focused-1', 'beside-1', 'focused-2', 'beside-2', 'focused-3', 'beside-3']);
  });

  it('lets a hidden tab through once in about 30 s while a visible tab never stops', async () => {
    const [seen, hidden, other] = [await open('seen', true), await open('hidden', false), await open('other', false)];
    void seen.callInTurn(100);
    await pass(100);
    void hidden.callInTurn(50);
    void other.callInTurn(50);
    await pass(110_000);
    const byHidden = sent.filter(({ call }) => !call.startsWith('seen'));
    expect(byHidden.map(({ call }) => call)).toEqual(['hidden-1', 'other-1', 'hidden-2']);
    expect(byHidden[0]?.at).toBeGreaterThan(30_000);
    expect(byHidden[0]?.at).toBeLessThan(36_000);
  });

  it('goes on after a visible tab that worked was closed', async () => {
    const hidden = await open('hidden', false);
    // What the browser keeps of a tab that works, and lets go when the tab closes or crashes.
    let close = (): void => undefined;
    for (const name of ['overclock-api-visible-work', 'overclock-api-focused-waits'])
      void locks.request(
        name,
        { mode: 'shared' },
        () =>
          new Promise<void>((resolve) => {
            const closeRest = close;
            close = () => {
              closeRest();
              resolve();
            };
          }),
      );
    void hidden.call('1');
    await pass(5000);
    expect(order()).toEqual([]);
    close();
    await pass(0);
    expect(order()).toEqual(['hidden-1']);
  });

  it.each(['overclock-api', 'overclock-api-hidden'])('goes on when a frozen tab never gives %s back', async (name) => {
    locks.request(name, {}, () => new Promise<void>(() => undefined)).catch(() => undefined);
    const hidden = await open('hidden', false);
    void hidden.call('1');
    await pass(100_000);
    expect(order()).toEqual([]);
    await pass(150_000);
    expect(order()).toEqual(['hidden-1']);
  });

  it('sends nothing for a call that needs no answer any more, and gives its turn to the next one at once', async () => {
    const seen = await open('seen', true);
    void seen.call('1');
    const needless = expect(seen.call('2', false, () => Promise.reject(new Error('stored')))).rejects.toThrow('stored');
    void seen.call('3');
    await pass(2100);
    await needless;
    expect(order()).toEqual(['seen-1', 'seen-3']);
  });

  it('sends a verdict poll before the waiting calls of its own tab and of others, also from a hidden tab', async () => {
    const [seen, hidden] = [await open('seen', true), await open('hidden', false)];
    for (const k of [1, 2, 3, 4, 5]) void seen.call(String(k));
    await pass(500);
    void seen.call('poll', true);
    await pass(2 * 2100);
    void hidden.call('poll', true);
    await pass(60_000);
    expect(order()).toEqual(['seen-1', 'seen-poll', 'seen-2', 'hidden-poll', 'seen-3', 'seen-4', 'seen-5']);
  });

  it('keeps the other calls of a tab going while it polls all the time', async () => {
    const seen = await open('seen', true);
    const poll = async (): Promise<void> => {
      for (let k = 1; k <= 20; k++) await seen.call('poll', true);
    };
    void poll();
    void seen.callInTurn(5);
    await pass(15 * 2100);
    expect(order().filter((call) => call !== 'seen-poll')).toEqual(['seen-1', 'seen-2', 'seen-3', 'seen-4', 'seen-5']);
  });
});
