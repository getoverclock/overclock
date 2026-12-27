import { fakeBrowser } from 'wxt/testing/fake-browser';

import { CACHE_KEPT_MS, cacheStorageKey } from '@/core/storage/cache';

import { startExpiredDataCleanup } from './expired-data';
import { emptyPeople, PEOPLE_KEPT_MS, withVisit } from './people/people-store';
import { STORAGE_KEYS } from './storage-keys';

const storedKeys = async () =>
  Object.keys(await fakeBrowser.storage.local.get(null))
    .filter((key) => key !== STORAGE_KEYS.cleanedAt)
    .sort();

async function runCleanupAlarm(): Promise<void> {
  startExpiredDataCleanup();
  await vi.waitFor(async () => {
    expect(await fakeBrowser.alarms.getAll()).toHaveLength(1);
  });
  const [alarm] = await fakeBrowser.alarms.getAll();
  expect(alarm?.periodInMinutes).toBe(24 * 60);
  if (alarm) await fakeBrowser.alarms.onAlarm.trigger(alarm);
}

describe('expired data cleanup', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('deletes old cache entries, unused people data and old day plans on the daily alarm, never user data', async () => {
    const now = Date.now();
    const today = STORAGE_KEYS.todayPlan(new Date(), 'me');
    const todayWithoutHandle = today.replace(':me', '');
    await fakeBrowser.storage.local.set({
      [cacheStorageKey('old')]: { t: now - CACHE_KEPT_MS, v: 1 },
      [cacheStorageKey('new')]: { t: now, v: 1 },
      [STORAGE_KEYS.people]: { ...emptyPeople('me'), friendsAt: now - PEOPLE_KEPT_MS },
      [STORAGE_KEYS.peoplePictures]: { owner: 'me', pictures: {} },
      [STORAGE_KEYS.organizationIndex]: { at: 0, organizations: [] },
      [STORAGE_KEYS.writerCards]: { pausedUntil: now, writers: { ada: { card: null, at: now - PEOPLE_KEPT_MS } } },
      [STORAGE_KEYS.todayPlan(new Date(2020, 0, 1), 'me')]: [],
      [today]: [],
      [todayWithoutHandle]: [],
      [STORAGE_KEYS.practiceChoices]: { '1A': { at: 0 } },
      [STORAGE_KEYS.note('1A')]: { text: 'mine', t: 0 },
    });
    await runCleanupAlarm();
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual(
        [cacheStorageKey('new'), STORAGE_KEYS.note('1A'), STORAGE_KEYS.practiceChoices, today].sort(),
      );
      const stored = await fakeBrowser.storage.local.get(STORAGE_KEYS.practiceChoices);
      expect(stored[STORAGE_KEYS.practiceChoices]).toEqual({});
    });
  });

  it('deletes the note of a submit without an answer after a day, and keeps a newer one', async () => {
    const [old, recent] = [STORAGE_KEYS.openSubmit('1A@me'), STORAGE_KEYS.openSubmit('2A@me')];
    const now = Date.now();
    await fakeBrowser.storage.local.set({
      [old]: { step: 'sending', t: now - 25 * 60 * 60_000 },
      [recent]: { step: 'sending', t: now - 60_000 },
      [STORAGE_KEYS.draft('1A@me')]: { code: 'mine', t: 0 },
    });
    await runCleanupAlarm();
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([STORAGE_KEYS.draft('1A@me'), recent].sort());
    });
  });

  it('drops the cache when a new version comes, and nothing a person made', async () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      manifest_version: 3,
      name: 'Overclock',
      version: '1.1.0',
    });
    startExpiredDataCleanup();
    const stored = { [cacheStorageKey('problemset')]: { t: Date.now(), v: 1 }, [STORAGE_KEYS.note('1A')]: { t: 1 } };
    await fakeBrowser.storage.local.set(stored);
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'update', previousVersion: '1.1.0' });
    expect(await storedKeys()).toHaveLength(2);
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'update', previousVersion: '1.0.0' });
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([STORAGE_KEYS.note('1A')]);
    });
    vi.restoreAllMocks();
  });

  it('deletes unposted comments after 30 days and keeps younger ones', async () => {
    const page = '/blog/entry/1';
    const kept = (place: string, at: number) => ({
      id: `${page}#${place}`,
      page,
      place,
      label: '',
      text: 'words',
      locale: 'en',
      at,
      tab: 'a',
    });
    const young = kept('2', Date.now());
    const youngKey = STORAGE_KEYS.keptComment('a', young.id);
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.keptComment('a', `${page}#1`)]: kept('1', 0),
      [youngKey]: young,
      [STORAGE_KEYS.olderComment('x')]: kept('3', 0),
    });
    await runCleanupAlarm();
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([youngKey]);
    });
  });

  it('keeps people data while a refresh or a visit is recent', async () => {
    const doc = withVisit(emptyPeople('me'), { handle: 'Ada', name: '', rating: 0 }, Date.now());
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.people]: doc, [cacheStorageKey('old')]: { t: 0, v: 1 } });
    await runCleanupAlarm();
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([STORAGE_KEYS.people]);
    });
  });

  it('goes on with the other steps when one record is damaged', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.people]: { owner: 'me' },
      [STORAGE_KEYS.todayPlan(new Date(2020, 0, 1), 'me')]: [],
    });
    await runCleanupAlarm();
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([STORAGE_KEYS.people]);
    });
  });
});

describe('the quiet moment of the cleanup', () => {
  const old = cacheStorageKey('old');
  const look = async (url: string, focused: boolean): Promise<void> => {
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([{ url, windowId: 1 }] as never);
    vi.spyOn(fakeBrowser.windows, 'getLastFocused').mockResolvedValue({ id: 1, focused } as never);
    await runCleanupAlarm();
  };
  const problem = 'https://codeforces.com/problemset/problem/1/A';

  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ [old]: { t: 0, v: 1 } });
  });

  it.each([
    ['the person reads Codeforces', problem, true],
    ['a contest is open behind another window', 'https://codeforces.com/contest/1/problem/A', false],
    ['a contest of a group is open', 'https://codeforces.com/group/abc/contest/1', false],
  ])('waits half an hour while %s', async (_, url, focused) => {
    await look(url, focused);
    await vi.waitFor(async () => {
      const wait = ((await fakeBrowser.alarms.getAll())[0]?.scheduledTime ?? 0) - Date.now();
      expect(wait).toBeGreaterThan(20 * 60_000);
    });
    expect(await storedKeys()).toEqual([old]);
  });

  it('comes when another program is in front', async () => {
    await look(problem, false);
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([]);
    });
  });

  it('comes after a week without one', async () => {
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.cleanedAt]: Date.now() - 8 * 24 * 60 * 60_000 });
    await look(problem, true);
    await vi.waitFor(async () => {
      expect(await storedKeys()).toEqual([]);
    });
  });
});
