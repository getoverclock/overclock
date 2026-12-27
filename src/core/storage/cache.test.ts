import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  ageCached,
  CACHE_KEPT_MS,
  cached,
  cachedMany,
  cacheStorageKey,
  deleteExpiredCacheEntries,
  isCacheStorageKey,
  peekCache,
  updateCached,
} from './cache';

describe('cached', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('loads once and serves the stored value while it is fresh', async () => {
    const load = vi.fn(() => Promise.resolve(41));
    expect((await cached('answer', 60_000, load)).value).toBe(41);
    expect((await cached('answer', 60_000, load)).value).toBe(41);
    expect(load).toHaveBeenCalledOnce();
    expect((await peekCache<number>('answer'))?.value).toBe(41);
  });

  it('reloads when forced', async () => {
    let value = 1;
    const load = () => Promise.resolve(value++);
    await cached('counter', 60_000, load);
    expect((await cached('counter', 60_000, load, { force: true })).value).toBe(2);
  });

  it('serves the old value marked stale when a reload fails', async () => {
    await cached('flaky', 0, () => Promise.resolve('old'));
    const result = await cached('flaky', 0, () => Promise.reject(new Error('offline')));
    expect(result).toMatchObject({ value: 'old', stale: true });
  });

  it('throws when loading fails and nothing is stored', async () => {
    await expect(cached('missing', 0, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
  });

  it('shares one storage read between callers that read the same entry at the same time', async () => {
    await cached('problemset', 60_000, () => Promise.resolve([1, 2, 3]));
    const get = vi.spyOn(fakeBrowser.storage.local, 'get');
    const [peeked, served] = await Promise.all([
      peekCache<number[]>('problemset'),
      cached('problemset', 60_000, () => Promise.resolve([])),
    ]);
    expect(get).toHaveBeenCalledOnce();
    expect(peeked?.value).toEqual([1, 2, 3]);
    expect(served.value).toEqual([1, 2, 3]);
    await peekCache('problemset');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shares one load between callers that miss the same entry at the same time', async () => {
    const load = vi.fn(() => Promise.resolve([1, 2, 3]));
    const [first, second] = await Promise.all([cached('problemset', 60_000, load), cached('problemset', 60_000, load)]);
    expect(load).toHaveBeenCalledOnce();
    expect(second).toEqual(first);
  });

  it('joins a forced call to a load that is already running', async () => {
    let value = 1;
    const load = vi.fn(() => Promise.resolve(value++));
    const [first, forced] = await Promise.all([
      cached('profile', 60_000, load),
      cached('profile', 60_000, load, { force: true }),
    ]);
    expect(load).toHaveBeenCalledOnce();
    expect(forced.value).toBe(first.value);
    expect((await cached('profile', 60_000, load, { force: true })).value).toBe(2);
  });

  it('returns the loaded value when storing it fails', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValueOnce(new Error('quota exceeded'));
    expect((await cached('big', 60_000, () => Promise.resolve('fresh'))).value).toBe('fresh');
  });

  it('prefixes storage keys', () => {
    expect(cacheStorageKey('problemset')).toBe('cache:problemset');
    expect(isCacheStorageKey('cache:problemset')).toBe(true);
    expect(isCacheStorageKey('note:1A')).toBe(false);
  });
});

describe('ageCached', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('makes the next read load again without writing the large value, until a newer value is there', async () => {
    await cached('summary', 60_000, () => Promise.resolve('large'));
    const set = vi.spyOn(fakeBrowser.storage.local, 'set').mockClear();
    await ageCached('summary', 60_000);
    expect(JSON.stringify(set.mock.calls)).not.toContain('large');
    expect((await peekCache('summary'))?.value).toBe('large');
    await new Promise((resolve) => setTimeout(resolve, 2));
    expect((await cached('summary', 60_000, () => Promise.resolve('new'))).value).toBe('new');
    const load = vi.fn(() => Promise.resolve('again'));
    expect((await cached('summary', 60_000, load)).value).toBe('new');
    expect(load).not.toHaveBeenCalled();
  });
});

