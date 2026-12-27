import { browser } from 'wxt/browser';

import { forEachStoredGroup } from './stored-groups';

/** A cached value with the time it was loaded. `stale` is set when a reload failed and an old value was served. */
export interface CacheResult<T> {
  readonly value: T;
  readonly at: number;
  readonly stale?: boolean;
}

interface CacheEntry<T> {
  /** Load time in milliseconds. */
  readonly t: number;
  readonly v: T;
  /** When the entry is deleted, in milliseconds; absent in entries of older builds. */
  readonly x?: number;
}

const CACHE_PREFIX = 'cache:';
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * An entry past its time to live stays this long after its load, for pages that peek at it and for a reload that
 * fails. The privacy policy states this lifetime.
 */
export const CACHE_KEPT_MS = 7 * DAY_MS;

const newEntry = <T>(value: T, ttlMs: number): CacheEntry<T> => {
  const t = Date.now();
  return { t, v: value, x: t + Math.max(ttlMs, CACHE_KEPT_MS) };
};

/** A load time this far ahead is no small correction of the clock: the clock was wrong when the entry was stored. */
const CLOCK_CORRECTION_MS = 10 * 60_000;

/**
 * True for an entry that may still be served. One stored while the clock was ahead has its load time in the future and
 * would count as fresh until that day comes, maybe for years.
 */
function isKept<T>(entry: CacheEntry<T> | null | undefined): entry is CacheEntry<T> {
  if (typeof entry !== 'object' || entry === null) return false;
  const now = Date.now();
  return entry.t <= now + CLOCK_CORRECTION_MS && now < (entry.x ?? entry.t + CACHE_KEPT_MS);
}

/**
 * Reads of one entry that are in progress. Several features read the same multi-megabyte entry (the problem set)
 * while a page loads; they share one read instead of each parsing their own copy.
 */
const readsInProgress = new Map<string, Promise<CacheEntry<unknown> | undefined>>();

/** Loads of one entry that are in progress, so callers that miss it at the same time make one API call. */
const loadsInProgress = new Map<string, Promise<CacheResult<unknown>>>();

/** Where {@link ageCached} notes that an entry counts as old. */
const agedKeyOf = (storageKey: string): string => `${CACHE_PREFIX}aged:${storageKey}`;

function readEntry<T>(storageKey: string): Promise<CacheEntry<T> | undefined> {
  let read = readsInProgress.get(storageKey);
  if (!read) {
    read = browser.storage.local
      .get<Record<string, CacheEntry<unknown> | undefined>>([storageKey, agedKeyOf(storageKey)])
      .then((stored) => {
        const entry = stored[storageKey];
        const aged = stored[agedKeyOf(storageKey)] as CacheEntry<number> | undefined;
        if (!isKept(entry)) return undefined;
        return aged && entry.t <= aged.t ? { ...entry, t: Math.min(entry.t, aged.t - aged.v) } : entry;
      })
      .finally(() => readsInProgress.delete(storageKey));
    readsInProgress.set(storageKey, read);
  }
  return read as Promise<CacheEntry<T> | undefined>;
}

/** The `chrome.storage.local` key that holds the cache entry for `key`. */
export function cacheStorageKey(key: string): string {
  return CACHE_PREFIX + key;
}

/** The value that a change of `chrome.storage.local` stores under `key`; undefined when it stores none. */
export const storedValueIn = (
  changes: Readonly<Record<string, { readonly newValue?: unknown }>>,
  key: string,
): unknown => (changes[cacheStorageKey(key)]?.newValue as CacheEntry<unknown> | undefined)?.v;

/** True for `chrome.storage.local` keys that hold cache entries, which are safe to delete. */
export function isCacheStorageKey(storageKey: string): boolean {
  return storageKey.startsWith(CACHE_PREFIX);
}

