import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getRatingHistory } from '@/platforms/codeforces/api/queries';
import { rememberOwnRating } from '@/platforms/codeforces/own-rating';
import type { MomentOptions } from '@/platforms/codeforces/promotion/moment-api';
import type { RankRecord } from '@/platforms/codeforces/promotion/rank-record';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { clearCachedData } from '@/platforms/codeforces/stored-data';
import { saveSettings } from '@/settings/settings';

import { isCalmMoment, isPageCalm } from './calm-page';

const HANDLE = 'oc_ada';
const KEY = STORAGE_KEYS.rankRecord(HANDLE);
const show = vi.fn<(options: MomentOptions) => void>();

vi.mock('@/platforms/codeforces/api/queries', () => ({ getRatingHistory: vi.fn() }));
vi.mock('@/platforms/codeforces/tab-scripts', () => ({ loadTabScript: vi.fn(() => Promise.resolve()) }));
vi.mock('@/platforms/codeforces/person-idle', () => ({ whenIdleFor: () => Promise.resolve() }));
vi.mock('./calm-page', () => ({
  isCalmMoment: vi.fn(() => Promise.resolve(true)),
  isPageCalm: vi.fn(() => true),
}));

const step = (at: number, oldRating: number, newRating: number) => ({
  ...{ contestId: at, contestName: `Round ${String(at)}`, handle: HANDLE, rank: 1 },
  ...{ ratingUpdateTimeSeconds: at, oldRating, newRating },
});
const OLD = [step(10, 0, 1390), step(20, 1390, 1574)];
const PROMOTED = [...OLD, step(200, 1574, 1612)];
const SEEN: RankRecord = { best: 1400, since: 100 };

const giveHistory = (history: typeof OLD): void => {
  vi.mocked(getRatingHistory).mockResolvedValue({ value: history } as unknown as Awaited<
    ReturnType<typeof getRatingHistory>
  >);
};
const storedRecord = async (): Promise<RankRecord | undefined> =>
  (await fakeBrowser.storage.sync.get<Record<string, RankRecord>>(KEY))[KEY];
/** One page visit: a new page has a new module. */
async function visit(rating: number): Promise<void> {
  vi.resetModules();
  rememberOwnRating(HANDLE, rating);
  const { rankUp } = await import('./index');
  await rankUp.start(new URL(location.href));
}

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  show.mockClear();
  vi.mocked(getRatingHistory).mockClear();
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/${HANDLE}">${HANDLE}</a></div>`;
  Object.assign(document.documentElement.dataset, { ocMode: 'dark', ocTheme: 'overclock-dark' });
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (_name: string, run: () => Promise<unknown>) => run() },
  });
  window.ocRankUp = {
    prepare: (options) =>
      Promise.resolve(() => {
        show(options);
      }),
    drawReplayButton: vi.fn(),
  };
  giveHistory(PROMOTED);
});
afterEach(() => {
  vi.mocked(isCalmMoment).mockResolvedValue(true);
  vi.mocked(isPageCalm).mockReturnValue(true);
});

