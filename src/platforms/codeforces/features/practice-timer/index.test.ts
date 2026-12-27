// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { isExtensionGone, watchExtensionContext } from '@/core/features/extension-context';
import { cacheStorageKey } from '@/core/storage/cache';
import { keepNoteForReload } from '@/platforms/codeforces/notes/reload-notes';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { practiceTimer } from '.';
import type { PracticeTimerState } from './timer-math';

const LONG_AGO_SECONDS = Math.floor(Date.now() / 1000) - 90 * 24 * 3600;

async function startOn(path: string, beforeReady?: (key: string) => void, handle = ''): Promise<string> {
  const header = `<div id="header"><div class="lang-chooser"><a href="/profile/${handle}">${handle}</a></div></div>`;
  document.body.innerHTML = `${handle && header}<div class="oc-problem-head"><span class="oc-problem-head__tools"></span></div>`;
  const url = new URL(`https://codeforces.com${path}`);
  const started = practiceTimer.start(url);
  const key = parseProblemRoute(url.pathname)!.key;
  beforeReady?.(key);
  await started;
  return key;
}

function sendProgress(detail: { key: string; solvedAt: number }): void {
  emitPageEvent('oc-problem-progress', detail);
}

async function storedTimer(key: string, handle = ''): Promise<PracticeTimerState | undefined> {
  const timerKey = STORAGE_KEYS.timer(key, handle);
  return (await fakeBrowser.storage.local.get<Record<string, PracticeTimerState | undefined>>(timerKey))[timerKey];
}

const chip = (): HTMLElement => document.querySelector<HTMLElement>('.oc-timer')!;
const button = (label: string): HTMLElement =>
  [...chip().querySelectorAll<HTMLElement>('button')].find(
    (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent) === label,
  )!;

describe('practice timer and the fresh submission summary', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('stops with no solve time when the fresh summary says the problem was solved long ago', async () => {
    const key = await startOn('/problemset/problem/4/A');
    expect(chip().className).toContain('is-running');
    sendProgress({ key, solvedAt: LONG_AGO_SECONDS });
    expect(chip().className).toContain('is-done');
    expect(chip().hidden).toBe(true);
    await vi.waitFor(async () => {
      expect(await storedTimer(key)).toMatchObject({ done: true, solvedIn: 0, since: null });
    });
  });

  it('never starts when the fresh summary arrives before the timer is ready', async () => {
    const key = await startOn('/contest/2294/problem/A', (problemKey) => {
      sendProgress({ key: problemKey, solvedAt: LONG_AGO_SECONDS });
    });
    expect(chip().className).toContain('is-done');
    await vi.waitFor(async () => {
      expect((await storedTimer(key))?.solvedIn).toBe(0);
    });
  });

  it('keeps counting when the fresh summary is about another problem or not solved', async () => {
    const key = await startOn('/problemset/problem/5/B');
    sendProgress({ key: '4A', solvedAt: LONG_AGO_SECONDS });
    sendProgress({ key, solvedAt: 0 });
    expect(chip().className).toContain('is-running');
  });
});

describe('practice timer while storage answers', () => {
  it('keeps the room of the toolbar it is about to draw, with the same boxes', async () => {
    fakeBrowser.reset();
    const get = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local) as (keys: unknown) => Promise<object>;
    let answer = (): void => undefined;
    vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementationOnce(async (keys?: unknown) => {
      await new Promise<void>((resolve) => {
        answer = resolve;
      });
      return get(keys);
    });
    const shape = (): string[] =>
      [...document.querySelectorAll('.oc-problem-head__toolbar > *')].map((part) => part.className);
    const started = startOn('/problemset/problem/7/C');
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-problem-head__toolbar--room')).not.toBeNull();
    });
    const room = shape();
    answer();
    await started;
    expect(document.querySelectorAll('.oc-problem-head__toolbar').length).toBe(1);
    expect(document.querySelector('.oc-problem-head__toolbar--room')).toBeNull();
    expect(shape()).toEqual(room);
    expect(room).toContain('oc-timer-slot');
  });

  it('draws a saved note, and no timer yet, while the stored submissions are still being read', async () => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('8D')]: { text: 'Sort first', t: 1 } });
    const get = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local) as (keys: unknown) => Promise<object>;
    let answer = (): void => undefined;
    const reads = vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation(async (keys?: unknown) => {
      if (JSON.stringify(keys).includes('cache:user'))
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
      return get(keys);
    });
    const started = startOn('/problemset/problem/8/D', undefined, 'me');
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-note:not([hidden])')).not.toBeNull();
    });
    expect(chip().hidden).toBe(true);
    expect(chip().closest('.oc-timer-slot')).not.toBeNull();
    answer();
    await started;
    expect(chip().hidden).toBe(false);
    reads.mockRestore();
  });

  it('keeps the room when the problem turns out to be solved and the timer leaves', async () => {
    const key = await startOn('/problemset/problem/4/A');
    sendProgress({ key, solvedAt: LONG_AGO_SECONDS });
    expect(chip().hidden).toBe(true);
    expect(chip().parentElement?.matches('.oc-problem-head__toolbar > .oc-timer-slot:not([hidden])')).toBe(true);
  });
});

