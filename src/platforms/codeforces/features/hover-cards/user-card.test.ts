import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { User } from '@/platforms/codeforces/api/types';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { loadUserCardData } from './card-data';
import { cardHead, type CardParts } from './cards';
import { fillUserCard, lastSeenText } from './user-card';

const NOW = Date.UTC(2026, 11, 20);
const tourist: User = {
  handle: 'tourist',
  rating: 3800,
  maxRating: 4009,
  friendOfCount: 70123,
  city: 'Gomel',
  country: 'Belarus',
  organization: 'ITMO University',
  lastOnlineTimeSeconds: NOW / 1000 - 3 * 86400,
};

function parts(): CardParts {
  return {
    head: cardHead({ kind: 'user', handle: 'tourist' }, 'tourist'),
    body: document.createElement('div'),
  };
}

async function signedInWith(owner: string, friends: string[]): Promise<void> {
  localStorage.setItem('oc-friend-list', JSON.stringify({ owner, readAt: Date.now(), handles: friends }));
  await friendStore.start(owner);
}

describe('lastSeenText', () => {
  it('says online now within five minutes, else how long ago', () => {
    expect(lastSeenText(NOW / 1000 - 60, NOW)).toBe('Online now');
    expect(lastSeenText(NOW / 1000 - 3 * 86400, NOW)).toBe('Last seen 3 days ago');
  });
});

