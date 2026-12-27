/** What versions 1 and 2 stored without a handle goes to the first account that opens a page, and to no other. */
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';

import { buildBackup, importBackup } from './backup';
import { loadProblemCardData } from './features/hover-cards/card-data';
import { type RecentVisit, recordVisit } from './recent-visits';
import { STORAGE_KEYS } from './storage-keys';
import { tellUnsentFavourite } from './unsent-favourite';
import { startClaimingValuesWithoutHandle } from './values-without-handle';
import { startVirtualContestHiding } from './virtual-contest';

const signIn = (handle: string): void => {
  document.body.innerHTML = `<div id="header"><div class="lang-chooser">${
    handle ? `<a href="/profile/${handle}">${handle}</a>` : '<a href="/enter">Enter</a>'
  }</div></div>`;
};
const stored = (): Promise<Record<string, unknown>> => fakeBrowser.storage.local.get(null);

const TIMER = { spent: 2_400_000, since: null, done: true, solvedIn: 2_400_000 };
/** The shapes of version 1 (version-1-final) and version 2 (1cfa767f): a timer of version 1 can lack `startedAt`. */
const VERSIONS = [
  ['version 1', { timer: TIMER, visit: { href: '/contest/5/problem/B', title: 'Old page', t: 1 } }],
  [
    'version 2',
    {
      timer: { ...TIMER, startedAt: 1_700_000_000_000 },
      visit: { href: '/contest/5/problem/B', title: 'Old page', key: '5B', rating: 1600, t: 1 },
    },
  ],
] as const;

describe.each(VERSIONS)('the stored values of %s', (_name, { timer, visit }) => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    await fakeBrowser.storage.local.set({ 'timer:4A': timer, 'timer:1999G2': timer, recent: [visit] });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('go to the first account, for good', async () => {
    signIn('Alice');
    await startClaimingValuesWithoutHandle();
    signIn('bob');
    await startClaimingValuesWithoutHandle();
    expect(await stored()).toEqual({
      'timer:4A:alice': timer,
      'timer:1999G2:alice': timer,
      recent: [{ ...visit, handle: 'alice' }],
    });
    expect((await loadProblemCardData('4A', 4, 'alice', null)).timer).toEqual(timer);
    expect((await loadProblemCardData('4A', 4, 'bob', null)).timer).toBeUndefined();
  });

  it('show before they are given away, and wait for somebody to sign in', async () => {
    expect((await loadProblemCardData('4A', 4, 'alice', null)).timer).toEqual(timer);
    signIn('');
    await startClaimingValuesWithoutHandle();
    expect(await stored()).toEqual({ 'timer:4A': timer, 'timer:1999G2': timer, recent: [visit] });
  });

  it('never replace a timer that already runs under the handle', async () => {
    const newer = { ...timer, spent: 3_000_000 };
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.timer('4A', 'alice')]: newer });
    signIn('alice');
    await startClaimingValuesWithoutHandle();
    expect(await stored()).toMatchObject({ 'timer:4A:alice': newer, 'timer:1999G2:alice': timer });
    expect(await stored()).not.toHaveProperty('timer:4A');
  });

  it('from a backup: the longer timer stays, as in an import', async () => {
    const running = { ...timer, done: false, solvedIn: 0 };
    const [short, long] = [
      { ...running, spent: 600_000 },
      { ...running, spent: 1_800_000 },
    ];
    await fakeBrowser.storage.local.clear();
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.timer('4A', 'alice')]: short,
      [STORAGE_KEYS.timer('1999G2', 'alice')]: long,
    });
    const data = { 'timer:4A': long, 'timer:1999G2': short };
    await importBackup(JSON.stringify({ format: 'overclock-backup', version: 1, settings: {}, data }), () =>
      Promise.resolve(false),
    );
    signIn('alice');
    await startClaimingValuesWithoutHandle();
    expect(await stored()).toMatchObject({ 'timer:4A:alice': long, 'timer:1999G2:alice': long });
    expect(await stored()).not.toHaveProperty('timer:4A');
  });

  it('keep the old pages when a new one is recorded', async () => {
    signIn('alice');
    await recordVisit({ href: '/contest/6/problem/B', title: 'New page' });
    const { recent } = (await stored()) as { recent: RecentVisit[] };
    expect(recent.map(({ title }) => title)).toEqual(['New page', 'Old page']);
  });

  it('are all in the backup before and after', async () => {
    const timersIn = async (): Promise<number> =>
      Object.keys(buildBackup(await stored(), {}, '1.0.0', new Date()).data).filter((key) => key.startsWith('timer:'))
        .length;
    expect(await timersIn()).toBe(2);
    signIn('alice');
    await startClaimingValuesWithoutHandle();
    expect(await timersIn()).toBe(2);
  });

  it('tell an unsent favourite once', async () => {
    const unsent = { href: '/contest/1/problem/A', name: 'Theatre Square', save: true, at: Date.now() };
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.unsentFavourite]: unsent });
    signIn('alice');
    await tellUnsentFavourite();
    expect(document.body.textContent).toContain('Theatre Square');
    expect(await stored()).not.toHaveProperty(STORAGE_KEYS.unsentFavourite);
  });

  it('keep ratings hidden for the person in a virtual run, and not for the next account', async () => {
    await saveSettings({ hideRatingsInVirtual: true });
    localStorage.setItem('oc-virtual-run-ends-at', String(Date.now() + 3_600_000));
    signIn('alice');
    startVirtualContestHiding();
    expect((await getSettings()).ratingDisplay).toBe('hidden');
    await startClaimingValuesWithoutHandle();
    expect((await getSettings()).ratingDisplay).toBe('hidden');
    signIn('bob');
    expect((await getSettings()).ratingDisplay).toBe(DEFAULT_SETTINGS.ratingDisplay);
  });
});
