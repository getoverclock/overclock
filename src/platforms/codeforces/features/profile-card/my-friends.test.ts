import { fakeBrowser } from 'wxt/testing/fake-browser';

import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { CARD_VARIANTS, type CardVariantId } from '@/platforms/codeforces/profile-layout';
import { saveSettings } from '@/settings/settings';

import { profileCard } from './index';

/** The user box of a profile; Codeforces gives the link that changes the photo only to the owner. */
const profile = (isOwn: boolean, friendOf = 'Friend of: 1234 users'): string => `
<div id="pageContent">
  <div class="roundbox"><div class="userbox">
    <div class="title-photo">${isOwn ? '<a id="change-title-photo" href="#">Change photo</a>' : ''}</div>
    <div class="info">
      <div class="main-info"><div class="user-rank"><span class="user-cyan">Specialist </span></div>
        <h1><a href="/profile/Lab_Person" class="rated-user user-cyan">Lab_Person</a></h1></div>
      <ul>
        <li><img src="/s/1/images/icons/rating-24x24.png"> Contest rating: <span class="user-cyan">1500</span></li>
        ${friendOf ? `<li><img src="/s/1/images/icons/star_yellow_24.png"> ${friendOf}</li>` : ''}
        <li>Registered: <span title="Sep/23/2023 21:52">3 years ago</span></li>
      </ul>
    </div>
  </div></div>
  <div class="roundbox"><div id="usersRatingGraphPlaceholder"></div></div>
  <div class="_UserActivityFrame_frame"></div><script></script>
</div>`;

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

async function open(html: string, variant: CardVariantId = 'standard'): Promise<void> {
  document.body.innerHTML = html;
  await saveSettings({ profileCardVariant: variant });
  await profileCard.start(new URL('https://codeforces.com/profile/Lab_Person'));
  await settled();
}

const tiles = (): (readonly [string, string])[] =>
  [...document.querySelectorAll('.oc-stat-tile')].map(
    (tile) => [tile.querySelector('dt')?.textContent ?? '', tile.querySelector('dd')?.textContent ?? ''] as const,
  );
const myFriends = (): string | undefined =>
  tiles()
    .find(([label]) => label === 'My friends')?.[1]
    .trim();
const links = (): HTMLAnchorElement[] => [
  ...document.querySelectorAll<HTMLAnchorElement>('#oc-profile-hero .oc-my-friends a'),
];

const knowFriends = async (...handles: string[]): Promise<void> => friendStore.start('Lab_Person', handles);

beforeEach(async () => {
  fakeBrowser.reset();
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('no request may leave'))),
  );
  await friendStore.start('');
});

describe('My friends on the own profile', () => {
  it('stands after Friend of, with the number of friends and a link to their list', async () => {
    await knowFriends('one', 'two', 'three');
    await open(profile(true));
    expect(tiles().slice(-2)).toEqual([
      ['Friend of', '1,234'],
      ['My friends', '3'],
    ]);
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['/friends', '/friends']);
    const [friendOf, mine] = [...document.querySelectorAll('.oc-stat-tile')].slice(-2);
    expect(friendOf?.querySelector('a')).toBeNull();
    expect(mine?.querySelector('dt svg')?.innerHTML).not.toBe(friendOf?.querySelector('dt svg')?.innerHTML);
  });

  it('shows the link with no number until the list is known, then follows it', async () => {
    await open(profile(true));
    expect(myFriends()).toBe('');
    expect(links()).toHaveLength(2);
    await knowFriends('one', 'two');
    expect(myFriends()).toBe('2');
    friendStore.setFriend('three', true);
    expect(myFriends()).toBe('3');
    expect(document.querySelector('.oc-pc-menu .oc-my-friends dd')?.textContent).toBe('3');
    friendStore.setFriend('one', false);
    friendStore.setFriend('two', false);
    friendStore.setFriend('three', false);
    expect(myFriends()).toBe('0');
    expect(links()).toHaveLength(2);
  });

  it('counts no friends of another account that used this browser before', async () => {
    await friendStore.start('someone_else', ['one', 'two']);
    await open(profile(true));
    expect(myFriends()).toBe('');
  });

  it('takes the place of Friend of on a profile without it', async () => {
    await knowFriends('one');
    await open(profile(true, ''));
    expect(tiles().map(([label]) => label)).not.toContain('Friend of');
    expect(tiles().at(-1)).toEqual(['My friends', '1']);
  });

  it('never asks for the list itself, known or not', async () => {
    await open(profile(true));
    await knowFriends('one');
    expect(JSON.stringify(vi.mocked(fetch).mock.calls)).not.toContain('friends');
  });

  it.each(CARD_VARIANTS)('has its link in the %s card, in the card or in the menu More', async (variant) => {
    await knowFriends('one', 'two');
    await open(profile(true), variant);
    const shown = variant === 'standard' || variant === 'quiet' ? 2 : 1;
    expect(links()).toHaveLength(shown);
    for (const link of links()) expect(link.closest('.oc-my-friends')?.querySelector('dd')?.textContent).toBe('2');
  });
});

it.each(CARD_VARIANTS)('leaves the %s card of another person, or for a guest, as it is', async (variant) => {
  await knowFriends('one', 'two');
  await open(profile(false), variant);
  expect(document.querySelector('#oc-profile-hero')?.textContent).toMatch(/Friend of\s*1,234/);
  expect(document.querySelector('#oc-profile-hero')?.textContent).not.toContain('My friends');
  expect(document.querySelector('.oc-my-friends, .oc-stat-tiles-own')).toBeNull();
});