describe('fillUserCard', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the rank colored handle, rating, max, friend count, place and organization', async () => {
    await signedInWith('me', []);
    const card = parts();
    fillUserCard(card, tourist);
    const title = card.head.querySelector('[data-role="title"] > span');
    expect(title?.className).toBe('user-legendary');
    expect(title?.querySelector('.legendary-user-first-letter')?.textContent).toBe('t');
    expect(card.head.querySelector('[data-role="sub"]')?.textContent).toBe('Legendary Grandmaster');
    const text = card.body.textContent;
    expect(text).toContain('3800');
    expect(text).toContain('4009');
    expect(text).toContain('70,123');
    expect(text).toContain('Gomel, Belarus');
    expect(text).toContain('ITMO University');
    expect(card.body.querySelector('.oc-usercard__friend')?.textContent).toBe('Add friend');
    expect(card.body.querySelector('.oc-usercard__profile')?.getAttribute('href')).toBe('/profile/tourist');
  });

  it.each([
    [{ rating: 4009, maxRating: 4009, rank: 'tourist' }, 'user-legendary', 'Tourist', ['4009', '4009']],
    [{ rating: 2450, maxRating: 2700, rank: 'grandmaster' }, 'user-red', 'Grandmaster', ['2450', '2700']],
    [{ rating: 1950, rank: 'candidate master' }, 'user-violet', 'Candidate Master', ['1950', '1950']],
    [{ rating: 0, maxRating: 355, rank: 'newbie' }, 'user-gray', 'Newbie', ['0', '355']],
    [{ rating: -39, maxRating: 355, rank: 'newbie' }, 'user-gray', 'Newbie', ['-39', '355']],
    [{ rating: -39, maxRating: -5 }, 'user-gray', 'Newbie', ['-39', '-5']],
    [{}, 'user-black', 'Unrated', ['None', 'None']],
  ])('shows the title of Codeforces and any rating as it is: %o', (account, rankClass, title, ratings) => {
    const card = parts();
    fillUserCard(card, { handle: 'someone', ...account });
    expect(card.head.querySelector('[data-role="title"] > span')?.className).toBe(rankClass);
    expect(card.head.querySelector('[data-role="sub"]')?.textContent).toBe(title);
    expect([...card.body.querySelectorAll('.oc-hovercard__fact > b')].slice(0, 2).map((b) => b.textContent)).toEqual(
      ratings,
    );
  });

  it('shows the real name under the handle, and no line when the user gave none', () => {
    const named = parts();
    fillUserCard(named, { ...tourist, firstName: 'Gennady', lastName: 'Korotkevich' });
    const name = named.head.querySelector('[data-role="title"]')?.nextElementSibling;
    expect(name?.textContent).toBe('Gennady Korotkevich');
    expect(name?.nextElementSibling?.getAttribute('data-role')).toBe('sub');
    for (const user of [tourist, { ...tourist, firstName: ' ', lastName: '' }]) {
      const nameless = parts();
      fillUserCard(nameless, user);
      expect(nameless.head.querySelector('[data-role="name"]')).toBeNull();
    }
  });

  it('links the organization only when its Ratings page is known', () => {
    const plain = parts();
    fillUserCard(plain, tourist);
    expect(plain.body.querySelector('.oc-usercard__link')).toBeNull();
    const linked = parts();
    fillUserCard(linked, { ...tourist, organizationHref: '/ratings/organization/7' });
    const link = linked.body.querySelector('a.oc-usercard__link');
    expect(link?.getAttribute('href')).toBe('/ratings/organization/7');
    expect(link?.textContent).toBe('ITMO University');
  });

  it('finds the Ratings page in the stored organizations', async () => {
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.organizationIndex]: { at: 0, organizations: [['7', 'Lab College', 40]] },
    });
    vi.stubGlobal('fetch', (url: string) => {
      const handle = new URLSearchParams(url.split('?')[1]).get('handles') ?? '';
      const organization = handle === 'lab_in' ? 'Lab College' : 'Unknown School';
      return Promise.resolve(Response.json({ status: 'OK', result: [{ handle, organization }] }));
    });
    expect((await loadUserCardData('lab_in'))?.organizationHref).toBe('/ratings/organization/7');
    expect(await loadUserCardData('lab_out')).not.toHaveProperty('organizationHref');
  });

  it('shows a friend as Friend with a remove label', async () => {
    await signedInWith('me', ['tourist']);
    const card = parts();
    fillUserCard(card, tourist);
    const button = card.body.querySelector('.oc-usercard__friend');
    expect(button?.classList.contains('is-friend')).toBe(true);
    expect(button?.getAttribute('aria-label')).toBe('Remove tourist from friends');
  });

  it('offers no friend action on your own handle or when signed out', async () => {
    await signedInWith('tourist', []);
    const own = parts();
    fillUserCard(own, tourist);
    expect(own.body.querySelector('.oc-usercard__friend')).toBeNull();
    await friendStore.start('');
    const signedOut = parts();
    fillUserCard(signedOut, tourist);
    expect(signedOut.body.querySelector('.oc-usercard__friend')).toBeNull();
    expect(signedOut.body.querySelector('.oc-usercard__profile')).not.toBeNull();
  });

  it('sends nothing until the click, then one request, and updates the store', async () => {
    await signedInWith('me', []);
    document.head.innerHTML = '<meta name="X-Csrf-Token" content="tok"/>';
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/profile/')
          ? new Response('<img class="addFriend friendStar" friendUserId="422"/>')
          : new Response('{"success":"true"}'),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const card = parts();
    fillUserCard(card, tourist);
    document.body.replaceChildren(card.body);
    clickFromPageScript(card.body.querySelector('.oc-usercard__friend'));
    expect(fetchMock).not.toHaveBeenCalled();
    card.body.querySelector<HTMLButtonElement>('.oc-usercard__friend')?.click();
    await vi.waitFor(() => {
      expect(friendStore.isFriend('tourist')).toBe(true);
    });
    const posts = fetchMock.mock.calls.filter(([url]) => url.startsWith('/data/friend'));
    expect(posts).toHaveLength(1);
    expect(card.body.querySelector('.oc-usercard__friend')?.classList.contains('is-friend')).toBe(true);
  });

  it("shows Codeforces' reason on failure and changes nothing", async () => {
    await signedInWith('me', []);
    document.head.innerHTML = '<meta name="X-Csrf-Token" content="tok"/>';
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.startsWith('/profile/')
            ? new Response('<img class="addFriend friendStar" friendUserId="422"/>')
            : new Response('{"success":"false","reason":"Too many friends"}'),
        ),
      ),
    );
    const card = parts();
    fillUserCard(card, tourist);
    card.body.querySelector<HTMLButtonElement>('.oc-usercard__friend')?.click();
    await vi.waitFor(() => {
      expect(card.body.querySelector('.oc-usercard__error')?.textContent).toBe('Too many friends');
    });
    expect(friendStore.isFriend('tourist')).toBe(false);
  });
});
