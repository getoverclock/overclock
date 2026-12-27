import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cacheStorageKey } from '@/core/storage/cache';

import { isAnyContestRunning, isContestRunningOnPage, runningContestClock } from './contest-clock';

const CONTEST = { contestId: 2291, gym: false };

async function cacheCatalog(entry: readonly [number, number, string, 0 | 1]): Promise<void> {
  await fakeBrowser.storage.local.set({ [cacheStorageKey('contests')]: { t: Date.now(), v: { 2291: entry } } });
}

describe('runningContestClock', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
    document.body.replaceChildren();
  });

  it('reads the end from the page countdown and the length from the catalog', async () => {
    await cacheCatalog([7200, 0, 'Round', 1]);
    vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(Date.now());
    document.body.innerHTML =
      '<span class="contest-state-regular countdown before-contest-2291-finish"><span title="00:56:24">56 minutes</span></span>';
    const clock = await runningContestClock(CONTEST);
    expect(clock?.lengthSeconds).toBe(7200);
    expect(Math.round(((clock?.endsAt ?? 0) - Date.now()) / 1000)).toBe(56 * 60 + 24);
  });

  it('remembers the countdown for pages of the same contest without one, such as standings', async () => {
    await cacheCatalog([7200, 0, 'Round', 1]);
    document.body.innerHTML = '<span class="countdown before-contest-2291-finish">00:14:00</span>';
    await runningContestClock(CONTEST);
    document.body.replaceChildren();
    expect(await runningContestClock(CONTEST)).not.toBeNull();
  });

  it('gives the time left at once while Codeforces still answers, and the length when it came', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    vi.useFakeTimers();
    document.body.innerHTML = '<span class="countdown before-contest-2291-finish">00:14:00</span>';
    const onLength = vi.fn();
    const read = vi.fn();
    void runningContestClock(CONTEST, onLength).then(read);
    await vi.advanceTimersByTimeAsync(150);
    expect(read).toHaveBeenCalledWith(expect.objectContaining({ lengthSeconds: null }));
    await vi.advanceTimersByTimeAsync(6000);
    expect(onLength).not.toHaveBeenCalled();
    const contest = { id: 2291, name: 'Round', durationSeconds: 7200, startTimeSeconds: 1, phase: 'CODING' };
    answer(Response.json({ status: 'OK', result: [contest] }));
    await vi.advanceTimersByTimeAsync(100);
    expect(onLength).toHaveBeenCalledExactlyOnceWith(7200);
    document.body.replaceChildren();
    expect(await runningContestClock(CONTEST)).toMatchObject({ lengthSeconds: 7200 });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('on the standings of a round that was put back after the catalog was stored', () => {
    const show = (path: string, status: string, countdown: string): void => {
      history.replaceState(null, '', path);
      document.body.innerHTML = `<div><span class="contest-status">${status}</span> <br><span class="countdown">${countdown}</span></div>`;
    };
    const minutesLeft = async (): Promise<number | null> => {
      const clock = await runningContestClock(CONTEST);
      return clock && Math.round((clock.endsAt - Date.now()) / 60_000);
    };
    afterEach(() => {
      history.replaceState(null, '', '/');
    });

    it.each([
      ['still runs in the catalog', 105],
      ['is over in the catalog', 121],
    ])('believes the countdown of the page when the round %s', async (_, startedMinutesAgo) => {
      await cacheCatalog([7200, Math.floor(Date.now() / 1000) - startedMinutesAgo * 60, 'Round', 0]);
      show('/contest/2291/standings', 'Contest is running', '00:25:00');
      expect(await minutesLeft()).toBe(25);
    });

    it('takes neither the countdown of another contest nor the one of the open hacking phase', async () => {
      await cacheCatalog([7200, 0, 'Round', 1]);
      show('/contest/2290/standings', 'Contest is running', '00:25:00');
      expect(await minutesLeft()).toBeNull();
      show('/contest/2291/standings', 'Open hacking:', '11:49:10');
      expect(await minutesLeft()).toBeNull();
    });
  });

  it('falls back to the catalog while the contest is in its coding phase', async () => {
    await cacheCatalog([7200, Math.floor(Date.now() / 1000) - 600, 'Round', 0]);
    expect((await runningContestClock(CONTEST))?.lengthSeconds).toBe(7200);
  });

  it.each([
    [
      'refuses the list of gyms',
      () => Promise.resolve(new Response('{"status":"FAILED","comment":"gym: no"}', { status: 400 })),
    ],
    ['has no such gym in its list', () => Promise.resolve(new Response('{"status":"OK","result":[]}'))],
    ['never answers', () => new Promise<Response>(() => undefined)],
  ])('knows the end of a gym without its length when Codeforces %s', async (_, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer));
    vi.useFakeTimers();
    document.body.innerHTML = '<span class="countdown before-contest-100001-finish">00:14:00</span>';
    const reading = runningContestClock({ contestId: 100_001, gym: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await reading).toMatchObject({ lengthSeconds: null, endsAt: expect.any(Number) as number });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('takes the length of a public gym from the list of gyms', async () => {
    await fakeBrowser.storage.local.set({
      [cacheStorageKey('gyms')]: { t: Date.now(), v: { byId: { 100001: [18_000, 0, 'Winter Camp', 1] }, absent: [] } },
    });
    document.body.innerHTML = '<span class="countdown before-contest-100001-finish">00:14:00</span>';
    expect(await runningContestClock({ contestId: 100_001, gym: true })).toMatchObject({ lengthSeconds: 18_000 });
  });

  it('is null after the end and in practice, so the rank shows as before', async () => {
    await cacheCatalog([7200, Math.floor(Date.now() / 1000) - 9000, 'Round', 1]);
    expect(await runningContestClock(CONTEST)).toBeNull();
    document.body.innerHTML = '<span class="countdown before-contest-2291-finish">Practice</span>';
    expect(await runningContestClock(CONTEST)).toBeNull();
  });
});

