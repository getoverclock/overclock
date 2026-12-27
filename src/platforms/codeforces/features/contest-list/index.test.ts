import { fakeBrowser } from 'wxt/testing/fake-browser';

import { knownOwnRating, onOwnRatingChanged } from '@/platforms/codeforces/own-rating';
import { saveSettings } from '@/settings/settings';

import { contestList } from './index';

const { loadWriterCards, getRatingHistory, drawn } = vi.hoisted(() => ({
  loadWriterCards: vi.fn(() => Promise.resolve()),
  getRatingHistory: vi.fn(() =>
    Promise.resolve({ value: [{ contestId: 1, rank: 1, oldRating: 1500, newRating: 1600 }] }),
  ),
  drawn: { listener: (): void => undefined },
}));
vi.mock('@/platforms/codeforces/people/writer-cards', () => ({ loadWriterCards }));
vi.mock('@/platforms/codeforces/api/queries', () => ({
  getRatingHistory,
  peekUserSummary: () => Promise.resolve(null),
}));
vi.mock('@/platforms/codeforces/session', () => ({ currentHandle: () => 'Me' }));
vi.mock('@/platforms/codeforces/components/contest-card/contest-cards', () => ({
  onContestCardsDrawn: (listener: () => void) => {
    drawn.listener = listener;
  },
}));

describe('contest list feature', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    vi.clearAllMocks();
    document.body.innerHTML =
      '<div class="contestList"><span class="oc-contest-face">A<img src="data:image/gif;base64,"></span></div>';
  });

  it('asks for no writer while Writer photos is off, and drops the photos when it is turned off', async () => {
    await saveSettings({ writerPhotos: false });
    void contestList.start(new URL('https://codeforces.com/contests'));
    drawn.listener();
    await vi.waitFor(() => {
      expect(knownOwnRating()).toBe(1600);
    });
    expect(loadWriterCards).not.toHaveBeenCalled();
    await saveSettings({ writerPhotos: true });
    await vi.waitFor(() => {
      expect(loadWriterCards).toHaveBeenCalledTimes(1);
    });
    await saveSettings({ writerPhotos: false });
    await vi.waitFor(() => {
      expect(document.querySelector('img')).toBeNull();
    });
    expect(document.querySelector('.oc-contest-face')?.textContent).toBe('A');
  });

  it('tells once that the rating is new, and hides the rating change in the Hidden mode', async () => {
    const ratingChanged = vi.fn();
    const stop = onOwnRatingChanged(ratingChanged);
    document.body.innerHTML = '<table><tr><td><div class="oc-contest-result" data-contest="1"></div></td></tr></table>';
    void contestList.start(new URL('https://codeforces.com/contests'));
    drawn.listener();
    const shown = (): string | undefined => document.querySelector('.oc-contest-result')?.textContent;
    await vi.waitFor(() => {
      expect(shown()).toBe('+1001600Rank 1');
    });
    expect(ratingChanged).toHaveBeenCalledTimes(1);
    stop();
    await saveSettings({ ratingDisplay: 'hidden' });
    await vi.waitFor(() => {
      expect(shown()).toBe('Rank 1');
    });
    document.querySelector('.oc-contest-result')?.replaceChildren();
    drawn.listener();
    expect(shown()).toBe('Rank 1');
    expect(getRatingHistory).toHaveBeenCalledTimes(1);
  });
});
