import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { askForFacts, photoAddress } from './card-facts';

const PAGE = 'https://codeforces.com/profile/ada';

describe('photoAddress', () => {
  it.each([
    ['https://userpic.codeforces.org/1/title/a.jpg', 'https://codeforces.com/userpic.codeforces.org/1/title/a.jpg'],
    [
      '//codeforces.com/userpic.codeforces.org/1/title/a.jpg',
      'https://codeforces.com/userpic.codeforces.org/1/title/a.jpg',
    ],
    ['https://userpic.codeforces.org/no-title.jpg', null],
    [undefined, null],
  ])('takes %s from the host of the page', (titlePhoto, address) => {
    expect(photoAddress(titlePhoto, PAGE)).toBe(address);
  });
});

describe('askForFacts', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks only for the profile and the ratings, never for the whole result list of the contest', async () => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    const change = {
      ...{ contestId: 2280, contestName: 'Codeforces Round', handle: 'oc_ada', rank: 214 },
      ...{ ratingUpdateTimeSeconds: 1000, oldRating: 1371, newRating: 1408 },
    };
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(new URL(url, PAGE).pathname);
      const result = url.includes('user.rating') ? [change] : [{ handle: 'oc_ada' }];
      return Promise.resolve(new Response(JSON.stringify({ status: 'OK', result })));
    });
    const came = vi.fn();
    askForFacts('oc_ada', came);
    await vi.runAllTimersAsync();
    expect(came).toHaveBeenCalledWith({ history: [change] });
    expect(came).toHaveBeenCalledWith({ user: { handle: 'oc_ada' } });
    expect(asked.toSorted()).toEqual(['/api/user.info', '/api/user.rating']);
  });
});
