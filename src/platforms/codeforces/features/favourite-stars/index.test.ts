// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { peekFavourite } from '@/platforms/codeforces/api/favourites';

import { favouriteStars } from './index';

const problem = { contestId: 2294, index: 'A', basePath: '/contest/2294' };
const PAGE =
  '<div class="lang-chooser"><a href="/profile/me">me</a></div><table><tr><td class="id"><a href="/contest/2294/problem/A">A</a></td><td><img class="toggle-favourite add-favourite" data-type="PROBLEM" data-entityId="4553052"></td></tr></table>';

describe('favouriteStars', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = PAGE;
  });

  it("learns the stars of a contest's problem list and follows a native star the user clicks", async () => {
    await favouriteStars.start(new URL('https://codeforces.com/contest/2294'));
    expect(await peekFavourite('me', problem)).toEqual({ entityId: '4553052', saved: false });
    const image = document.querySelector('img')!;
    image.click();
    image.className = 'toggle-favourite remove-favourite';
    await vi.waitFor(async () => {
      expect((await peekFavourite('me', problem)).saved).toBe(true);
    });
  });

  it.each(['/problemset', '/problemset/page/3', '/favourite/problems'])('learns the stars of %s', async (path) => {
    await favouriteStars.start(new URL(`https://codeforces.com${path}`));
    expect(await peekFavourite('me', problem)).toEqual({ entityId: '4553052', saved: false });
  });

  it('stores nothing when signed out', async () => {
    document.querySelector('.lang-chooser')?.remove();
    await favouriteStars.start(new URL('https://codeforces.com/contest/2294'));
    expect(await peekFavourite('me', problem)).toEqual({ entityId: null, saved: null });
  });
});
