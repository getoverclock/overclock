/** Two accounts in one browser: nothing that alice left behind may reach bob as if it were his. */
import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cached } from '@/core/storage/cache';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';

import { knownContestEnd, myRankWords, rememberMyRank, runningContestClock } from './contest-clock';
import { createCommandPalette } from './features/command-palette/palette';
import { loadProblemCardData } from './features/hover-cards/card-data';
import { startVerdictSignals } from './features/live-verdict/background-signals';
import { quickResubmitHint } from './features/problem-page/quick-resubmit-hint';
import { startLivePoller, stopLivePoller } from './live-poller';
import { isSentBy, type LiveSubmission } from './live-submissions';
import { recordVisit } from './recent-visits';
import { STORAGE_KEYS } from './storage-keys';
import { tellUnsentFavourite, type UnsentFavourite } from './unsent-favourite';
import { startVirtualContestHiding } from './virtual-contest';

const signIn = (handle: string, body = ''): void => {
  document.body.innerHTML = `<div id="header"><div class="lang-chooser">${
    handle
      ? `<a href="/profile/${handle}">${handle}</a> | <a href="/x/logout">Logout</a>`
      : '<a href="/enter">Enter</a>'
  }</div></div>${body}`;
};
const listText = (): string => document.querySelector('.oc-palette__list')?.textContent ?? '';
const openPalette = async (text: string): Promise<void> => {
  await createCommandPalette({ kind: 'problem', cid: '1932', idx: 'C', base: '/contest/1932' } as never).show(text);
};
const failed = (fields: Partial<LiveSubmission> = {}): LiveSubmission => ({
  id: 7,
  key: '1932C',
  cid: 1932,
  verdict: 'WRONG_ANSWER',
  passed: 3,
  testset: 'TESTS',
  t: Date.now(),
  doneAt: Date.now(),
  ...fields,
});

beforeEach(async () => {
  fakeBrowser.reset();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('offline'))),
  );
  const problem = {
    key: '1A',
    contestId: 1,
    index: 'A',
    name: 'Theatre Square',
    rating: 1500,
    tags: [],
    solvedCount: 1,
  };
  await cached('problemset', 60_000, () => Promise.resolve([problem]));
  await cached('contests', 60_000, () => Promise.resolve({ 1932: [7200, 1_600_000_000, 'Old round', 1] }));
  await cached('upcoming', 60_000, () => Promise.resolve([]));
  for (const handle of ['alice', 'bob'])
    await cached(`user3:${handle}`, 60_000, () => Promise.resolve({ problems: [], log: [] }));
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      locks: {
        value: {
          request: (_name: string, ...rest: unknown[]) =>
            Promise.resolve().then(() => (rest.at(-1) as () => unknown)()),
          query: () => Promise.resolve({ held: [] }),
        },
      },
    }) as Navigator,
  );
});
afterEach(() => {
  stopLivePoller();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("the palette's plan of today", () => {
  const WHY = 'upsolve, tried before';
  beforeEach(async () => {
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.todayPlan(new Date(), 'Alice')]: [['1A', WHY]],
      [STORAGE_KEYS.ability('alice')]: { m: 1500, v: 1, tl: 0 },
      [STORAGE_KEYS.ability('bob')]: { m: 1500, v: 1, tl: 0 },
    });
  });

  it('is shown to the account it was made for', async () => {
    signIn('alice');
    await openPalette('t ');
    expect(listText()).toContain(WHY);
  });

  it('never reaches another account', async () => {
    signIn('bob');
    await openPalette('t ');
    expect(listText()).not.toContain(WHY);
  });

  it('of a build without the handle in the key reaches nobody', async () => {
    const [day = ''] = /^today2:[\d-]+/.exec(STORAGE_KEYS.todayPlan(new Date(), '')) ?? [];
    await fakeBrowser.storage.local.remove(STORAGE_KEYS.todayPlan(new Date(), 'Alice'));
    await fakeBrowser.storage.local.set({ [day]: [['1A', WHY]] });
    signIn('bob');
    await openPalette('t ');
    expect(listText()).not.toContain(WHY);
  });
});