describe('rank up moment', () => {
  it('only saves the present rank on the first start, and asks Codeforces nothing', async () => {
    await visit(1612);
    expect(show).not.toHaveBeenCalled();
    expect(await storedRecord()).toMatchObject({ best: 1600 });
    expect(getRatingHistory).not.toHaveBeenCalled();
  });

  it('shows a new rank once, silent, and then never again', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    await visit(1612);
    expect(show).toHaveBeenCalledOnce();
    expect(show.mock.calls[0]?.[0]).toMatchObject({
      promotion: { was: 1574, now: 1612, from: 1400, to: 1600 },
      isReplay: false,
      startsWithSound: false,
    });
    await visit(1612);
    expect(show).toHaveBeenCalledOnce();
    expect(getRatingHistory).toHaveBeenCalledOnce();
  });

  // docs/privacy.md and the privacy policy name these fields. A new one must go there first.
  it('stores exactly what the privacy texts say, in one entry of storage.sync', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    await visit(1612);
    expect(await fakeBrowser.storage.sync.get(null)).toEqual({
      [KEY]: {
        best: 1600,
        since: 100,
        last: {
          ...{ was: 1574, now: 1612, from: 1400, to: 1600 },
          ...{ contest: 'Round 200', contestAt: 200, shownAt: expect.any(Number) as number },
        },
      },
    });
    expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).not.toContain('Round 200');
  });

  it('goes with Clear cached data, and the next page celebrates nothing again', async () => {
    await saveSettings({ verdictAnimation: false });
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN, [STORAGE_KEYS.rankRecord('oc_ben')]: SEEN });
    await visit(1612);
    await clearCachedData();
    expect(Object.keys(await fakeBrowser.storage.sync.get(null))).toEqual(['settings']);
    await visit(1612);
    expect(show).toHaveBeenCalledOnce();
    expect(await storedRecord()).toEqual({ best: 1600, since: expect.any(Number) as number });
  });

  it('says "now" in a replay only while the person has that rating', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    await visit(1612);
    const { emitPageEvent } = await import('@/platforms/codeforces/page-events');
    show.mock.lastCall?.[0].onClose();
    emitPageEvent('oc-relive-promotion');
    await vi.waitFor(() => {
      expect(show.mock.lastCall?.[0]).toMatchObject({ isReplay: true, isPast: false });
    });
    show.mock.lastCall?.[0].onClose();
    rememberOwnRating(HANDLE, 1700);
    emitPageEvent('oc-relive-promotion');
    await vi.waitFor(() => {
      expect(show.mock.lastCall?.[0]).toMatchObject({ isReplay: true, isPast: true });
    });
  });

  it('costs no request while the rank is the same', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    await visit(1590);
    expect(getRatingHistory).not.toHaveBeenCalled();
  });

  it('waits for a calm page and keeps the promotion for it', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    vi.mocked(isCalmMoment).mockResolvedValue(false);
    await visit(1612);
    expect(show).not.toHaveBeenCalled();
    expect(await storedRecord()).toEqual(SEEN);
    vi.mocked(isCalmMoment).mockResolvedValue(true);
    await visit(1612);
    expect(show).toHaveBeenCalledOnce();
  });

  it('keeps the promotion when the person starts to type while the symbols load', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    vi.mocked(isPageCalm).mockReturnValue(false);
    await visit(1612);
    expect(show).not.toHaveBeenCalled();
    expect(await storedRecord()).toEqual(SEEN);
  });

  it('stays closed when another computer celebrated in the meantime', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    vi.mocked(isCalmMoment).mockImplementation(async () => {
      await fakeBrowser.storage.sync.set({ [KEY]: { ...SEEN, best: 1600 } });
      return true;
    });
    await visit(1612);
    expect(show).not.toHaveBeenCalled();
  });

  it.each([
    [
      'in Classic',
      async () => {
        // The page has a mode in Classic too.
        document.documentElement.dataset.ocMode = 'light';
        delete document.documentElement.dataset.ocTheme;
        await Promise.resolve();
      },
    ],
    ['while the setting is off', () => saveSettings({ rankUpMoment: false })],
  ])('notes a promotion in silence %s, and the person can still watch it', async (_name, prepare) => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    await prepare();
    await visit(1612);
    expect(show).not.toHaveBeenCalled();
    expect(await storedRecord()).toMatchObject({ best: 1600, last: { to: 1600 } });
    const events = await import('@/platforms/codeforces/page-events');
    events.emitPageEvent('oc-relive-promotion');
    await vi.waitFor(() => {
      expect(show).toHaveBeenCalledOnce();
    });
    expect(show.mock.calls[0]?.[0]).toMatchObject({ isReplay: true });
    await vi.waitFor(async () => {
      expect(await storedRecord()).toMatchObject({ last: { relived: true } });
    });
  });

  it('does not open a rank reached in Classic when the person changes to another look later', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    delete document.documentElement.dataset.ocTheme;
    await visit(1612);
    document.documentElement.dataset.ocTheme = 'overclock-dark';
    rememberOwnRating(HANDLE, 1613);
    await visit(1612);
    expect(show).not.toHaveBeenCalled();
    // The next rank, reached in the new look, is news again.
    giveHistory([...PROMOTED, step(300, 1612, 1905)]);
    await visit(1905);
    expect(show).toHaveBeenCalledOnce();
    expect(show.mock.calls[0]?.[0].promotion).toMatchObject({ from: 1600, to: 1900 });
  });

  it('keeps the button when the page says the new rating and the copy of Overclock is older', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
    await visit(1612);
    rememberOwnRating(HANDLE, 1574);
    const { currentReplay } = await import('@/platforms/codeforces/promotion/replay');
    expect(currentReplay()?.place).toBe('quiet');
    document.body.insertAdjacentHTML(
      'beforeend',
      '<ul class="personal-sidebar"><li>Rating: <span class="user-blue">1612</span></li></ul>',
    );
    expect(currentReplay()?.place).toBe('button');
  });

  it('replays with sound when the person chose it the last time', async () => {
    await fakeBrowser.storage.sync.set({ [KEY]: { ...SEEN, withSound: true } });
    await visit(1612);
    show.mock.calls[0]?.[0].onClose();
    const events = await import('@/platforms/codeforces/page-events');
    events.emitPageEvent('oc-relive-promotion');
    await vi.waitFor(() => {
      expect(show).toHaveBeenCalledTimes(2);
    });
    expect(show.mock.calls[1]?.[0].startsWithSound).toBe(true);
  });

  describe('once the extension was updated', () => {
    const { runtime, storage } = fakeBrowser;
    const { id } = runtime;
    const failures: unknown[] = [];
    const onFailure = (error: unknown): unknown => failures.push(error);
    const updateExtension = (): void => {
      Object.assign(fakeBrowser, { storage: undefined });
      Object.assign(runtime, { id: undefined });
    };

    beforeEach(() => {
      failures.length = 0;
      process.on('unhandledRejection', onFailure);
    });
    afterEach(() => {
      Object.assign(fakeBrowser, { storage });
      Object.assign(runtime, { id });
      process.off('unhandledRejection', onFailure);
    });

    it('plays on with and without sound, and saves nothing', async () => {
      await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
      await visit(1612);
      updateExtension();
      show.mock.calls[0]?.[0].onSoundChange(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(failures).toEqual([]);
    });

    it('gives up the look for a new rank that the update came into', async () => {
      await fakeBrowser.storage.sync.set({ [KEY]: SEEN });
      vi.mocked(isCalmMoment).mockImplementation(() => {
        updateExtension();
        return Promise.resolve(true);
      });
      await expect(visit(1612)).resolves.toBeUndefined();
      expect(show).not.toHaveBeenCalled();
    });
  });

  it('does nothing for a person who is signed out', async () => {
    document.body.replaceChildren();
    await visit(1612);
    expect(await storedRecord()).toBeUndefined();
  });
});