describe('cached in several tabs', () => {
  /** Another tab holds the lock of the entry until `release` is called. */
  function holdLock(): { release: () => void } {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const request = async (
      _name: string,
      { signal }: { signal: AbortSignal },
      run: () => Promise<unknown>,
    ): Promise<unknown> => {
      await Promise.race([
        held,
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
      ]);
      return run();
    };
    vi.stubGlobal('navigator', { locks: { request } });
    return { release };
  }

  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('takes what the other tab loaded meanwhile and loads nothing itself', async () => {
    const { release } = holdLock();
    const load = vi.fn(() => Promise.resolve('own'));
    const result = cached('problemset', 60_000, load);
    await vi.advanceTimersByTimeAsync(1000);
    await fakeBrowser.storage.local.set({ [cacheStorageKey('problemset')]: { t: Date.now(), v: 'theirs' } });
    release();
    expect((await result).value).toBe('theirs');
    expect(load).not.toHaveBeenCalled();
  });

  it('loads after 5 seconds when the other tab does not finish', async () => {
    holdLock();
    const load = vi.fn(() => Promise.resolve('own'));
    const result = cached('problemset', 60_000, load);
    await vi.advanceTimersByTimeAsync(4999);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await result).value).toBe('own');
  });

  it('asks nothing when another tab stored the answer while the load waited for its turn', async () => {
    holdLock().release();
    const ask = vi.fn(() => Promise.resolve('own'));
    const result = cached('problemset', 60_000, async (stillMissing) => {
      await new Promise((resolve) => setTimeout(resolve, 20_000));
      await stillMissing?.();
      return ask();
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await fakeBrowser.storage.local.set({ [cacheStorageKey('problemset')]: { t: Date.now(), v: 'theirs' } });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({ value: 'theirs', at: Date.now() - 10_000 });
    expect(ask).not.toHaveBeenCalled();
  });

  it('waits as a visible tab for no hidden one, also when the person opens it while it waits', async () => {
    const names: string[] = [];
    vi.stubGlobal('navigator', {
      locks: {
        request: (name: string, { signal }: { signal: AbortSignal }, run: () => Promise<unknown>): Promise<unknown> => {
          names.push(name);
          if (!name.includes('hidden')) return run();
          return new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new DOMException('aborted', 'AbortError'));
            });
          });
        },
      },
    });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const opened = cached('problemset', 60_000, () => Promise.resolve('own'));
    await vi.advanceTimersByTimeAsync(100);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect((await opened).value).toBe('own');
    expect((await cached('contests', 60_000, () => Promise.resolve('own'))).value).toBe('own');
    expect(names).toEqual(['overclock-load-hidden:cache:problemset', 'overclock-load:cache:contests']);
    visibility.mockRestore();
  });

  it('hands on the error of its own load', async () => {
    holdLock().release();
    await expect(cached('problemset', 60_000, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
  });
});

describe('cachedMany', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('reads every key in one storage call and loads only the missing keys, in one call', async () => {
    await cachedMany(['a'], 60_000, () => Promise.resolve([1]));
    const get = vi.spyOn(fakeBrowser.storage.local, 'get');
    const load = vi.fn((missing: readonly string[]) => Promise.resolve(missing.map((key) => key.length * 10)));
    const values = await cachedMany(['a', 'bb', 'ccc'], 60_000, load);
    expect(get).toHaveBeenCalledWith(['cache:a', 'cache:bb', 'cache:ccc']);
    expect(load).toHaveBeenCalledExactlyOnceWith(['bb', 'ccc']);
    expect([...values]).toEqual([
      ['a', 1],
      ['bb', 20],
      ['ccc', 30],
    ]);
    expect((await peekCache<number>('ccc'))?.value).toBe(30);
  });

  it('does not load when every key is fresh', async () => {
    await cachedMany(['a', 'b'], 60_000, () => Promise.resolve(['x', '']));
    const load = vi.fn(() => Promise.resolve([]));
    expect([...(await cachedMany(['a', 'b'], 60_000, load))]).toEqual([
      ['a', 'x'],
      ['b', ''],
    ]);
    expect(load).not.toHaveBeenCalled();
  });

  it('serves old values when a reload fails, and throws when nothing is stored', async () => {
    await cachedMany(['a'], 0, () => Promise.resolve(['old']));
    const offline = () => Promise.reject(new Error('offline'));
    expect([...(await cachedMany(['a', 'b'], 0, offline))]).toEqual([['a', 'old']]);
    await expect(cachedMany(['c'], 0, offline)).rejects.toThrow('offline');
  });

  it('returns the loaded values when storing them fails', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValueOnce(new Error('quota exceeded'));
    expect([...(await cachedMany(['a', 'b'], 60_000, () => Promise.resolve(['x', 'y'])))]).toEqual([
      ['a', 'x'],
      ['b', 'y'],
    ]);
  });
});

