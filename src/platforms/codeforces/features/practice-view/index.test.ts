// @vitest-environment happy-dom
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { loadPracticeLog } from '@/platforms/codeforces/practice/practice-sources';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { saveSettings } from '@/settings/settings';

import { practiceView } from '.';
import { coverWhileLoading, removeCover } from './frame';
import type { PracticeView, PracticeViewHost } from './practice-view-host';

const close = vi.fn<PracticeView['close']>();
const openView = vi.fn<(host: PracticeViewHost) => PracticeView>(() => ({ close }));

const back = vi.fn();
/** Changes the address without a new entry; the tests send the event a browser would. */
const goTo = (address: string, state: unknown = null): void => {
  history.replaceState(state, '', address);
};
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
const press = (key: string): void => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
};
const cover = (): Element | null => document.querySelector('.oc-practice-cover');

/** The listeners live as long as the page, so the feature starts once, as it does there. */
beforeAll(() => {
  goTo('/problemset');
  void practiceView.start(new URL('https://codeforces.com/problemset'));
});

beforeEach(async () => {
  window.ocOpenPracticeView = openView;
  vi.spyOn(history, 'back').mockImplementation(back);
  Object.assign(fakeBrowser.storage.local, {
    getKeys: async () => Object.keys(await fakeBrowser.storage.local.get(null)),
  });
  await saveSettings({ practicePage: true });
});

afterEach(async () => {
  goTo('/problemset');
  dispatchEvent(new PopStateEvent('popstate'));
  await settle();
  cover()?.remove();
  vi.clearAllMocks();
});

