import { fakeBrowser } from 'wxt/testing/fake-browser';

import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

const HOUR = 3600 * 1000;
const COPY = 'oc-replay-button-until';

const page = (handle: string): string => `
  <div class="lang-chooser"><a href="/profile/oc_ada">oc_ada</a></div>
  <div id="pageContent">
    <div class="roundbox"><div class="userbox"><div class="info">
      <div class="main-info"><h1><a href="/profile/${handle}" class="rated-user user-blue">${handle}</a></h1></div>
      <ul><li>Contest rating: <span class="user-blue">1612</span></li><li>Contribution: <span>0</span></li></ul>
    </div></div></div>
    <div class="roundbox"></div>
  </div>`;
const record = (shownAt: number): object => ({
  ...{ best: 1600, since: 100 },
  last: {
    ...{ was: 1574, now: 1612, from: 1400, to: 1600 },
    ...{ contest: 'Round 200', contestAt: 200, shownAt },
  },
});
const drawReplayButton = vi.fn();
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
const hasCard = (): boolean => document.querySelector('#oc-profile-hero') !== null;
const hasButton = (): boolean => document.querySelector('.oc-pc-relive') !== null;
const hasMenuEntry = (): boolean =>
  [...document.querySelectorAll('#oc-profile-hero [role="menuitem"]')].some(
    (row) => row.textContent === 'Relive your promotion',
  );

/** Opens a profile as a new page: its modules start anew, and `storage.sync` answers only after `answer()`. */
async function openProfile(handle: string): Promise<{ readonly answer: () => Promise<void> }> {
  vi.resetModules();
  document.body.innerHTML = page(handle);
  history.replaceState(null, '', `/profile/${handle}`);
  let answer = (): void => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const read = fakeBrowser.storage.sync.get.bind(fakeBrowser.storage.sync);
  vi.spyOn(fakeBrowser.storage.sync, 'get').mockImplementation(async (keys: unknown) => {
    if (String(keys).startsWith('rankRecord')) await answered;
    return read(keys as never);
  });
  const { profileCard } = await import('./index');
  const { readReplay } = await import('@/platforms/codeforces/promotion/replay');
  void profileCard.start(new URL(location.href));
  // The header and the rank up feature read it on every page.
  void readReplay('oc_ada');
  await settled();
  return {
    async answer() {
      answer();
      await settled();
    },
  };
}

describe('profile card while the stored promotion is on its way', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    document.documentElement.classList.add('oc-skin');
    document.documentElement.dataset.ocDs = 'overclock';
    drawReplayButton.mockClear();
    window.ocRankUp = { prepare: vi.fn(), drawReplayButton };
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws the card of another person at once, also while the own button is due', async () => {
    localStorage.setItem(COPY, `oc_ada:${String(Date.now() + HOUR)}`);
    await openProfile('oc_ben');
    expect(hasCard()).toBe(true);
  });

  it('draws the own card at once when no button is due, and adds the menu entry later', async () => {
    await fakeBrowser.storage.sync.set({ [STORAGE_KEYS.rankRecord('oc_ada')]: record(Date.now() - 100 * HOUR) });
    const { answer } = await openProfile('oc_ada');
    expect(hasCard()).toBe(true);
    expect(hasMenuEntry()).toBe(false);
    await answer();
    expect(hasMenuEntry()).toBe(true);
    expect(localStorage.getItem(COPY)).toBeNull();
  });

  it('keeps a button that another computer earned out of a drawn card, and has it on the next page', async () => {
    await fakeBrowser.storage.sync.set({ [STORAGE_KEYS.rankRecord('oc_ada')]: record(Date.now() - HOUR) });
    const first = await openProfile('oc_ada');
    await first.answer();
    expect([hasButton(), hasMenuEntry()]).toEqual([false, true]);

    vi.restoreAllMocks();
    const second = await openProfile('oc_ada');
    expect([hasCard(), hasButton(), hasMenuEntry()]).toEqual([true, true, false]);
    expect(drawReplayButton).not.toHaveBeenCalled();
    await second.answer();
    expect([hasButton(), hasMenuEntry()]).toEqual([true, false]);
    expect(drawReplayButton).toHaveBeenCalledOnce();
  });

  it('gives the place of the button back when the promotion was cleared on another computer', async () => {
    localStorage.setItem(COPY, `oc_ada:${String(Date.now() + HOUR)}`);
    const { answer } = await openProfile('oc_ada');
    expect(hasButton()).toBe(true);
    await answer();
    expect([hasButton(), hasMenuEntry()]).toEqual([false, false]);
    expect(localStorage.getItem(COPY)).toBeNull();
  });
});