describe('isAnyContestRunning', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    document.body.replaceChildren();
    await cacheCatalog([7200, 0, 'Round', 1]);
  });

  it('believes the end another page noted, but not one that a wrong clock put weeks away', async () => {
    localStorage.setItem('oc-contest-ends-at', String(Date.now() + 3_600_000));
    expect(await isAnyContestRunning()).toBe(true);
    localStorage.setItem('oc-contest-ends-at', String(Date.now() + 30 * 24 * 3_600_000));
    expect(await isAnyContestRunning()).toBe(false);
  });

  describe('with a round from 12:00 to 14:00', () => {
    const START = Date.UTC(2026, 11, 25, 12);
    const END = START + 7_200_000;
    const at = (time: number): Promise<boolean> => {
      vi.setSystemTime(time);
      return isAnyContestRunning();
    };

    beforeEach(async () => {
      vi.useFakeTimers({ now: START - 3_600_000, toFake: ['Date'] });
      await cacheCatalog([7200, START / 1000, 'Round', 0]);
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('changes its answer exactly when the round starts and when it ends', async () => {
      expect(await at(START - 3_600_000)).toBe(false);
      expect(await at(START - 1)).toBe(false);
      expect(await at(START)).toBe(true);
      expect(await at(END - 1)).toBe(true);
      expect(await at(END)).toBe(false);
    });

    it('reads the catalog once until the next start or end', async () => {
      const read = vi.spyOn(fakeBrowser.storage.local, 'get');
      for (const minutes of [60, 50, 40, 1]) expect(await at(START - minutes * 60_000)).toBe(false);
      expect(read).toHaveBeenCalledTimes(1);
      for (const minutes of [0, 10, 119]) expect(await at(START + minutes * 60_000)).toBe(true);
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('takes a changed catalog at once', async () => {
      expect(await at(START - 1_800_000)).toBe(false);
      await cacheCatalog([7200, (START - 2_400_000) / 1000, 'Round moved to an earlier start', 0]);
      expect(await at(START - 1_800_000)).toBe(true);
    });

    it('is right again after the clock of the computer was set back', async () => {
      expect(await at(END)).toBe(false);
      expect(await at(END - 60_000)).toBe(true);
    });
  });

  it('still answers when the storage of the site is full', async () => {
    document.body.innerHTML = '<span class="countdown before-contest-2291-finish">00:14:00</span>';
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await expect(isAnyContestRunning()).resolves.toBeTypeOf('boolean');
    await expect(runningContestClock(CONTEST)).resolves.not.toBeNull();
    vi.restoreAllMocks();
  });
});

describe('isContestRunningOnPage', () => {
  const aside = (state: string, time: string): string =>
    `<div id="sidebar"><table class="rtable"><tbody><tr><td><span class="contest-state-phase">${state}</span></td></tr>
     <tr><td><span class="countdown before-contest-2291-finish">${time}</span></td></tr></tbody></table></div>`;
  const standings = (state: string, more = ''): string =>
    `<div><span class="contest-status">${state}</span>${more}</div>`;

  it.each([
    ['a contest page during the round', aside('Contest is running', '01:18:56'), true],
    ['its standings', standings('Contest is running', '<br><span class="countdown">01:18:38</span>'), true],
    ['a finished contest', aside('Finished', 'Practice'), false],
    ['a virtual run', aside('Virtual contest is running', '01:18:56'), false],
    ['final standings', standings('Final standings'), false],
    ['a page of no contest', '<div id="sidebar"></div>', false],
  ])('on %s', (_, html, expected) => {
    document.body.innerHTML = html;
    expect(isContestRunningOnPage()).toBe(expected);
  });
});
