import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cacheStorageKey } from '@/core/storage/cache';
import { storeFriendCards } from '@/platforms/codeforces/api/queries';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import {
  emptyPeople,
  loadPeople,
  type PeopleDocument,
  updatePeople,
  withFriendHandles,
  withSourceMembers,
} from '@/platforms/codeforces/people/people-store';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import { peopleCache, refreshPeople } from './index';

vi.mock('@/platforms/codeforces/ratings/institution-data', () => ({ loadInstitutions: () => Promise.resolve([]) }));

const SIGNED_IN = '<div class="lang-chooser"><a href="/profile/me">me</a><a href="/x/logout">Logout</a></div>';
const HOME = new URL('https://codeforces.com/');
const MINUTE_MS = 60_000;
const challengePage = () =>
  new Response('<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>', { status: 403 });
const PAGES = 4;

const organizationPage = (page: number): string =>
  `<select name="organizationId"><option value="7">Uni, ${String(PAGES * 200)}</option></select>
   <div class="datatable"><table><tr><td><a href="/profile/p${String(page)}">p${String(page)}</a></td><td>1500</td></tr></table></div>
   <div class="pagination"><span pageIndex="1"></span><span pageIndex="${String(PAGES)}"></span></div>`;

// The API client keeps the time of its last call between tests, so every test starts later than the one before.
let clock = Date.parse('2026-12-22T12:00:00Z');
/** Answers the pages that match with what Codeforces' bot protection sends. */
let challenged: RegExp | null;
let friends: readonly string[];
let requests: { path: string; at: number; credentials: RequestCredentials | undefined }[];

const catalog = (contest: readonly [number, number, string, 0 | 1]) =>
  fakeBrowser.storage.local.set({ [cacheStorageKey('contests')]: { t: Date.now(), v: { 1: contest } } });

