import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cached, cacheStorageKey } from '@/core/storage/cache';
import type * as Queries from '@/platforms/codeforces/api/queries';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import { emptyPeople, forgetLoadedPeople, updatePeople } from '@/platforms/codeforces/people/people-store';
import { isKeyboardOverlayOpen } from '@/platforms/codeforces/shortcut-keys';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { getSettings, saveSettings } from '@/settings/settings';
import { previewTheme } from '@/themes/theme-controller';
import { clickFromPageScript, pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import type * as NextContest from './next-contest';
import { createCommandPalette } from './palette';

vi.mock('@/themes/theme-controller', async (importActual) => ({
  ...(await importActual<object>()),
  previewTheme: vi.fn(),
}));

/** Lists a test holds back, as Codeforces does when it is slow. */
const late: { problemset?: () => Promise<unknown>; upcoming?: () => Promise<unknown> } = {};
vi.mock('@/platforms/codeforces/api/queries', async (importActual) => {
  const actual = await importActual<typeof Queries>();
  return { ...actual, getProblemset: () => (late.problemset ?? actual.getProblemset)() };
});
vi.mock('./next-contest', async (importActual) => {
  const actual = await importActual<typeof NextContest>();
  return { ...actual, loadUpcomingContests: () => (late.upcoming ?? actual.loadUpcomingContests)() };
});

const SIGNED_IN = '<div class="lang-chooser"><a href="/profile/me">me</a></div>';
/** The cache key of the user's submissions in `api/queries.ts`. */
const MY_SUMMARY = 'user3:me';
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.oc-palette__item')];
const rowWith = (label: string): HTMLElement | undefined => rows().find((row) => row.textContent.includes(label));
const listText = (): string => document.querySelector('.oc-palette__list')?.textContent ?? '';
const field = (): HTMLInputElement => {
  const input = document.querySelector<HTMLInputElement>('.oc-palette input');
  if (!input) throw new Error('The palette is closed');
  return input;
};
const press = (key: string): void => {
  field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

describe('createCommandPalette', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    await cached('problemset', 60_000, () => Promise.resolve([]));
    await cached('contests', 60_000, () => Promise.resolve({}));
    await cached('upcoming', 60_000, () => Promise.resolve([]));
  });
  afterEach(() => {
    delete late.problemset;
    delete late.upcoming;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('finds notes by their keys without reading the whole storage area', async () => {
    const noteKey = STORAGE_KEYS.note('1932C');
    const cacheKey = cacheStorageKey('user2:tourist');
    await fakeBrowser.storage.local.set({
      [noteKey]: { text: 'Binary search on the answer', t: 1 },
      [cacheKey]: { t: 1, v: { problems: [] } },
    });
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([noteKey, cacheKey]));
    const get = vi.spyOn(fakeBrowser.storage.local, 'get');
    await createCommandPalette({ kind: 'other' }).show('the answer');
    expect(get).not.toHaveBeenCalledWith(null);
    expect(get).not.toHaveBeenCalledWith(expect.arrayContaining([cacheKey]));
    expect(document.querySelector('.oc-palette')?.textContent).toContain('search on the answer');
  });

  describe('Enter', () => {
    const person = (handle: string, name: string) => ({
      handle,
      name,
      rating: 1500,
      sources: ['visited' as const],
      visitedAt: 1,
      readAt: Date.now(),
    });
    const enter = (init: KeyboardEventInit = {}): void => {
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true, ...init }),
      );
    };
    const type = (text: string): void => {
      field().value = text;
      field().dispatchEvent(new Event('input', { bubbles: true }));
    };
    let opened: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
      document.body.innerHTML = SIGNED_IN;
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
      opened = vi.spyOn(window, 'open').mockReturnValue(null);
      await updatePeople('me', () => ({
        ...emptyPeople('me'),
        people: { quiet_owl: person('quiet_owl', 'Mina Park'), watson: person('watson', 'Wat Son') },
      }));
      forgetLoadedPeople();
    });

    it('pressed before the saved people are read opens the same row as on a later open (S22)', async () => {
      const get = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local);
      let answer = (): void => undefined;
      vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation(async (keys?: unknown) => {
        if (JSON.stringify(keys).includes(STORAGE_KEYS.peoplePictures))
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
        return get<Record<string, unknown>>(keys as string);
      });
      const settings = await getSettings();
      const palette = createCommandPalette({ kind: 'other' });
      const shown = palette.show();
      await vi.waitFor(() => {
        expect(rows().length).toBeGreaterThan(0);
      });
      type('quiet');
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(listText()).not.toContain('quiet_owl');
      enter();
      expect(opened).not.toHaveBeenCalled();
      answer();
      await shown;
      expect(opened).toHaveBeenCalledExactlyOnceWith('/profile/quiet_owl', '_blank');
      expect(await getSettings()).toEqual(settings);
      expect(palette.isOpen()).toBe(false);
      await palette.show('quiet');
      enter();
      expect(opened).toHaveBeenLastCalledWith('/profile/quiet_owl', '_blank');
    });

    it('never opens a stranger who came after the rows were shown (S1)', async () => {
      const problem = {
        key: '4A',
        contestId: 4,
        index: 'A',
        name: 'Watermelon',
        rating: 800,
        tags: [],
        solvedCount: 1,
      };
      await fakeBrowser.storage.local.remove(cacheStorageKey('problemset'));
      await cached('problemset', 60_000, () => Promise.resolve([problem]));
      const line = 'watermelon_fan|watermelon_fan|<span title="Expert watermelon_fan" class="user-blue">w</span>';
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response(line))),
      );
      await createCommandPalette({ kind: 'other' }).show('waterm');
      await vi.waitFor(() => {
        expect(listText()).toContain('watermelon_fan');
      });
      type('watermelo');
      expect(listText()).toContain('watermelon_fan');
      enter();
      expect(opened).toHaveBeenCalledExactlyOnceWith('/problemset/problem/4/A', '_blank');
    });

    it('of an input method accepts a word and opens nothing (S23)', async () => {
      await createCommandPalette({ kind: 'other' }).show('quiet');
      enter({ isComposing: true });
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- the palette reads it for the input methods that set only it
      enter({ keyCode: 229 });
      expect(opened).not.toHaveBeenCalled();
      enter();
      expect(opened).toHaveBeenCalledOnce();
    });
  });

  it('asks the handle search again at the next key after it failed (S25)', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (!url.startsWith('/data/handles')) return Promise.reject(new Error('offline'));
        asked.push(url.split('=')[1] ?? '');
        return Promise.resolve(
          asked.length === 1 ? new Response('', { status: 500 }) : new Response('dark_knight|dark_knight|'),
        );
      }),
    );
    await createCommandPalette({ kind: 'other' }).show('dark');
    await vi.waitFor(() => {
      expect(listText()).toContain('The handle search did not answer');
    });
    expect(listText()).not.toMatch(/person matches/);
    field().value = 'dark_';
    field().dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(listText()).toContain('dark_knight');
    });
    expect(asked).toEqual(['dark', 'dark_']);
  });

  it('selects the first person of Codeforces when nothing else was found (S26)', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    const lines = ['zzqa', 'zzqb'].map(
      (handle) =>
        `${handle}|${handle}|<span title="Grandmaster ${handle}" class="rated-user user-red">${handle}</span>`,
    );
    const answer = Promise.withResolvers<{ ok: boolean; text: () => Promise<string> }>();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.startsWith('/data/handles?q=zzq') ? answer.promise : Promise.reject(new Error('offline')),
      ),
    );
    document.body.innerHTML =
      '<div class="menu-list-container"><form action="/search"><input name="query"></form></div>';
    await createCommandPalette({ kind: 'other' }).show('zzq');
    const texts = () => rows().map((row) => row.textContent);
    const selected = () => document.querySelector('.oc-palette__item.is-active')?.textContent;
    const before = selected();
    expect(before).toContain('Search Codeforces');
    expect(texts().findIndex((row) => row.includes('Searching Codeforces'))).toBeLessThan(
      texts().findIndex((row) => row === before),
    );
    answer.resolve({ ok: true, text: () => Promise.resolve(lines.join('\n')) });
    await vi.waitFor(() => {
      expect(texts().join(' ')).toMatch(/zzqa.*zzqb.*Search Codeforces/);
    });
    expect(selected()).toContain('zzqa');
  });

  it.each([
    ['the offer of people search', 'nobody here', 'Turn on', 'peopleSearch', true],
    ['a rating mode', '> ratings hidden', 'Problem ratings: Hidden', 'ratingDisplay', 'hidden'],
    ['a setting', '>practice timer', 'Practice timer: on', 'practiceTimer', false],
  ] as const)('runs %s for the person and never for a page script', async (_name, query, label, setting, value) => {
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    document.body.innerHTML = `${SIGNED_IN}<div class="menu-list-container"><form action="/search"><input name="query"></form></div>`;
    await createCommandPalette({ kind: 'other' }).show(query);
    await vi.waitFor(() => {
      expect(rowWith(label)).toBeDefined();
    });
    const before = await getSettings();
    expect(before[setting]).not.toBe(value);
    field().dispatchEvent(pageScriptEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    clickFromPageScript(rowWith(label));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await getSettings()).toEqual(before);
    rowWith(label)?.click();
    await vi.waitFor(async () => {
      expect((await getSettings())[setting]).toBe(value);
    });
  });

  describe('hidden ratings and tags', () => {
    beforeEach(() => {
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    });

    it('come back only after a second choice, and Enter twice keeps them hidden', async () => {
      await saveSettings({ ratingDisplay: 'hidden', hideTags: true });
      const palette = createCommandPalette({ kind: 'other' });
      await palette.show('>ratings shown');
      press('Enter');
      expect(palette.isOpen()).toBe(true);
      expect(rows().map((row) => row.textContent)).toEqual(['Keep ratings hidden', 'Show ratings']);
      press('Enter');
      expect(palette.isOpen()).toBe(false);
      expect((await getSettings()).ratingDisplay).toBe('hidden');

      await palette.show('>ratings shown');
      press('Enter');
      press('ArrowDown');
      press('Enter');
      await vi.waitFor(async () => {
        expect((await getSettings()).ratingDisplay).toBe('shown');
      });
      // A closed palette stays in the page for its fade.
      await vi.waitFor(() => {
        expect(rows()).toEqual([]);
      });

      await palette.show('>hide problem tags');
      press('Enter');
      expect(rows().map((row) => row.textContent)).toEqual(['Keep tags hidden', 'Show tags']);
      expect((await getSettings()).hideTags).toBe(true);
    });

    it('drops the question when the text changes', async () => {
      await saveSettings({ ratingDisplay: 'hidden' });
      await createCommandPalette({ kind: 'other' }).show('>ratings shown');
      press('Enter');
      field().value = '>practice timer';
      field().dispatchEvent(new Event('input'));
      expect(rows()[0]?.textContent).toContain('Practice timer: on');
    });

    it('are hidden with one choice', async () => {
      await createCommandPalette({ kind: 'other' }).show('>ratings hidden');
      press('Enter');
      await vi.waitFor(async () => {
        expect((await getSettings()).ratingDisplay).toBe('hidden');
      });
    });
  });

  it('opens before storage answers, says that submissions load, and then shows them', async () => {
    document.body.innerHTML = SIGNED_IN;
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    const summaryKey = cacheStorageKey(MY_SUMMARY);
    const tried = {
      key: '4A',
      contestId: 4,
      index: 'A',
      name: 'Watermelon',
      rating: 800,
      tags: [],
      tries: 2,
      lastAt: 1,
    };
    const stored = { [summaryKey]: { t: Date.now(), v: { problems: [{ ...tried, solvedAt: 0 }] } } };
    await fakeBrowser.storage.local.set(stored);
    await getSettings();
    let answer = (): void => undefined;
    const get = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local);
    const isSummaryRead = (keys: unknown): boolean => [keys].flat().includes(summaryKey);
    const reads = vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation(async (keys?: unknown) => {
      if (isSummaryRead(keys))
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
      return get<Record<string, unknown>>(keys as string);
    });
    const shown = createCommandPalette({ kind: 'other' }).show('u');
    await vi.waitFor(() => {
      expect(listText()).toContain('Loading your submissions');
    });
    await vi.waitFor(() => {
      expect(reads.mock.calls.some(([keys]) => isSummaryRead(keys))).toBe(true);
    });
    expect(listText()).not.toMatch(/\b0\b/);
    answer();
    await shown;
    expect(listText()).toContain('1 problem you tried and never solved');
    expect(listText()).toContain('Watermelon');
  });

  it('fills "u" when a page loads the submissions while the palette is open', async () => {
    document.body.innerHTML = SIGNED_IN;
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    await createCommandPalette({ kind: 'other' }).show('u');
    expect(listText()).toContain('Your submissions are not loaded yet');
    await cached(MY_SUMMARY, 60_000, () => Promise.resolve({ problems: [] }));
    await vi.waitFor(() => {
      expect(listText()).toContain('Nothing to upsolve');
    });
  });

  it('lets the exit transition finish when one transition duration is missing', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    const palette = createCommandPalette({ kind: 'other' });
    await palette.show();
    vi.useFakeTimers();
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transitionDuration: '0.2s, ' } as CSSStyleDeclaration);
    palette.toggle();
    vi.advanceTimersByTime(100);
    expect(document.querySelector('.oc-palette')).not.toBeNull();
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.oc-palette')).toBeNull();
  });

  describe('one search', () => {
    const type = (text: string): void => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
    };
    const trusted = (key: string): void => {
      vi.spyOn(Event.prototype, 'isTrusted', 'get').mockReturnValue(true);
      field().setSelectionRange(field().value.length, field().value.length);
      press(key);
    };
    const active = (): string => document.querySelector('.oc-palette .is-active')?.textContent ?? '';

    beforeEach(async () => {
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
      document.body.innerHTML = SIGNED_IN;
      await createCommandPalette({ kind: 'other' }).show();
    });

    it('opens the theme list from "th" and Enter, shows a theme while it is selected, and Esc puts all back', async () => {
      type('th');
      expect(active()).toContain('Theme');
      trusted('Enter');
      expect(field().value).toBe('theme ');
      vi.mocked(previewTheme).mockClear();
      trusted('ArrowDown');
      trusted('ArrowDown');
      trusted('ArrowDown');
      await vi.waitFor(() => {
        expect(previewTheme).toHaveBeenLastCalledWith(expect.any(String));
      });
      // A held arrow restyles the page for the theme it stops at, not for each one on the way.
      expect(previewTheme).toHaveBeenCalledTimes(1);
      trusted('Escape');
      await vi.waitFor(() => {
        expect(previewTheme).toHaveBeenLastCalledWith(null);
      });
      expect(field().value).toBe('th');
      trusted('Escape');
      expect(document.querySelector('.oc-palette[open]')).toBeNull();
    });

    it('goes to one kind with the right arrow at the end of the text, and back with Esc', () => {
      type('notes');
      trusted('ArrowRight');
      expect(field().value).toBe('pages: notes');
      expect(document.querySelector('.oc-palette__kind.is-current')?.textContent).toContain('Pages');
      trusted('Escape');
      expect(field().value).toBe('notes');
    });

    it('turns a switch over in its row, stays open, and turns it back with the same key', async () => {
      type('practice timer');
      const isOn = () => document.querySelector('.is-active .oc-palette__switch')?.classList.contains('is-on');
      expect(isOn()).toBe(true);
      trusted('Enter');
      await vi.waitFor(() => {
        expect(isOn()).toBe(false);
      });
      expect((await getSettings()).practiceTimer).toBe(false);
      trusted('Enter');
      await vi.waitFor(() => {
        expect(isOn()).toBe(true);
      });
    });

    it('opens the choices of a setting on the one in use, and Enter keeps another', async () => {
      type('reading width');
      trusted('Enter');
      expect(field().value).toBe('reading width: ');
      expect(active()).toContain('Comfortable');
      trusted('ArrowDown');
      const chosen = active();
      expect(chosen).not.toContain('Comfortable');
      trusted('Enter');
      await vi.waitFor(async () => {
        expect((await getSettings()).readingWidth).not.toBe('comfortable');
      });
    });

    it('has a way to Customize Overclock at every moment', () => {
      const asked = vi.fn();
      const stop = onPageEvent('oc-open-settings', asked);
      vi.spyOn(Event.prototype, 'isTrusted', 'get').mockReturnValue(true);
      const gear = document.querySelector<HTMLElement>('.oc-palette__gear');
      expect(gear?.textContent).toBe('Customize Overclock');
      gear?.click();
      expect(asked).toHaveBeenCalledOnce();
      expect(document.querySelector('.oc-palette[open]')).toBeNull();
      stop();
    });

    it('keeps the selection under a pointer that does not move', () => {
      type('co');
      const before = active();
      const [, second] = rows();
      second?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      expect(active()).toBe(before);
    });
  });

  describe('lists that come late', () => {
    it('keeps a row for the next contest that says it is looked for, and then that nobody answered', async () => {
      await fakeBrowser.storage.local.remove(cacheStorageKey('upcoming'));
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
      document.body.innerHTML = SIGNED_IN;
      let fail: (reason: Error) => void = () => undefined;
      late.upcoming = () =>
        new Promise((_, reject) => {
          fail = reject;
        });
      const shown = createCommandPalette({ kind: 'other' }).show();
      await vi.waitFor(() => {
        expect(listText()).toContain('Looking for it');
      });
      const place = rows().findIndex((row) => row.textContent.includes('Looking for it'));
      await shown;
      fail(new Error('offline'));
      await vi.waitFor(() => {
        expect(rows()[place]?.textContent).toContain('Codeforces did not answer');
      });
      expect(rows()[place]?.getAttribute('href')).toBe('/contests');
    });

    it('leaves the rows of a typed text in place when the problems arrive, and offers them under it', async () => {
      await fakeBrowser.storage.local.remove(cacheStorageKey('problemset'));
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
      let answer: (problems: { t: number; value: [] }) => void = () => undefined;
      late.problemset = () =>
        new Promise((resolve) => {
          answer = resolve;
        });
      // The handle search says in its own row when it did not answer, which is not the change that is judged here.
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) =>
          url.startsWith('/data/handles') ? new Promise(() => undefined) : Promise.reject(new Error('offline')),
        ),
      );
      document.body.innerHTML = SIGNED_IN;
      await createCommandPalette({ kind: 'other' }).show('theme');
      field().value = 'contests';
      field().dispatchEvent(new Event('input', { bubbles: true }));
      expect(listText()).toContain('Loading the problems');
      const before = rows().map((row) => row.textContent);
      answer({ t: 1, value: [] });
      await vi.waitFor(() => {
        expect(listText()).toContain('Show what just loaded');
      });
      expect(
        rows()
          .map((row) => row.textContent)
          .slice(0, -1),
      ).toEqual(before.slice(0, -1));
    });
  });

  describe('the page behind', () => {
    beforeEach(async () => {
      vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
      document.body.innerHTML = `${SIGNED_IN}<button id="behind">Submit</button>`;
      await createCommandPalette({ kind: 'other' }).show();
    });

    it('gets no focus, no click and no scroll while the palette is open, and all of them after it', () => {
      const behind = document.querySelector<HTMLElement>('#behind');
      behind?.focus();
      behind?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      expect(document.activeElement).toBe(field());
      expect(document.documentElement.hasAttribute('data-oc-palette-open')).toBe(true);
      expect(isKeyboardOverlayOpen()).toBe(true);
      document.querySelector<HTMLElement>('.oc-palette-shield')?.click();
      expect(document.querySelector('.oc-palette[open], .oc-palette-shield')).toBeNull();
      expect(document.documentElement.hasAttribute('data-oc-palette-open')).toBe(false);
      behind?.focus();
      expect(document.activeElement).toBe(behind);
    });

    it('closes with Esc when the focus is not in the field', () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(document.querySelector('.oc-palette[open]')).toBeNull();
    });
  });
});
