import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getRecentPosts } from '@/platforms/codeforces/api/queries';
import type { RecentPost } from '@/platforms/codeforces/recent-activity';
import { showActivity } from '@/platforms/codeforces/skin/adapters/aside-actions';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { homeActivity } from './index';

vi.mock('@/platforms/codeforces/api/queries', () => ({ getRecentPosts: vi.fn() }));
vi.mock('@/platforms/codeforces/skin/adapters/aside-actions', () => ({ showActivity: vi.fn() }));

const HOME = new URL('https://codeforces.com/');
const NOW = Date.UTC(2031, 0, 8, 12);
const DAY = 86_400_000;
const POSTS: readonly RecentPost[] = [[7, NOW / 1000 - 60, [NOW / 1000 - 60]]];

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
const look = document.documentElement;

beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vi.mocked(getRecentPosts).mockReset().mockResolvedValue({ value: POSTS, at: NOW });
  vi.mocked(showActivity).mockReset();
  look.setAttribute('data-oc-ds', 'classic-plus');
  document.body.innerHTML = '<div id="sidebar"><div class="sidebox"><div class="recent-actions"></div></div></div>';
});

afterEach(() => {
  look.removeAttribute('data-oc-ds');
  vi.restoreAllMocks();
});

describe('homeActivity', () => {
  it('runs on home only', () => {
    expect(homeActivity.matches(HOME)).toBe(true);
    expect(homeActivity.matches(new URL('https://codeforces.com/blog/entry/7'))).toBe(false);
  });

  it('asks once and counts from the visit before', async () => {
    await browser.storage.local.set({ [STORAGE_KEYS.homeVisit]: { at: NOW - DAY, before: 0 } });
    await homeActivity.start(HOME);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(getRecentPosts).toHaveBeenCalledTimes(1);
    expect(vi.mocked(showActivity).mock.calls[0]?.[0].get(7)).toEqual({ newestAt: NOW / 1000 - 60, newComments: 1 });
  });

  it('counts nothing on the first visit', async () => {
    await homeActivity.start(HOME);
    expect(vi.mocked(showActivity).mock.calls[0]?.[0].get(7)?.newComments).toBe(0);
  });

  it('asks nothing in the native page, and once when a look comes on', async () => {
    look.removeAttribute('data-oc-ds');
    await homeActivity.start(HOME);
    await settle();
    expect(getRecentPosts).not.toHaveBeenCalled();
    look.setAttribute('data-oc-ds', 'classic-plus');
    await settle();
    await settle();
    expect(getRecentPosts).toHaveBeenCalledTimes(1);
  });

  it('leaves the columns empty when the call fails', async () => {
    vi.mocked(getRecentPosts).mockRejectedValue(new Error('limit'));
    await homeActivity.start(HOME);
    expect(vi.mocked(showActivity).mock.calls[0]?.[0].size).toBe(0);
  });
});