describe('practice timer pressed by a page script', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('neither stops nor resets', async () => {
    await startOn('/problemset/problem/6/D');
    clickFromPageScript(button('Pause the timer'));
    clickFromPageScript(button('Reset the timer'));
    expect(chip().className).toContain('is-running');
    expect(button('Reset the timer')).toBeTruthy();
  });
});

describe('practice timer after a reload', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const reload = async (path: string): Promise<void> => {
    window.dispatchEvent(new Event('pagehide'));
    await startOn(path);
  };

  it("stays paused after the user's own pause, and runs again only after Resume", async () => {
    const path = '/problemset/problem/15/A';
    const key = await startOn(path);
    button('Pause the timer').click();
    await vi.waitFor(async () => {
      expect(await storedTimer(key)).toMatchObject({ pausedByUser: true, since: null });
    });
    await reload(path);
    expect(chip().className).toContain('is-paused');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pointermove'));
    expect(chip().className).toContain('is-paused');

    button('Resume the timer').click();
    await vi.waitFor(async () => {
      expect(await storedTimer(key)).toMatchObject({ pausedByUser: false });
    });
    await reload(path);
    expect(chip().className).toContain('is-running');
  });

  it('runs again after a pause Overclock made: the page closed, a hidden tab or idle minutes', async () => {
    const path = '/problemset/problem/15/B';
    const key = await startOn(path);
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(async () => {
      expect((await storedTimer(key))?.since).toBeNull();
    });
    expect((await storedTimer(key))?.pausedByUser).toBeUndefined();
    await reload(path);
    expect(chip().className).toContain('is-running');
  });
});

it('starts from zero for another account and leaves the time of the first one alone', async () => {
  fakeBrowser.reset();
  const ofAlice = { spent: 40 * 60_000, since: null, done: true, solvedIn: 40 * 60_000 };
  await fakeBrowser.storage.local.set({ [STORAGE_KEYS.timer('15C', 'alice')]: ofAlice });
  document.body.innerHTML =
    '<div class="lang-chooser"><a href="/profile/bob">bob</a></div><div class="oc-problem-head"><span class="oc-problem-head__tools"></span></div>';
  await practiceTimer.start(new URL('https://codeforces.com/problemset/problem/15/C'));
  expect(chip().className).toContain('is-running');
  button('Pause the timer').click();
  await vi.waitFor(async () => {
    expect(await storedTimer('15C', 'bob')).toMatchObject({ pausedByUser: true });
  });
  expect(await storedTimer('15C', 'alice')).toEqual(ofAlice);
});

describe('the timers of other problems', () => {
  it('stay when the person never submitted to them', async () => {
    fakeBrowser.reset();
    const other = { spent: 40 * 60_000, since: null, done: false, solvedIn: 0 };
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.timer('1A', 'me')]: other,
      [cacheStorageKey('user3:me')]: { t: Date.now(), v: { problems: [], log: [], gymLog: [] } },
    });
    const url = new URL('https://codeforces.com/problemset/problem/15/C');
    document.body.innerHTML =
      '<div class="lang-chooser"><a href="/profile/me">me</a></div><div class="oc-problem-head"><span class="oc-problem-head__tools"></span></div>';
    await practiceTimer.start(url);
    await new Promise((done) => setTimeout(done, 50));
    expect(await storedTimer('1A', 'me')).toEqual(other);
  });
});