describe('opening', () => {
  it('adds one history entry that is marked as its own', async () => {
    goTo('/problemset/problem/1/A#comment-5');
    const entries = history.length;
    emitPageEvent('oc-open-practice');
    await vi.waitFor(() => {
      expect(openView).toHaveBeenCalledOnce();
    });
    expect(location.hash).toBe('#oc-practice');
    expect(history.length).toBe(entries + 1);
    expect(history.state).toEqual({ ocPractice: true });
    expect(openView.mock.lastCall?.[0].isReturn).toBe(false);
    emitPageEvent('oc-open-practice');
    await settle();
    expect(openView).toHaveBeenCalledOnce();
    expect(history.length).toBe(entries + 1);
  });

  it('marks the entry that a link to the address added', async () => {
    goTo('/problemset#oc-practice');
    dispatchEvent(new HashChangeEvent('hashchange'));
    await vi.waitFor(() => {
      expect(openView).toHaveBeenCalledOnce();
    });
    expect(history.state).toEqual({ ocPractice: true });
  });

  it('takes no key of the page itself: the shared key map holds its shortcut', async () => {
    for (const key of ['p', 'r', 'm']) {
      press('g');
      press(key);
    }
    await settle();
    expect(openView).not.toHaveBeenCalled();
  });

  it('stays closed and asks for nothing when the setting is off', async () => {
    await saveSettings({ practicePage: false });
    const fetched = vi.spyOn(globalThis, 'fetch');
    emitPageEvent('oc-open-practice');
    await settle();
    expect(openView).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('closing', () => {
  const opened = async (): Promise<PracticeViewHost> => {
    await vi.waitFor(() => {
      expect(openView).toHaveBeenCalled();
    });
    await settle();
    return openView.mock.lastCall![0];
  };

  it('goes back over its own entry, once, also after a reload', async () => {
    goTo('/problemset#oc-practice', { ocPractice: true });
    dispatchEvent(new PopStateEvent('popstate'));
    const host = await opened();
    expect(host.isReturn).toBe(true);
    host.leave();
    host.leave();
    expect(back).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    goTo('/problemset#comment-5');
    dispatchEvent(new PopStateEvent('popstate'));
    expect(close).toHaveBeenCalledOnce();
    expect(location.hash).toBe('#comment-5');
  });

  it('drops the hash of a bookmark and leaves the history alone', async () => {
    goTo('/problemset?tags=dp#oc-practice');
    dispatchEvent(new PopStateEvent('popstate'));
    const host = await opened();
    // happy-dom sends hashchange for replaceState, which no browser does, and the feature then marked the entry.
    history.replaceState(null, '');
    host.leave();
    expect(back).not.toHaveBeenCalled();
    expect(location.href).toMatch(/\/problemset\?tags=dp$/);
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('the host', () => {
  it('loads through the queue of the page and follows the notes', async () => {
    emitPageEvent('oc-open-practice');
    await vi.waitFor(() => {
      expect(openView).toHaveBeenCalled();
    });
    const host = openView.mock.lastCall![0];
    expect(host.load).toBe(loadPracticeLog);
    const listener = vi.fn();
    const stop = host.onNotesChanged(listener);
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('4A')]: { text: 'x', t: 1, name: 'A. Watermelon' } });
    await vi.waitFor(() => {
      expect(listener).toHaveBeenCalledExactlyOnceWith({ keys: new Set(['4A']), notReviewed: 1 });
    });
    stop();
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('1A')]: { text: 'x', t: 1, name: 'A' } });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(listener).toHaveBeenCalledOnce();
  });

  it('stops following after an update without an error, or the view would never close', async () => {
    emitPageEvent('oc-open-practice');
    await vi.waitFor(() => {
      expect(openView).toHaveBeenCalled();
    });
    const host = openView.mock.lastCall![0];
    const stops = [host.onNotesChanged(vi.fn()), host.onChoicesChanged(vi.fn())];
    const { runtime, storage } = fakeBrowser;
    const { id } = runtime;
    Object.assign(fakeBrowser, { storage: undefined });
    Object.assign(runtime, { id: undefined });
    try {
      for (const stop of stops) expect(stop).not.toThrow();
    } finally {
      Object.assign(fakeBrowser, { storage });
      Object.assign(runtime, { id });
    }
  });
});

// Last, because each test starts the feature once more and nothing stops the earlier ones.
describe('a page that starts at the address', () => {
  it('is covered until the view is there', async () => {
    goTo('/problemset#oc-practice');
    void practiceView.start(new URL('https://codeforces.com/problemset'));
    expect(cover()?.parentElement).toBe(document.documentElement);
    await vi.waitFor(() => {
      expect(cover()).toBeNull();
    });
    expect(openView).toHaveBeenCalled();
  });

  it('loses the cover and the hash when the setting is off', async () => {
    await saveSettings({ practicePage: false });
    goTo('/problemset#oc-practice');
    void practiceView.start(new URL('https://codeforces.com/problemset'));
    await vi.waitFor(() => {
      expect(cover()).toBeNull();
    });
    expect(openView).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
  });
});

describe('the first paint of a page that starts at the view', () => {
  const root = document.documentElement;
  const frame = { top: 56, band: 64, coversWindow: false, strip: true, open: 326, links: 88 };

  it('draws the title, the filters and the boxes where the view had them', async () => {
    coverWhileLoading(() => Promise.resolve({ filter: 'contests', frame }));
    expect(root.className).toContain('oc-view-open oc-view-starting');
    expect(cover()?.childElementCount).toBe(0);
    await settle();
    expect(cover()?.querySelector('.oc-practice__head .oc-practice__h1')?.textContent).toBe('My practice');
    expect(cover()?.querySelector('[aria-pressed="true"]')?.textContent).toBe('Contests');
    const heights = [...(cover()?.querySelectorAll<HTMLElement>('.oc-practice__card') ?? [])].map(
      (b) => b.style.height,
    );
    expect(heights).toEqual(['326px', '88px']);
    expect(cover()?.querySelector('[role="listitem"]')).toBeNull();
    removeCover(true);
    expect(cover()).toBeNull();
    expect(root.classList.contains('oc-view-starting')).toBe(false);
    expect(root.classList.contains('oc-view-open')).toBe(true);
  });

  it('draws the cards of the first days and a bone on each head line at their places, and no row', async () => {
    const days = {
      heads: [56, 300],
      cards: [
        [88, 192],
        [332, 48],
      ] as const,
    };
    coverWhileLoading(() => Promise.resolve({ filter: 'all', frame: { ...frame, ...days } }));
    await settle();
    const placed = (selector: string) =>
      [...(cover()?.querySelectorAll<HTMLElement>(`.oc-practice__log > ${selector}`) ?? [])].map(({ style }) => [
        style.top,
        style.height,
      ]);
    expect(placed('.oc-practice__card')).toEqual([
      ['88px', '192px'],
      ['332px', '48px'],
    ]);
    expect(placed('.oc-practice__day-head')).toEqual([
      ['56px', ''],
      ['300px', ''],
    ]);
    expect(cover()?.querySelectorAll('.oc-practice__day-bone')).toHaveLength(2);
    expect(cover()?.querySelector('.oc-practice__card > *')).toBeNull();
    removeCover(false);
  });

  it('gives the page back when the view did not open, also before the sizes were read', async () => {
    coverWhileLoading(() => Promise.resolve({ filter: 'all', frame }));
    removeCover(false);
    await settle();
    expect(cover()).toBeNull();
    expect(root.classList.contains('oc-view-open')).toBe(false);
    expect(root.style.getPropertyValue('--oc-view-scrollbar')).toBe('');
  });

  it('draws the title in a bar of its own in Classic, and no box it knows no size of', async () => {
    coverWhileLoading(() => Promise.resolve({ filter: 'all' }));
    await settle();
    expect(cover()?.querySelector('.oc-practice__window-bar .oc-practice__h1')).not.toBeNull();
    expect(cover()?.querySelector('.oc-practice__card')).toBeNull();
    removeCover(false);
  });
});
