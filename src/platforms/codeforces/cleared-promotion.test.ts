import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { RankRecord } from '@/platforms/codeforces/promotion/rank-record';
import { currentReplay, readReplay } from '@/platforms/codeforces/promotion/replay';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { clearCachedData } from '@/platforms/codeforces/stored-data';

import { heroActions } from './features/profile-card/actions';
import { readHeroValues } from './features/profile-card/hero-values';
import { readUserbox } from './features/profile-card/read-userbox';

const DAY = 24 * 3600 * 1000;

const drawnActions = (handle: string): HTMLElement => {
  document.body.innerHTML = `<div class="userbox"></div>
    <div class="lang-chooser"><a href="/profile/${handle}">${handle}</a></div>`;
  const box = document.body.firstElementChild as HTMLElement;
  const facts = { ...readUserbox(box), isOwn: true };
  return heroActions(facts, readHeroValues(facts, false), box, document.createElement('button'), () => undefined);
};
const quietEntries = (actions: HTMLElement): Element[] =>
  [...actions.querySelectorAll('[role="menuitem"]')].filter((row) => row.textContent === 'Relive your promotion');

describe('replay on a page that is open while the person clears cached data', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    window.ocRankUp = { prepare: vi.fn(), drawReplayButton: vi.fn() };
  });

  // Every case has a handle of its own: a page reads the record of one person once.
  it.each([
    ['loud button', 'oc_ada', 0, 1, 0],
    ['quiet entry', 'oc_ben', 4 * DAY, 0, 1],
  ])('takes the %s away at once', async (_name, handle, age, loud, quiet) => {
    const record: RankRecord = {
      ...{ best: 1600, since: 100 },
      last: {
        ...{ was: 1574, now: 1612, from: 1400, to: 1600 },
        ...{ contest: 'Round 200', contestAt: 200, shownAt: Date.now() - age },
      },
    };
    await fakeBrowser.storage.sync.set({ [STORAGE_KEYS.rankRecord(handle)]: record });
    await readReplay(handle);
    const actions = drawnActions(handle);
    expect(actions.querySelectorAll('.oc-pc-relive')).toHaveLength(loud);
    expect(quietEntries(actions)).toHaveLength(quiet);

    await clearCachedData();
    await vi.waitFor(() => {
      expect(currentReplay()).toBeNull();
    });
    expect(actions.querySelector('.oc-pc-relive')).toBeNull();
    expect(quietEntries(actions)).toHaveLength(0);
  });
});
