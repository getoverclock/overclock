import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  MAX_SEEN_POSTS,
  postsSeenBefore,
  type SeenPosts,
  seenPostsOf,
  VISIT_GAP_MS,
  withPostsSeen,
} from '@/platforms/codeforces/seen-posts';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { saveSettings } from '@/settings/settings';

import { seenPosts } from './index';

const HOME = new URL('https://codeforces.com/');
const NOW = Date.UTC(2026, 11, 22, 12);
const MINUTE = 60_000;

const stored = async (): Promise<unknown> =>
  (await browser.storage.local.get<Record<string, unknown>>(STORAGE_KEYS.seenPosts))[STORAGE_KEYS.seenPosts];

const store = (ids: readonly number[], at = NOW - 24 * 60 * MINUTE): Promise<void> =>
  browser.storage.local.set({ [STORAGE_KEYS.seenPosts]: { at, before: [], ids } satisfies SeenPosts });

function drawFeed(ids: readonly number[]): void {
  document.body.innerHTML = `<div id="pageContent">${ids
    .map(
      (id) =>
        `<div data-id="${String(id)}"><div class="topic"><div class="title"><a href="/blog/entry/${String(id)}">P</a></div></div></div>`,
    )
    .join('')}</div>`;
}

const showTab = (state: DocumentVisibilityState): void => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
};

const label = (): Element | null => document.querySelector('.oc-seen-line');
const labelled = (): string | null => label()?.parentElement?.getAttribute('data-id') ?? null;

let idle: (() => void)[] = [];
let listeners: [string, EventListenerOrEventListenerObject][] = [];

/** Closes the page before, so its listeners do not answer for the next one. */
function closePage(): void {
  for (const [type, listener] of listeners) document.removeEventListener(type, listener);
  listeners = [];
  idle = [];
}

/** Loads home with `ids` at `now` and lets it become idle. */
async function openHome(ids: readonly number[], now = NOW): Promise<void> {
  closePage();
  vi.setSystemTime(now);
  drawFeed(ids);
  await seenPosts.start(HOME);
  for (const work of idle) work();
}

/** Lets a write end. `vi.waitFor` would move the faked clock, which the store holds. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

async function expectStored(value: SeenPosts): Promise<void> {
  await settle();
  expect(await stored()).toEqual(value);
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  closePage();
  showTab('visible');
  vi.stubGlobal('requestIdleCallback', (work: () => void) => idle.push(work));
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      listeners.push([type, listener]);
      add(type, listener);
    },
  );
});

afterEach(() => {
  closePage();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('seenPosts', () => {
  it('draws nothing on the first visit, and writes the ids only when the page is idle', async () => {
    drawFeed([3, 2, 1]);
    await seenPosts.start(HOME);
    expect(labelled()).toBeNull();
    expect(await stored()).toBeUndefined();
    for (const work of idle) work();
    await expectStored({ at: NOW, before: [], ids: [3, 2, 1] });
  });

  it('labels the first post of the last visit, once', async () => {
    await store([3, 2, 1]);
    await openHome([5, 4, 3, 2]);
    expect(labelled()).toBe('3');
    expect(document.querySelectorAll('.oc-seen-line')).toHaveLength(1);
    expect(label()?.textContent).toBe('Here on your last visit');
    expect(document.querySelector<HTMLElement>('.oc-seen-line')?.hidden).toBe(true);
  });

  it('says that nothing is new when the first post was there on the last visit', async () => {
    await store([3, 2, 1]);
    await openHome([3, 2, 1]);
    expect(labelled()).toBe('3');
    expect(label()?.textContent).toBe('Nothing new since your last visit');
  });

  it('keeps the same posts new when home comes back inside the gap', async () => {
    await store([1]);
    await openHome([3, 2, 1]);
    expect(labelled()).toBe('1');
    await expectStored({ at: NOW, before: [1], ids: [3, 2, 1] });

    const soon = NOW + VISIT_GAP_MS - MINUTE;
    await openHome([3, 2, 1], soon);
    expect(labelled()).toBe('1');
    expect(label()?.textContent).toBe('Here on your last visit');
    await expectStored({ at: soon, before: [1], ids: [3, 2, 1] });

    // Each return starts the gap anew.
    const later = soon + VISIT_GAP_MS - MINUTE;
    await openHome([4, 3, 2, 1], later);
    expect(labelled()).toBe('1');
    await expectStored({ at: later, before: [1], ids: [4, 3, 2, 1] });
  });

  it('starts a new visit when home comes back after the gap', async () => {
    await store([1]);
    await openHome([3, 2, 1]);
    await expectStored({ at: NOW, before: [1], ids: [3, 2, 1] });
    await openHome([4, 3, 2, 1], NOW + VISIT_GAP_MS);
    expect(labelled()).toBe('3');
    await expectStored({ at: NOW + VISIT_GAP_MS, before: [3, 2, 1], ids: [4, 3, 2, 1] });
  });

  it('counts the gap from the moment home left the screen, not from its load', async () => {
    await store([1]);
    await openHome([3, 2, 1]);
    await expectStored({ at: NOW, before: [1], ids: [3, 2, 1] });
    const left = NOW + 3 * VISIT_GAP_MS;
    vi.setSystemTime(left);
    showTab('hidden');
    await expectStored({ at: left, before: [1], ids: [3, 2, 1] });
    showTab('visible');
    await openHome([3, 2, 1], left + MINUTE);
    expect(labelled()).toBe('1');
  });

  it('does not count a background or restored tab, and counts it once it is shown', async () => {
    await store([1]);
    const before = await stored();
    showTab('hidden');
    await openHome([3, 2, 1]);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(labelled()).toBeNull();
    expect(await stored()).toEqual(before);
    showTab('visible');
    await expectStored({ at: NOW, before: [1], ids: [3, 2, 1] });
    expect(labelled()).toBe('1');
  });

  it('draws and stores nothing while the setting is off, and follows a change', async () => {
    await store([3]);
    const before = await stored();
    await saveSettings({ homeSeenLine: false });
    await openHome([4, 3]);
    showTab('hidden');
    showTab('visible');
    await settle();
    expect(labelled()).toBeNull();
    expect(await stored()).toEqual(before);
    await saveSettings({ homeSeenLine: true });
    await settle();
    expect(labelled()).toBe('3');
  });

  it.each([
    ['/', true],
    ['/index', true],
    ['/top', false],
    ['/page/2', false],
  ])('runs on %s: %s', (path, runs) => {
    expect(seenPosts.matches(new URL(path, HOME))).toBe(runs);
  });
});

describe('the stored visits', () => {
  it('keep the newest visit first, each id once, and drop the oldest over the limit', () => {
    expect(withPostsSeen({ at: 1, before: [], ids: [3, 2, 1] }, [4, 3], NOW).ids).toEqual([4, 3, 2, 1]);
    const many = Array.from({ length: MAX_SEEN_POSTS }, (_, i) => i + 10);
    expect(withPostsSeen({ at: 1, before: [], ids: many }, [1], NOW).ids).toEqual([1, ...many.slice(0, -1)]);
  });

  it('read a value of another shape as no visit', () => {
    for (const value of [undefined, null, 'broken', [3, 2], { ids: 'x' }])
      expect(seenPostsOf(value)).toEqual({ at: 0, before: [], ids: [] });
  });

  it('start a new visit when the clock was set back', () => {
    expect(postsSeenBefore({ at: NOW + MINUTE, before: [1], ids: [2, 1] }, NOW)).toEqual([2, 1]);
  });
});