describe('a note that was written after Overclock was updated', () => {
  it('is in the editor from the first look, not only in the storage', async () => {
    fakeBrowser.reset();
    const key = '15D';
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note(key)]: { text: 'before', t: 1, name: '', path: '' } });
    keepNoteForReload({ key, base: 'before', text: 'before AND after', t: 2, name: '', path: '' });
    await startOn('/problemset/problem/15/D');
    expect(document.querySelector('textarea')?.value).toBe('before AND after');
  });
});

describe('practice timer keyboard focus', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('keeps focus on the matching button when the chip rebuilds', async () => {
    await startOn('/problemset/problem/6/C');
    button('Pause the timer').focus();
    button('Pause the timer').click();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Resume the timer');

    button('Resume the timer').click();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Pause the timer');

    button('Reset the timer').focus();
    button('Reset the timer').click();
    expect(document.activeElement?.textContent).toBe('Undo');

    button('Undo').click();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Reset the timer');
  });
});

describe('practice timer note open in two tabs', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const shownNote = (): string | undefined =>
    document.querySelector<HTMLTextAreaElement>('.oc-note:not([hidden]) .oc-note__text')?.value;
  const saveFromOtherTab = (key: string, text: string): Promise<void> =>
    fakeBrowser.storage.local.set({ [STORAGE_KEYS.note(key)]: { text, t: Date.now(), name: key } });

  it('shows the newer note another tab saved while this tab is not editing it', async () => {
    await saveFromOtherTab('7A', 'Try two pointers');
    const key = await startOn('/problemset/problem/7/A');
    expect(shownNote()).toBe('Try two pointers');
    await saveFromOtherTab(key, 'Binary search on the answer');
    expect(shownNote()).toBe('Binary search on the answer');
    await fakeBrowser.storage.local.remove(STORAGE_KEYS.note(key));
    expect(shownNote()).toBeUndefined();
  });

  it('keeps the text this tab is editing when another tab saves', async () => {
    await saveFromOtherTab('8B', 'Try two pointers');
    const key = await startOn('/problemset/problem/8/B');
    const textarea = document.querySelector<HTMLTextAreaElement>('.oc-note__text')!;
    textarea.focus();
    textarea.value = 'Try two pointers, then sort';
    textarea.dispatchEvent(new Event('input'));
    await saveFromOtherTab(key, 'Binary search on the answer');
    expect(shownNote()).toBe('Try two pointers, then sort');
  });
});

describe('the note on the problem page', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });
  const noteOf = async (key: string): Promise<unknown> =>
    (await fakeBrowser.storage.local.get(STORAGE_KEYS.note(key)))[STORAGE_KEYS.note(key)];
  const write = (text: string): void => {
    const textarea = document.querySelector<HTMLTextAreaElement>('.oc-note__text')!;
    textarea.focus();
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
  };

  it('saves the last typed words when the tab closes right after them', async () => {
    const key = await startOn('/problemset/problem/11/A');
    document.querySelector<HTMLElement>('.oc-problem-head__toolbar > .oc-button')?.click();
    write('Greedy');
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(async () => {
      expect(await noteOf(key)).toMatchObject({ text: 'Greedy' });
    });
  });

  it('keeps the text of another tab under the text being written here', async () => {
    const key = await startOn('/problemset/problem/12/B');
    document.querySelector<HTMLElement>('.oc-problem-head__toolbar > .oc-button')?.click();
    write('Sort');
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note(key)]: { text: 'Binary search', t: 5, name: key } });
    document.querySelector<HTMLElement>('.oc-note__text')?.blur();
    await vi.waitFor(async () => {
      expect(await noteOf(key)).toMatchObject({ text: 'Sort\n\n---\n\nBinary search' });
    });
    expect(document.querySelector<HTMLTextAreaElement>('.oc-note__text')?.value).toContain('Binary search');
  });

  it('takes a rendered note out of the Tab order', async () => {
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('13C')]: { text: 'Median', t: 5, name: '13C' } });
    await startOn('/problemset/problem/13/C');
    expect(document.querySelector<HTMLTextAreaElement>('.oc-note__text')?.tabIndex).toBe(-1);
  });

  it('works on a group problem, without a timer, and keeps the address of the group', async () => {
    const key = await startOn('/group/abc/contest/14/problem/a');
    expect(chip()).toBeNull();
    document.querySelector<HTMLElement>('.oc-problem-head__toolbar > .oc-button')?.click();
    write('Parity');
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(async () => {
      expect(await noteOf(key)).toMatchObject({ path: '/group/abc/contest/14/problem/A' });
    });
  });
});

