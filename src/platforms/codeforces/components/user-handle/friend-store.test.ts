import { afterEach, describe, expect, it, vi } from 'vitest';

import { FRIEND_LIST_LIFE_MS, FRIEND_READ_RETRY_MS, friendHandlesFromPage, FriendStore } from './friend-store';

const FRIENDS_PAGE = `<div id="header"><a class="rated-user user-cyan" href="/profile/me">me</a></div>
<div id="pageContent"><div class="datatable"><table class="rtable">
<tr><td><a class="rated-user user-legendary" href="/profile/tourist"><span class="legendary-user-first-letter">t</span>ourist</a></td></tr>
<tr><td><a class="rated-user user-blue" href="/profile/Petr">Petr</a></td></tr>
</table></div></div>`;

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => {
      map.clear();
    },
    getItem: (key) => map.get(key) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('friendHandlesFromPage', () => {
  it('reads the handles of the friends table, not the header', () => {
    expect(friendHandlesFromPage(FRIENDS_PAGE)).toEqual(['tourist', 'Petr']);
  });
});

describe('FriendStore', () => {
  it('reads the friends page once, then serves the saved list for 6 hours', async () => {
    const storage = memoryStorage();
    let now = 1_000_000;
    const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
    const store = new FriendStore(storage, read, () => now);
    await store.start('Me');
    expect(read).toHaveBeenCalledTimes(1);
    expect(store.isFriend('TOURIST')).toBe(true);
    expect(store.isFriend('someone')).toBe(false);

    now += FRIEND_LIST_LIFE_MS - 1;
    const second = new FriendStore(storage, read, () => now);
    expect(second.isFriend('petr')).toBe(true);
    await second.start('me');
    expect(read).toHaveBeenCalledTimes(1);

    now += 2;
    await new FriendStore(storage, read, () => now).start('me');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('knows no list when signed out, so no handle is marked', async () => {
    const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
    const store = new FriendStore(memoryStorage(), read);
    await store.start('');
    expect(read).not.toHaveBeenCalled();
    expect(store.known).toBe(false);
    expect(store.isFriend('tourist')).toBe(false);
  });

  it("ignores another user's saved list", async () => {
    const storage = memoryStorage();
    await new FriendStore(storage, () => Promise.resolve(FRIENDS_PAGE)).start('me');
    const other = new FriendStore(storage, () => Promise.reject(new Error('offline')));
    await other.start('someone-else');
    expect(other.isFriend('tourist')).toBe(false);
    expect(other.known).toBe(false);
  });

  it('never takes the friends of the next account, who signed in while the page was on its way', async () => {
    const storage = memoryStorage();
    const ofNext = `<div class="lang-chooser"><a href="/profile/Next">Next</a></div>${FRIENDS_PAGE}`;
    const store = new FriendStore(storage, () => Promise.resolve(ofNext));
    await store.start('me');
    expect(store.known).toBe(false);
    expect(storage.getItem('oc-friend-list')).not.toContain('tourist');
    const next = new FriendStore(memoryStorage(), () => Promise.resolve(ofNext));
    await next.start('next');
    expect(next.isFriend('tourist')).toBe(true);
  });

  it('leaves the list of the next account alone in a tab of the account before', async () => {
    const storage = memoryStorage();
    let answer: (html: string) => void = () => undefined;
    const old = new FriendStore(storage, () => new Promise((resolve) => (answer = resolve)));
    const started = old.start('me');
    await new FriendStore(storage, () => Promise.resolve(FRIENDS_PAGE)).start('next');
    const ofNext = storage.getItem('oc-friend-list');
    document.documentElement.setAttribute('data-oc-other-account', '');
    try {
      answer(FRIENDS_PAGE);
      await started;
      old.setFriend('Benq', true);
    } finally {
      document.documentElement.removeAttribute('data-oc-other-account');
    }
    expect(ofNext).toContain('"owner":"next"');
    expect(storage.getItem('oc-friend-list')).toBe(ofNext);
  });

  it('updates at once after an add and a remove, and tells every listener', async () => {
    const storage = memoryStorage();
    const store = new FriendStore(storage, () => Promise.resolve(FRIENDS_PAGE));
    await store.start('me');
    const listener = vi.fn();
    store.subscribe(listener);
    store.setFriend('Benq', true);
    expect(store.isFriend('benq')).toBe(true);
    store.setFriend('tourist', false);
    expect(store.isFriend('tourist')).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    const otherTab = new FriendStore(storage, () => Promise.resolve(''));
    expect(otherTab.isFriend('benq')).toBe(true);
    expect(otherTab.isFriend('tourist')).toBe(false);
    // The palette prints these, so a change keeps the capitals of everybody.
    expect(otherTab.writtenHandles).toEqual(['Petr', 'Benq']);
  });

  it('keeps an add and a remove made while the friends page is on its way', async () => {
    let answer: (html: string) => void = () => undefined;
    const store = new FriendStore(memoryStorage(), () => new Promise((resolve) => (answer = resolve)));
    const started = store.start('me');
    store.setFriend('Benq', true);
    store.setFriend('tourist', false);
    answer(FRIENDS_PAGE);
    await started;
    expect(store.writtenHandles).toEqual(['Petr', 'Benq']);
  });

  it('tells nobody when another tab writes the same list', async () => {
    const storage = memoryStorage();
    const store = new FriendStore(storage, () => Promise.resolve(FRIENDS_PAGE));
    await store.start('me');
    const listener = vi.fn();
    store.subscribe(listener);
    store.readOtherTab('oc-friend-list');
    expect(listener).not.toHaveBeenCalled();
    new FriendStore(storage, () => Promise.resolve('')).setFriend('Benq', true);
    store.readOtherTab('oc-friend-list');
    expect(listener).toHaveBeenCalledOnce();
    expect(store.isFriend('benq')).toBe(true);
  });

  it('keeps the old list when the friends page cannot be read', async () => {
    const storage = memoryStorage();
    let now = 1_000_000;
    await new FriendStore(
      storage,
      () => Promise.resolve(FRIENDS_PAGE),
      () => now,
    ).start('me');
    now += FRIEND_LIST_LIFE_MS * 2;
    const store = new FriendStore(
      storage,
      () => Promise.reject(new Error('offline')),
      () => now,
    );
    await store.start('me');
    expect(store.isFriend('tourist')).toBe(true);
  });

  it('keeps the known friends, as after a failed read, when the page has no friends table', async () => {
    const storage = memoryStorage();
    let now = 1_000_000;
    await new FriendStore(
      storage,
      () => Promise.resolve(FRIENDS_PAGE),
      () => now,
    ).start('me');
    now += FRIEND_LIST_LIFE_MS * 2;
    const read = vi.fn(() => Promise.resolve('<div id="pageContent">Codeforces is temporarily unavailable</div>'));
    const store = new FriendStore(storage, read, () => now);
    await store.start('me');
    expect(store.writtenHandles).toEqual(['tourist', 'Petr']);
    now += FRIEND_READ_RETRY_MS - 1;
    await new FriendStore(storage, read, () => now).start('me');
    expect(read).toHaveBeenCalledOnce();
  });

  it.each([
    ['with an empty table', '<div id="pageContent"><div class="datatable"><table></table></div></div>', FRIENDS_PAGE],
    ['without a table when nobody was known', '<div id="pageContent">No friends yet</div>', null],
  ])('takes a page %s as a list of nobody', async (_name, page, pageBefore) => {
    const storage = memoryStorage();
    let now = 1_000_000;
    if (pageBefore) {
      await new FriendStore(
        storage,
        () => Promise.resolve(pageBefore),
        () => now,
      ).start('me');
      now += FRIEND_LIST_LIFE_MS;
    }
    const store = new FriendStore(
      storage,
      () => Promise.resolve(page),
      () => now,
    );
    await store.start('me');
    expect(store.known).toBe(true);
    expect(store.handles).toEqual([]);
  });

  it('after a failed first read knows no list and asks again only an hour later, in every tab', async () => {
    const storage = memoryStorage();
    let now = 1_000_000;
    const read = vi.fn(() => Promise.reject(new Error('/friends answered 403')));
    const open = async () => {
      const store = new FriendStore(storage, read, () => now);
      await store.start('me');
      return store;
    };
    expect((await open()).known).toBe(false);
    now += FRIEND_READ_RETRY_MS - 1;
    expect((await open()).known).toBe(false);
    expect(read).toHaveBeenCalledTimes(1);
    now += 1;
    await open();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a list', FRIENDS_PAGE],
    ['a failed read', null],
    ['a read that never ended', undefined],
  ])('reads again when %s was stored before the clock was set back', async (_name, page) => {
    const storage = memoryStorage();
    const before = new FriendStore(
      storage,
      () =>
        page === undefined ? new Promise(() => undefined) : page ? Promise.resolve(page) : Promise.reject(new Error()),
      () => 10 * FRIEND_LIST_LIFE_MS,
    ).start('me');
    if (page !== undefined) await before;
    const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
    await new FriendStore(storage, read, () => FRIEND_LIST_LIFE_MS).start('me');
    expect(read).toHaveBeenCalledOnce();
  });

  it('knows no list in a second tab while the first read still runs', async () => {
    const storage = memoryStorage();
    void new FriendStore(storage, () => new Promise(() => undefined)).start('me');
    const second = new FriendStore(storage, () => Promise.resolve(FRIENDS_PAGE));
    await second.start('me');
    expect(second.known).toBe(false);
  });

  describe('the first read of a person (D309)', () => {
    const TABS = 4;
    /** The lock of all tabs of one host, as far as the store uses it. */
    const sharedLock = () => {
      let isHeld = false;
      return {
        request: async (_name: string, _options: LockOptions, run: (lock: object | null) => Promise<void>) => {
          if (isHeld) return run(null);
          isHeld = true;
          try {
            await run({});
          } finally {
            isHeld = false;
          }
        },
      };
    };
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'locks');
    });

    it('counts as a part of the page, and every later one waits in the background', async () => {
      const storage = memoryStorage();
      let now = 1_000_000;
      const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
      await new FriendStore(storage, read, () => now).start('me');
      now += FRIEND_LIST_LIFE_MS + 1;
      await new FriendStore(storage, read, () => now).start('me');
      expect(read.mock.calls).toEqual([['view'], ['background']]);
    });

    it('is not repeated as a part of the page after it failed or never ended', async () => {
      for (const first of [() => Promise.reject(new Error('403')), () => new Promise<string>(() => undefined)]) {
        const storage = memoryStorage();
        let now = 1_000_000;
        void new FriendStore(storage, first, () => now).start('me');
        await Promise.resolve();
        const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
        await new FriendStore(storage, read, () => now).start('me');
        expect(read).not.toHaveBeenCalled();
        now += FRIEND_READ_RETRY_MS + 1;
        await new FriendStore(storage, read, () => now).start('me');
        expect(read.mock.calls).toEqual([['background']]);
      }
    });

    it('runs once when several tabs open at the same moment and do not see the storage of each other', async () => {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: sharedLock() });
      const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
      await Promise.all(Array.from({ length: TABS }, () => new FriendStore(memoryStorage(), read).start('me')));
      expect(read.mock.calls).toEqual([['view']]);
    });

    it('is no part of the page where the list cannot be stored, because every page would ask then', async () => {
      const storage = memoryStorage();
      storage.setItem = () => {
        throw new Error('full');
      };
      const read = vi.fn(() => Promise.resolve(FRIENDS_PAGE));
      await new FriendStore(storage, read).start('me');
      expect(read.mock.calls).toEqual([['background']]);
    });

    it('counts an empty list as stored, and asks nothing for a signed-out person', async () => {
      const storage = memoryStorage();
      const read = vi.fn(() => Promise.resolve('<div id="pageContent">You have no friends</div>'));
      await new FriendStore(storage, read).start('');
      expect(read).not.toHaveBeenCalled();
      await new FriendStore(storage, read).start('me');
      await new FriendStore(storage, read).start('me');
      expect(read).toHaveBeenCalledOnce();
    });
  });
});