describe('cache lifetime', () => {
  const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
  const offline = () => Promise.reject(new Error('offline'));
  const storedKeys = async () => Object.keys(await fakeBrowser.storage.local.get(null)).sort();

  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('deletes entries nobody asks for again, and leaves younger entries and user data', async () => {
    await fakeBrowser.storage.local.set({ 'note:1A': { text: 'mine', t: 0 } });
    await cached('summary', 60_000, () => Promise.resolve(1));
    await cachedMany(['name:ada'], 60_000, () => Promise.resolve(['Ada']));
    await cached('totals', MONTH_MS, () => Promise.resolve(2));
    vi.advanceTimersByTime(CACHE_KEPT_MS - 1);
    await deleteExpiredCacheEntries();
    expect(await storedKeys()).toEqual(['cache:name:ada', 'cache:summary', 'cache:totals', 'note:1A']);
    vi.advanceTimersByTime(1);
    await cached('new', 60_000, () => Promise.resolve(3));
    await deleteExpiredCacheEntries();
    expect(await storedKeys()).toEqual(['cache:new', 'cache:totals', 'note:1A']);
    vi.advanceTimersByTime(MONTH_MS);
    await deleteExpiredCacheEntries();
    expect(await storedKeys()).toEqual(['note:1A']);
  });

  it('serves nothing past the lifetime, even before the cleanup ran or when a reload fails', async () => {
    await cached('one', 60_000, () => Promise.resolve(1));
    await cachedMany(['many'], 60_000, () => Promise.resolve([1]));
    vi.advanceTimersByTime(CACHE_KEPT_MS);
    expect(await peekCache('one')).toBeNull();
    await expect(cached('one', 60_000, offline)).rejects.toThrow('offline');
    await expect(cachedMany(['many'], 60_000, offline)).rejects.toThrow('offline');
  });

  it('starts a changed entry from nothing once the old one is past its lifetime', async () => {
    const append = (value: string) => updateCached<string>(['list'], (_key, list = '') => list + value);
    await append('a');
    await append('b');
    expect((await peekCache('list'))?.value).toBe('ab');
    vi.advanceTimersByTime(CACHE_KEPT_MS);
    await append('c');
    expect((await peekCache('list'))?.value).toBe('c');
  });

  it('loads an entry again that was stored while the clock was ahead, instead of serving it until that day', async () => {
    const now = Date.now();
    vi.setSystemTime(now + 12 * MONTH_MS);
    await cached('summary', 60_000, () => Promise.resolve('old'));
    await cachedMany(['name:ada'], 60_000, () => Promise.resolve(['old']));
    vi.setSystemTime(now);
    expect(await peekCache('summary')).toBeNull();
    expect((await cached('summary', 60_000, () => Promise.resolve('new'))).value).toBe('new');
    expect((await cachedMany(['name:ada'], 60_000, () => Promise.resolve(['new']))).get('name:ada')).toBe('new');
  });

  it('keeps an entry over a small correction of the clock', async () => {
    const now = Date.now();
    await cached('summary', 60_000, () => Promise.resolve('kept'));
    vi.setSystemTime(now - 5 * 60_000);
    expect((await peekCache('summary'))?.value).toBe('kept');
  });

  it('deletes damaged entries and goes on to the others', async () => {
    await fakeBrowser.storage.local.set({ 'cache:a': null, 'cache:b': 'text', 'cache:c': { t: 0, v: 1 } });
    await cached('new', 60_000, () => Promise.resolve(1));
    await deleteExpiredCacheEntries();
    expect(await storedKeys()).toEqual(['cache:new']);
  });

  it('reads no other key and only a small group of entries at a time', async () => {
    const names = Array.from({ length: 60 }, (_, i) => `entry:${String(i)}`);
    await cachedMany(names, 60_000, (missing) => Promise.resolve(missing.map(() => 1)));
    await fakeBrowser.storage.local.set({ 'note:1A': { text: 'mine', t: 0 } });
    vi.advanceTimersByTime(CACHE_KEPT_MS);
    const get = vi.spyOn(fakeBrowser.storage.local, 'get').mockClear();
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() =>
      Promise.resolve([...names.map(cacheStorageKey), 'note:1A']),
    );
    await deleteExpiredCacheEntries();
    const groups = get.mock.calls.map(([keys]) => keys as unknown as string[]);
    expect(groups.map((keys) => keys.length)).toEqual([25, 25, 10]);
    expect(groups.flat()).not.toContain('note:1A');
    vi.restoreAllMocks();
    expect(await storedKeys()).toEqual(['note:1A']);
  });

  it('deletes entries of older builds, which carry only their load time', async () => {
    await fakeBrowser.storage.local.set({
      [cacheStorageKey('old')]: { t: Date.now() - CACHE_KEPT_MS, v: 1 },
      [cacheStorageKey('recent')]: { t: Date.now(), v: 1 },
    });
    await deleteExpiredCacheEntries();
    expect(await storedKeys()).toEqual(['cache:recent']);
  });
});