describe('practice timer open in two tabs', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const MINUTES_20 = 20 * 60_000;
  const recordInOtherTab = (key: string, timer: Partial<PracticeTimerState>): Promise<void> =>
    fakeBrowser.storage.local.set({
      [STORAGE_KEYS.timer(key, '')]: { spent: 0, since: null, done: false, solvedIn: 0, ...timer },
    });

  it('keeps the larger time another tab recorded when this tab saves from an older copy', async () => {
    vi.spyOn(fakeBrowser.storage.onChanged, 'addListener').mockImplementation(() => undefined);
    const key = await startOn('/problemset/problem/9/A');
    await recordInOtherTab(key, { spent: MINUTES_20 });
    button('Pause the timer').click();
    await vi.waitFor(async () => {
      expect((await storedTimer(key))?.since).toBeNull();
    });
    button('Resume the timer').click();
    await vi.waitFor(async () => {
      expect((await storedTimer(key))?.since).not.toBeNull();
    });
    expect((await storedTimer(key))?.spent).toBeGreaterThanOrEqual(MINUTES_20);
    vi.restoreAllMocks();
  });

  it('shows the time another tab recorded, and a reset and its undo here still win', async () => {
    const key = await startOn('/problemset/problem/9/B');
    await recordInOtherTab(key, { spent: MINUTES_20 });
    expect(chip().textContent).toContain('20:0');
    button('Reset the timer').click();
    await vi.waitFor(async () => {
      expect((await storedTimer(key))?.spent).toBeLessThan(60_000);
    });
    button('Undo').click();
    await vi.waitFor(async () => {
      expect((await storedTimer(key))?.spent).toBeGreaterThanOrEqual(MINUTES_20);
    });
  });
});

describe('practice timer over an update', () => {
  const MINUTE = 60_000;
  const { id } = fakeBrowser.runtime;
  const time = (): string => chip().querySelector('.oc-timer__time')!.textContent;
  const updateExtension = (): void => {
    Object.assign(fakeBrowser.runtime, { id: undefined });
    isExtensionGone();
  };
  /** Loads the page again, now with the new version. */
  const reload = async (path: string, handle = ''): Promise<void> => {
    window.dispatchEvent(new Event('pagehide'));
    document.querySelector<HTMLElement>('.oc-reload-notice-close')?.click();
    Object.assign(fakeBrowser.runtime, { id });
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
    await startOn(path, undefined, handle);
  };
  const keepActive = async (minutes: number): Promise<void> => {
    for (let minute = 0; minute < minutes; minute++) {
      window.dispatchEvent(new Event('pointermove'));
      await vi.advanceTimersByTimeAsync(MINUTE);
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    fakeBrowser.reset();
    sessionStorage.clear();
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
  });

  afterEach(() => {
    Object.assign(fakeBrowser.runtime, { id });
    vi.useRealTimers();
  });

  it('counts the 25 minutes on the old page too', async () => {
    await startOn('/problemset/problem/9/C');
    await keepActive(5);
    updateExtension();
    await keepActive(25);
    expect(time()).toBe('30:00');
    await reload('/problemset/problem/9/C');
    expect(time()).toBe('30:00');
    await keepActive(1);
    expect(time()).toBe('31:00');
  });

  it('gives the time of one account to no other, and back to the one who counted it', async () => {
    const path = '/problemset/problem/9/E';
    const key = await startOn(path, undefined, 'Alice');
    await keepActive(5);
    updateExtension();
    await keepActive(3);
    await reload(path, 'bob');
    expect(time()).toBe('0:00');
    await vi.advanceTimersByTimeAsync(1000);
    expect((await storedTimer(key, 'bob'))?.spent).toBe(0);
    await reload(path, 'alice');
    expect(time()).toBe('8:00');
  });

  it('keeps a pause that the person made on the old page', async () => {
    await startOn('/problemset/problem/9/D');
    await keepActive(5);
    updateExtension();
    button('Pause the timer').click();
    await keepActive(20);
    await reload('/problemset/problem/9/D');
    expect(time()).toBe('5:00');
    expect(chip().className).toContain('is-paused');
  });
});