/** Rejects a load at the moment that it would ask the server: another tab has stored the answer meanwhile. */
class StoredByOtherTab extends Error {
  constructor(readonly entry: CacheEntry<unknown>) {
    super('Another tab has stored this answer');
  }
}

/** A load that waits in a queue runs this right before it asks the server, and passes its rejection on. */
export type StillMissing = () => Promise<void>;

/**
 * Returns the cached value for `key` while it is younger than `ttlMs`, otherwise loads and stores a fresh one.
 * When loading fails and an old value exists, the old value is returned with `stale: true`.
 */
export async function cached<T>(
  key: string,
  ttlMs: number,
  load: (stillMissing?: StillMissing) => Promise<T>,
  { force = false }: { force?: boolean } = {},
): Promise<CacheResult<T>> {
  const storageKey = cacheStorageKey(key);
  const hit = await readEntry<T>(storageKey);
  if (hit && !force && Date.now() - hit.t < ttlMs) return { value: hit.v, at: hit.t };
  let loading = loadsInProgress.get(storageKey) as Promise<CacheResult<T>> | undefined;
  if (!loading) {
    const readAt = Date.now();
    const stillMissing = async (): Promise<void> => {
      // The first call of a page must not wait for a second read of what was read just now.
      if (Math.abs(Date.now() - readAt) < 1000) return;
      const stored = await readEntry<T>(storageKey);
      if (stored && Date.now() - stored.t < ttlMs) throw new StoredByOtherTab(stored);
    };
    const loadEntry = (): Promise<CacheResult<T>> =>
      loadAndStoreEntry(storageKey, hit, ttlMs, () => load(force ? undefined : stillMissing));
    loading = (force ? loadEntry() : afterLoadOfOtherTab(storageKey, ttlMs, loadEntry)).finally(() =>
      loadsInProgress.delete(storageKey),
    );
    loadsInProgress.set(storageKey, loading);
  }
  return loading;
}

/** A tab in the background can take minutes for its load, because Chrome slows its timers. */
const LONGEST_WAIT_FOR_OTHER_TAB_MS = 5000;

/**
 * Ten tabs opened at once miss the same entry: one loads it, and the others take what it stored. A visible tab does not
 * wait for a hidden one, whose call may stand far back in the queue.
 */
async function afterLoadOfOtherTab<T>(
  storageKey: string,
  ttlMs: number,
  loadEntry: () => Promise<CacheResult<T>>,
): Promise<CacheResult<T>> {
  const locks = (navigator as { locks?: LockManager | null }).locks;
  if (!locks) return loadEntry();
  const patience = new AbortController();
  const timer = setTimeout(() => {
    patience.abort();
  }, LONGEST_WAIT_FOR_OTHER_TAB_MS);
  const isHidden = document.visibilityState === 'hidden';
  const stopWaitingWhenOpened = (): void => {
    patience.abort();
  };
  if (isHidden) document.addEventListener('visibilitychange', stopWaitingWhenOpened);
  try {
    return await locks.request(
      `overclock-load${isHidden ? '-hidden' : ''}:${storageKey}`,
      { signal: patience.signal },
      async () => {
        clearTimeout(timer);
        const stored = await readEntry<T>(storageKey);
        if (stored && Date.now() - stored.t < ttlMs) return { value: stored.v, at: stored.t };
        return loadEntry();
      },
    );
  } catch (error) {
    if (!patience.signal.aborted) throw error;
    return await loadEntry();
  } finally {
    document.removeEventListener('visibilitychange', stopWaitingWhenOpened);
  }
}

