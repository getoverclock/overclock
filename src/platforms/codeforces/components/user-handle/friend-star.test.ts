import { followStarClicks, takeProfileStar } from './friend-star';
import { FriendStore } from './friend-store';

const row = (handle: string, kind: string) =>
  `<tr><td><a class="rated-user" href="/profile/${handle}">${handle}</a></td><td><img class="${kind} friendStar"></td></tr>`;

/** What Codeforces' script does after it saved: the pressed star is hidden and a new one stands behind it. */
function answer(star: HTMLImageElement): void {
  const next = document.createElement('img');
  next.className = `${star.classList.contains('addFriend') ? 'removeFriend' : 'addFriend'} friendStar`;
  star.style.display = 'none';
  star.after(next);
}

const star = (): HTMLImageElement => document.querySelector('img.friendStar')!;

describe('friend stars', () => {
  let store: FriendStore;
  let page: Document;

  beforeEach(async () => {
    localStorage.clear();
    store = new FriendStore(localStorage, () => Promise.reject(new Error('no read')));
    await store.start('me', ['Ada']);
    page = document;
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('record a friend once Codeforces shows the saved star, and not at the press', async () => {
    document.body.innerHTML = `<table>${row('Bo_Lab', 'addFriend')}</table>`;
    followStarClicks(store, page);
    star().click();
    expect(store.isFriend('bo_lab')).toBe(false);
    answer(star());
    await Promise.resolve();
    expect(store.writtenHandles).toEqual(['Ada', 'Bo_Lab']);
    expect(localStorage.getItem('oc-friend-list')).toContain('Bo_Lab');
  });

  it('record a removed friend', async () => {
    document.body.innerHTML = `<table>${row('Ada', 'removeFriend')}</table>`;
    followStarClicks(store, page);
    star().click();
    answer(star());
    await Promise.resolve();
    expect(store.isFriend('ada')).toBe(false);
  });

  it('change nothing when Codeforces does not answer in time', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<table>${row('Bo', 'addFriend')}</table>`;
    followStarClicks(store, page);
    star().click();
    vi.advanceTimersByTime(11_000);
    answer(star());
    await Promise.resolve();
    expect(store.isFriend('bo')).toBe(false);
  });

  it('of an open profile correct the kept list both ways', () => {
    const profile = (handle: string, kind: string) =>
      `<div class="userbox"><h1><a class="rated-user" href="/profile/${handle}">${handle}</a><img class="${kind} friendStar"></h1></div>`;
    document.body.innerHTML = profile('Cy', 'removeFriend');
    takeProfileStar(store, document);
    expect(store.isFriend('cy')).toBe(true);
    document.body.innerHTML = profile('Ada', 'addFriend');
    takeProfileStar(store, document);
    expect(store.isFriend('ada')).toBe(false);
  });
});