describe('a followed submission', () => {
  it('without a handle belongs to nobody', () => {
    expect(isSentBy(failed({ handle: 'Alice' }), 'alice')).toBe(true);
    expect(isSentBy(failed({ handle: 'alice' }), 'bob')).toBe(false);
    expect(isSentBy(failed(), 'bob')).toBe(false);
  });

  it('that failed is no row of the palette for another account', async () => {
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.liveVerdicts]: { owner: null, subs: { 7: failed({ handle: 'alice' }) } },
    });
    signIn('alice');
    await openPalette('failed test');
    const ofAlice = listText();
    document.querySelector('.oc-palette')?.remove();
    signIn('bob');
    await openPalette('failed test');
    expect(ofAlice).toMatch(/test 4/i);
    expect(listText()).not.toMatch(/test 4/i);
  });

  it('that failed gives no hint beside the submit button of another account', async () => {
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.lastFail]: failed({ handle: 'alice' }) });
    const [ofAlice, ofBob] = ['alice', 'bob'].map((handle) =>
      quickResubmitHint('1932C', handle, document.createElement('button')),
    );
    await vi.waitFor(() => {
      expect(ofAlice?.hidden).toBe(false);
    });
    expect(ofBob?.hidden).toBe(true);
  });

  it('that is still judged leaves the toolbar badge when another account opens a page', async () => {
    let badge = '';
    Object.assign(fakeBrowser.action, {
      setIcon: () => Promise.resolve(),
      setBadgeText: ({ text }: { text: string }) => {
        badge = text;
        return Promise.resolve();
      },
      setBadgeBackgroundColor: () => Promise.resolve(),
      setBadgeTextColor: () => Promise.resolve(),
    });
    Object.assign(fakeBrowser.permissions.onAdded, { addListener: () => undefined });
    await saveSettings({ toolbarBadge: true });
    startVerdictSignals([]);
    signIn('alice');
    await startLivePoller('alice');
    const open = { ...failed({ handle: 'alice', verdict: '' }) };
    delete open.doneAt;
    const stored = await fakeBrowser.storage.local.get<Record<string, object>>(STORAGE_KEYS.liveVerdicts);
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.liveVerdicts]: { owner: null, ...stored[STORAGE_KEYS.liveVerdicts], subs: { 7: open } },
    });
    await vi.waitFor(() => {
      expect(badge).not.toBe('');
    });
    stopLivePoller();
    signIn('bob');
    await startLivePoller('bob');
    await vi.waitFor(() => {
      expect(badge).toBe('');
    });
  });
});

it('a favourite that alice could not send is told to alice and never to bob', async () => {
  const unsent = { href: '/contest/1/problem/A', name: 'Theatre Square', save: true, at: Date.now(), handle: 'alice' };
  const store = (value: Partial<UnsentFavourite>): Promise<void> =>
    fakeBrowser.storage.local.set({ [STORAGE_KEYS.unsentFavourite]: value });
  await store(unsent);
  signIn('bob');
  await tellUnsentFavourite();
  expect(document.body.textContent).not.toContain('Theatre Square');
  expect(await fakeBrowser.storage.local.get(STORAGE_KEYS.unsentFavourite)).toEqual({});
  await store(unsent);
  signIn('Alice');
  await tellUnsentFavourite();
  expect(document.body.textContent).toContain('Theatre Square');
});

it('the pages that alice opened are no recent pages of bob', async () => {
  signIn('alice');
  await recordVisit({ href: '/contest/5/problem/B', title: 'Seen by alice' });
  signIn('bob');
  await recordVisit({ href: '/contest/6/problem/B', title: 'Seen by bob' });
  await openPalette('');
  expect(listText()).toContain('Seen by bob');
  expect(listText()).not.toContain('Seen by alice');
});

describe('a contest in the same tab', () => {
  const page = { contestId: 1932, gym: false };
  const COUNTDOWN = '<span class="countdown before-contest-1932-finish">01:00:00</span>';

  it('keeps the place of alice from bob', () => {
    signIn('alice');
    rememberMyRank(1932, 1204);
    expect(myRankWords(1932)).toContain('rank 1,204');
    signIn('bob');
    expect(myRankWords(1932)).not.toContain('1,204');
  });

  it('keeps the clock of the virtual run of alice from bob', async () => {
    signIn('alice', COUNTDOWN);
    await runningContestClock(page);
    signIn('alice');
    expect(knownContestEnd(page)).not.toBeNull();
    signIn('bob');
    expect(knownContestEnd(page)).toBeNull();
  });

  it('hides no ratings from bob while alice is in a virtual run', async () => {
    await saveSettings({ hideRatingsInVirtual: true });
    history.replaceState(null, '', '/contest/1932');
    signIn('alice', COUNTDOWN);
    startVirtualContestHiding();
    await vi.waitFor(async () => {
      expect((await getSettings()).ratingDisplay).toBe('hidden');
    });
    signIn('bob');
    history.replaceState(null, '', '/');
    expect((await getSettings()).ratingDisplay).toBe(DEFAULT_SETTINGS.ratingDisplay);
  });
});

it('the practice time of alice is not on the problem card of bob', async () => {
  await fakeBrowser.storage.local.set({
    [STORAGE_KEYS.timer('1A', 'Alice')]: { spent: 60_000, since: null, done: true, solvedIn: 60_000 },
  });
  expect((await loadProblemCardData('1A', 1, 'alice', null)).timer).toBeDefined();
  expect((await loadProblemCardData('1A', 1, 'bob', null)).timer).toBeUndefined();
});