describe('people refresh', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    document.body.replaceChildren();
    vi.useFakeTimers({ now: (clock += 7 * 24 * 60 * MINUTE_MS) });
    vi.spyOn(friendStore, 'known', 'get').mockReturnValue(true);
    vi.spyOn(friendStore, 'ownerHandle', 'get').mockReturnValue('me');
    friends = ['Ada', 'bo'];
    vi.spyOn(friendStore, 'handles', 'get').mockImplementation(() => friends.map((handle) => handle.toLowerCase()));
    vi.spyOn(friendStore, 'writtenHandles', 'get').mockImplementation(() => friends);
    requests = [];
    challenged = null;
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
      requests.push({ path, at: Date.now(), credentials: init?.credentials });
      if (challenged?.test(path)) return Promise.resolve(challengePage());
      const page = Number(/page\/(\d+)/.exec(path)?.[1] ?? 1);
      if (path.startsWith('/profile/'))
        return Promise.resolve(new Response('<div class="userbox"><a href="/ratings/organization/7">Uni</a></div>'));
      if (path.startsWith('/ratings/')) return Promise.resolve(new Response(organizationPage(page)));
      if (!path.startsWith('/api/')) return Promise.reject(new Error('no picture'));
      const handles = new URLSearchParams(path.split('?')[1]).get('handles')?.split(';') ?? [];
      const result = handles.map((handle) => ({ handle, avatar: `https://userpic.codeforces.org/${handle}.jpg` }));
      return Promise.resolve(Response.json({ status: 'OK', result }));
    });
    await saveSettings({ peopleSearch: true });
    await catalog([7200, Date.now() / 1000 - 90_000, 'Over', 1]);
    await updatePeople('me', () => emptyPeople('me'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps 3 seconds between all requests, pictures included, and asks nothing again before the next day', async () => {
    const done = refreshPeople('me', HOME);
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
    await done;
    expect(requests.map((request) => request.path.replace(/\?.*/, ''))).toEqual([
      '/api/user.info',
      '/profile/me',
      '/ratings/organization/7',
      '/ratings/organization/7/page/2',
      '/ratings/organization/7/page/3',
      '/ratings/organization/7/page/4',
      '/api/user.info',
      '/api/user.info',
      `${location.origin}/userpic.codeforces.org/Ada.jpg`,
      `${location.origin}/userpic.codeforces.org/bo.jpg`,
    ]);
    const gaps = requests.slice(1).map((request, i) => request.at - (requests[i]?.at ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(3000);
    // Codeforces' bot protection refuses its pages without cookies; the API and the pictures need none.
    for (const { path, credentials } of requests) {
      expect([path, credentials]).toEqual([path, /^\/(profile|ratings)/.test(path) ? 'include' : 'omit']);
    }
    const sent = requests.length;
    await refreshPeople('me', HOME);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(requests).toHaveLength(sent);
  });

  it('sends nothing while a round or a countdown of this browser runs', async () => {
    await catalog([7200, Date.now() / 1000 - 600, 'Running', 0]);
    await refreshPeople('me', HOME);
    await catalog([7200, Date.now() / 1000 - 90_000, 'Over', 1]);
    document.body.innerHTML = '<span class="countdown before-contest-5-finish">01:00:00</span>';
    await refreshPeople('me', HOME);
    document.body.replaceChildren();
    await refreshPeople('me', HOME);
    expect(requests).toEqual([]);
  });

  it('stops when a contest starts, then goes on without reading a page twice', async () => {
    await catalog([7200, Date.now() / 1000 + 14, 'Soon', 0]);
    const stopped = refreshPeople('me', HOME).catch(() => 'stopped');
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(await stopped).toBe('stopped');
    expect(requests).toHaveLength(4);
    vi.setSystemTime(Date.now() + 121 * MINUTE_MS);
    const done = refreshPeople('me', HOME);
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
    await done;
    const pages = requests.map((request) => request.path).filter((path) => !path.startsWith('/api/'));
    expect(new Set(pages).size).toBe(pages.length);
    expect((await loadPeople('me')).organizationAt).toBeGreaterThan(0);
  });

  it.each([
    ['the organization page', /^\/ratings/],
    ['a later organization page', /page\/3$/],
    ['the own profile', /^\/profile/],
  ])('keeps the saved people when %s answers with a challenge page, and waits a day', async (_, pages) => {
    const saved = withSourceMembers(emptyPeople('me'), 'organization', [
      { handle: 'Zoe', name: 'Zoe Long', rating: 1 },
    ]);
    await updatePeople('me', () => ({ ...saved, organizationId: 7 }));
    challenged = pages;
    const refresh = async () => {
      const done = refreshPeople('me', HOME);
      await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
      await done;
    };
    await refresh();
    const doc = await loadPeople('me');
    expect(doc.people.zoe?.sources).toEqual(['organization']);
    expect(doc.organizationId).toBe(7);
    const refused = () => requests.filter(({ path }) => pages.test(path)).length;
    expect(refused()).toBe(1);
    const sent = requests.length;
    vi.setSystemTime(Date.now() + 20 * 60 * MINUTE_MS);
    await refresh();
    expect(requests).toHaveLength(sent);
    vi.setSystemTime(Date.now() + 5 * 60 * MINUTE_MS);
    await refresh();
    expect(refused()).toBe(2);
  });

  it('stops at the first refused page even when an older copy of it is cached', async () => {
    challenged = /page\/3$/;
    const refresh = async () => {
      const done = refreshPeople('me', HOME);
      await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
      await done;
    };
    await refresh();
    challenged = /^\/ratings/;
    vi.setSystemTime(Date.now() + 25 * 60 * MINUTE_MS);
    requests = [];
    await refresh();
    expect(requests.filter(({ path }) => path.startsWith('/ratings'))).toHaveLength(1);
  });

  it('saves new pictures in groups, because all pictures are one stored value', async () => {
    friends = Array.from({ length: 12 }, (_, i) => `friend${String(i)}`);
    const others = globalThis.fetch;
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) =>
      others(path, init).catch(() => new Response('picture')),
    );
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 64, height: 64 }));
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => null;
        convertToBlob = () => Promise.resolve(new Blob(['small'], { type: 'image/webp' }));
      },
    );
    vi.stubGlobal(
      'FileReader',
      class {
        result = 'data:image/webp;base64,AAAA';
        onload = (): void => undefined;
        readAsDataURL(): void {
          void Promise.resolve().then(() => {
            this.onload();
          });
        }
      },
    );
    const set = vi.spyOn(fakeBrowser.storage.local, 'set');
    const done = refreshPeople('me', HOME);
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
    await done;
    expect(set.mock.calls.filter(([items]) => STORAGE_KEYS.peoplePictures in items)).toHaveLength(3);
    expect(
      Object.keys(
        (
          (await fakeBrowser.storage.local.get(STORAGE_KEYS.peoplePictures))[STORAGE_KEYS.peoplePictures] as {
            pictures: object;
          }
        ).pictures,
      ),
    ).toHaveLength(12);
    expect(requests.filter(({ path }) => path.includes('/userpic.codeforces.org/'))).toHaveLength(12);
  });

  it('gives up on pictures after three failures in a row', async () => {
    friends = ['ada', 'bo', 'cy', 'di', 'ed'];
    challenged = /\/userpic\.codeforces\.org\//;
    const done = refreshPeople('me', HOME);
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
    await done;
    expect(requests.filter(({ path }) => path.includes('/userpic.codeforces.org/'))).toHaveLength(3);
  });

  describe('without people search, as Overclock comes', () => {
    beforeEach(async () => {
      expect(DEFAULT_SETTINGS.peopleSearch).toBe(false);
      await saveSettings({ peopleSearch: DEFAULT_SETTINGS.peopleSearch });
      document.body.innerHTML = SIGNED_IN;
    });

    const refresh = async () => {
      const done = refreshPeople('me', HOME);
      await vi.advanceTimersByTimeAsync(MINUTE_MS);
      await done;
    };

    it('reads the details of the friends with one request a day and nothing else', async () => {
      await refresh();
      expect(requests.map(({ path }) => decodeURIComponent(path))).toEqual(['/api/user.info?handles=Ada;bo;me']);
      const { people } = await loadPeople('me');
      expect(people.ada).toMatchObject({ handle: 'Ada', sources: ['friend'], readAt: expect.any(Number) as number });
      expect(people.me).toBeUndefined();
      vi.setSystemTime(Date.now() + 23 * 60 * MINUTE_MS);
      await refresh();
      expect(requests).toHaveLength(1);
      vi.setSystemTime(Date.now() + 61 * MINUTE_MS);
      await refresh();
      // The day-old contest list, which says that no round runs, is read again first.
      expect(requests.map(({ path }) => path.replace(/\?.*/, ''))).toEqual([
        '/api/user.info',
        '/api/contest.list',
        '/api/user.info',
      ]);
    });

    it('takes the answer the Friends page got in the last day', async () => {
      await storeFriendCards('me', {
        ada: { name: 'Ada Lab', rating: 1700, institute: null, country: '', picture: '', seenAt: 0 },
      });
      await refresh();
      expect(requests).toEqual([]);
      expect((await loadPeople('me')).people.ada).toMatchObject({ name: 'Ada Lab', rating: 1700 });
    });

    it('reads nothing during a contest', async () => {
      await catalog([7200, Date.now() / 1000 - 600, 'Running', 0]);
      await refresh();
      expect(requests).toEqual([]);
    });

    it('waits a day after an answer that failed', async () => {
      challenged = /^\/api/;
      await refresh();
      const sent = requests.length;
      expect(sent).toBeGreaterThan(0);
      await refresh();
      expect(requests).toHaveLength(sent);
    });

    it('marks a new friend and forgets a removed one at once, without a request', async () => {
      await refresh();
      requests = [];
      let changed = () => undefined as unknown;
      vi.spyOn(friendStore, 'subscribe').mockImplementation((listener) => {
        changed = listener;
        return () => true;
      });
      void peopleCache.start(HOME);
      await vi.advanceTimersByTimeAsync(100);
      friends = ['bo', 'New_Lab'];
      changed();
      await vi.advanceTimersByTimeAsync(MINUTE_MS);
      const { people } = await loadPeople('me');
      expect(people.new_lab).toMatchObject({ handle: 'New_Lab', sources: ['friend'] });
      expect(people.ada).toBeUndefined();
      expect(requests).toEqual([]);
    });

    it('keeps a visited profile from its page, without a request', async () => {
      await refresh();
      requests = [];
      document.body.innerHTML = `${SIGNED_IN}<div class="userbox"><div class="title-photo"><img src="https://userpic.codeforces.org/9/title/x.jpg"></div>
        <div class="main-info"><h1><a class="rated-user" href="/profile/Cy_Lab">Cy_Lab</a></h1><div><div>Cy Long, Riga</div></div></div>
        <div class="info"><ul><li><span class="user-blue">1650</span></li></ul></div></div>`;
      void peopleCache.start(new URL('https://codeforces.com/profile/Cy_Lab'));
      await vi.advanceTimersByTimeAsync(MINUTE_MS);
      expect((await loadPeople('me')).people.cy_lab).toMatchObject({
        handle: 'Cy_Lab',
        rating: 1650,
        sources: ['visited'],
        avatar: 'https://userpic.codeforces.org/9/title/x.jpg',
      });
      expect(requests).toEqual([]);
    });
  });

  it('reads the organization from the open page on once the user turns people search on', async () => {
    await saveSettings({ peopleSearch: false });
    document.body.innerHTML = SIGNED_IN;
    void peopleCache.start(HOME);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(requests).toHaveLength(1);
    await saveSettings({ peopleSearch: true });
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
    expect(requests.map(({ path }) => path)).toContain('/ratings/organization/7/page/4');
  });

  it('people search switched off deletes what it brought and keeps friends and visits', async () => {
    document.body.innerHTML = SIGNED_IN;
    const now = Date.now();
    let doc = withFriendHandles(emptyPeople('me'), friends);
    doc = withSourceMembers(doc, 'organization', [{ handle: 'Zoe', name: '', rating: 1 }]);
    await updatePeople('me', () => ({ ...doc, friendsAt: now, organizationId: 7, organizationAt: now, topAt: now }));
    void peopleCache.start(HOME);
    await vi.advanceTimersByTimeAsync(100);
    await saveSettings({ peopleSearch: false });
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    const left = await loadPeople('me');
    expect(Object.keys(left.people).sort()).toEqual(['ada', 'bo']);
    expect(left).toMatchObject({ organizationId: 0, organizationAt: 0, topAt: 0 });
  });

  it('the palette switched off sends nothing and deletes the saved people', async () => {
    void peopleCache.start(HOME);
    await vi.advanceTimersByTimeAsync(100);
    await saveSettings({ palette: false });
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    const stored = await fakeBrowser.storage.local.get<Record<string, PeopleDocument | undefined>>(STORAGE_KEYS.people);
    expect(stored[STORAGE_KEYS.people]).toBeUndefined();
    await refreshPeople('me', HOME).catch(() => undefined);
    expect(requests).toEqual([]);
  });
});