async function loadAndStoreEntry<T>(
  storageKey: string,
  hit: CacheEntry<T> | undefined,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<CacheResult<T>> {
  let value: T;
  try {
    value = await load();
  } catch (error) {
    if (error instanceof StoredByOtherTab) return { value: error.entry.v as T, at: error.entry.t };
    if (hit) return { value: hit.v, at: hit.t, stale: true };
    throw error;
  }
  const entry = newEntry(value, ttlMs);
  // A full storage area must not throw away a value that loaded; the next caller loads it again.
  await browser.storage.local.set({ [storageKey]: entry }).catch(() => undefined);
  return { value, at: entry.t };
}

/**
 * {@link cached} for many small entries at once: one storage read for every key, one `load` call for the keys that are
 * missing or older than `ttlMs` (it returns their values in the order of `missing`), one storage write. When loading
 * fails, the stored values are served, old ones included; it throws only when none is stored.
 */
export async function cachedMany<T>(
  keys: readonly string[],
  ttlMs: number,
  load: (missing: readonly string[]) => Promise<readonly T[]>,
): Promise<Map<string, T>> {
  const stored = await browser.storage.local.get<Record<string, CacheEntry<T> | undefined>>(keys.map(cacheStorageKey));
  const values = new Map<string, T>();
  const missing: string[] = [];
  for (const key of keys) {
    const hit = stored[cacheStorageKey(key)];
    if (isKept(hit)) values.set(key, hit.v);
    if (!isKept(hit) || Date.now() - hit.t >= ttlMs) missing.push(key);
  }
  if (missing.length === 0) return values;
  let loaded: readonly T[];
  try {
    loaded = await load(missing);
  } catch (error) {
    if (values.size > 0) return values;
    throw error;
  }
  const entries: Record<string, CacheEntry<T>> = {};
  for (const [i, key] of missing.entries()) {
    const value = loaded[i];
    if (value === undefined) continue;
    values.set(key, value);
    entries[cacheStorageKey(key)] = newEntry(value, ttlMs);
  }
  await browser.storage.local.set(entries).catch(() => undefined);
  return values;
}

/**
 * Changes the entries of `keys` with one read and one write, under one lock that every such change takes. `change` gets
 * `undefined` for an entry that is not kept. Restarts their lifetimes.
 */
export async function updateCached<T>(
  keys: readonly string[],
  change: (key: string, value: T | undefined) => T,
): Promise<void> {
  const readChangeWrite = async (): Promise<void> => {
    const stored = await browser.storage.local.get<Record<string, CacheEntry<T> | undefined>>(
      keys.map(cacheStorageKey),
    );
    const entries = keys.map((key) => {
      const entry = stored[cacheStorageKey(key)];
      return [cacheStorageKey(key), newEntry(change(key, isKept(entry) ? entry.v : undefined), 0)] as const;
    });
    await browser.storage.local.set(Object.fromEntries<CacheEntry<T>>(entries));
  };
  const locks = (navigator as { locks?: LockManager | null }).locks;
  await (locks ? locks.request('overclock-cache-update', readChangeWrite) : readChangeWrite());
}

/**
 * Deletes every cache entry past its lifetime. Reads never serve such an entry, but one that no page asks for again
 * would otherwise stay on disk for good.
 */
export async function deleteExpiredCacheEntries(): Promise<void> {
  await forEachStoredGroup(isCacheStorageKey, async (entries) => {
    const expired = Object.keys(entries).filter((key) => !isKept(entries[key] as CacheEntry<unknown> | null));
    if (expired.length > 0) await browser.storage.local.remove(expired);
  });
}

/**
 * Makes a stored entry at least `ageMs` old, so the next read loads it again. A peek still finds it. The mark is a small
 * entry of its own: the submissions of a person are over a megabyte, and a write tells every tab the old and new value.
 */
export async function ageCached(key: string, ageMs: number): Promise<void> {
  await browser.storage.local.set({ [agedKeyOf(cacheStorageKey(key))]: newEntry(ageMs, 0) });
}

/** Reads a cache entry that is still kept, without loading or checking whether it is fresh. */
export async function peekCache<T>(key: string): Promise<CacheResult<T> | null> {
  const hit = await readEntry<T>(cacheStorageKey(key));
  return hit ? { value: hit.v, at: hit.t } : null;
}
