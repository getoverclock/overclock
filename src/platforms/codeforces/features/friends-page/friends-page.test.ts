import { fakeBrowser } from 'wxt/testing/fake-browser';

import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import { friendsPage } from './index';
import { GROUPINGS, SORTINGS } from './toolbar';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('@/platforms/codeforces/api/client', async (original) => ({ ...(await original<object>()), callApi }));
vi.mock('@/core/dom/user-gesture', () => ({ byUser: (handler: unknown) => handler }));

const root = document.documentElement;
const HOUR_MS = 3_600_000;

interface LabUser {
  readonly handle: string;
  readonly rating?: number;
  readonly firstName?: string;
  readonly organization?: string;
  readonly country?: string;
  readonly avatar?: string;
}

/** Ten invented friends: ratings against Codeforces' order, two institutes, one person with nothing. */
const PEOPLE: readonly LabUser[] = Array.from({ length: 10 }, (_, at) => ({
  handle: `lab_${String(at)}`,
  ...(at === 9
    ? {}
    : {
        rating: 1610 + at * 10,
        firstName: `Name${String(9 - at)}`,
        organization: at % 2 ? 'Kestrel College' : 'Verano University',
        country: 'Japan',
        avatar: `https://userpic.codeforces.org/${String(at)}.jpg`,
      }),
}));

const rowOf = ({ handle, rating }: LabUser, at: number): string => `<tr>
  <td>${String(at + 1)}</td>
  <td style="text-align:left;"><a href="/profile/${handle}" title="${rating ? 'Expert ' : 'Unrated, '}${handle}" class="rated-user user-${rating ? 'blue' : 'black'}">${handle}</a></td>
  <td><img class="removeFriend friendStar" frienduserid="${String(at)}" src="star.png"></td></tr>`;

function openPage(people: readonly LabUser[] = PEOPLE): void {
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/lab_me">lab_me</a></div>
    <div id="pageContent"><div class="datatable"><div>My friends</div><div><table>
    <thead><tr><th></th><th>Who</th><th></th></tr></thead><tbody>${people.map(rowOf).join('')}</tbody></table></div></div></div>`;
}

const answerAll = (people: readonly LabUser[] = PEOPLE): void => {
  callApi.mockImplementation((_method: string, { handles }: { handles: string }) =>
    Promise.resolve(
      handles.split(';').map((handle) => people.find((person) => person.handle === handle) ?? { handle }),
    ),
  );
};

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const one = (selector: string): HTMLElement => {
  const [node] = all(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
const order = (): string =>
  all('tr[data-oc-friend]')
    .map((row) => row.dataset.ocFriend?.slice(4))
    .join('');
const button = (text: string): HTMLElement | undefined =>
  all('.oc-friends-bar button').find((b) => b.textContent === text);
const press = (selector: string): void => {
  one(selector).click();
};

/** The rows of a menu that opens. The test page has no popovers, so the open event is sent by hand. */
function openMenu(trigger: HTMLElement): HTMLElement[] {
  const menu = trigger.nextElementSibling as HTMLElement;
  menu.hidePopover = () => undefined;
  menu.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
  return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

/** Opens the menu named `name` and presses the row with `label`. */
function choose(name: 'Group' | 'Sort', label: string): void {
  const items = openMenu(one(`.oc-friends-choice[aria-label^="${name} by"]`));
  const row = items.find((item) => item.textContent === label);
  if (!row) throw new Error(`no choice ${label}`);
  row.click();
}

const filled = (): Promise<void> =>
  vi.waitFor(() => {
    expect(one('tr[data-oc-friend="lab_0"] .oc-friend__rating').textContent).toBe('1610');
  });

let isStarted = false;

/** Starts the feature once for this file, as a tab does, and waits for the first draw of a page in an Overclock look. */
async function visit(look?: 'classic'): Promise<void> {
  if (!look) root.setAttribute('data-oc-ds', 'overclock');
  if (!isStarted) await friendsPage.start(new URL('https://codeforces.com/friends'));
  isStarted = true;
  if (!look)
    await vi.waitFor(() => {
      expect(root.hasAttribute('data-oc-friends-drawn')).toBe(true);
    });
}

/** Ends the page as a reload does: a change to Classic gives the table back. */
async function leavePage(): Promise<void> {
  root.removeAttribute('data-oc-ds');
  await vi.waitFor(() => {
    expect(root.hasAttribute('data-oc-friends-view')).toBe(false);
  });
}

describe('the friends page', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    await saveSettings(DEFAULT_SETTINGS);
    callApi.mockReset();
    answerAll();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('no institution file in this test')));
    openPage();
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await leavePage();
  });

  it('runs on /friends only', () => {
    const matches = (path: string) => friendsPage.matches(new URL(path, 'https://codeforces.com'));
    expect([matches('/friends'), matches('/friends/')]).toEqual([true, true]);
    expect([matches('/ratings/friends/true'), matches('/lists'), matches('/friends/x')]).toEqual([false, false, false]);
  });

  it('is on screen before Codeforces answers, and no row moves or changes its parts when it does', async () => {
    let answer: () => void = () => undefined;
    callApi.mockReturnValue(
      new Promise((resolve) => {
        answer = () => {
          resolve(PEOPLE);
        };
      }),
    );
    await visit();
    expect(root.hasAttribute('data-oc-friends-drawn')).toBe(true);
    const rows = [...one('tbody').children];
    const parts = () =>
      rows.map((row) => [...row.children].map((cell) => `${cell.className} ${cell.getAttribute('style') ?? ''}`));
    const before = parts();
    expect(order()).toBe('0123456789');
    choose('Sort', 'Rating');
    expect(order()).toBe('0123456789');
    await vi.waitFor(() => {
      expect(callApi).toHaveBeenCalled();
    });
    answer();
    await filled();
    expect([...one('tbody').children].filter((row) => row.hasAttribute('data-oc-friend'))).toEqual(
      rows.filter((row) => row.hasAttribute('data-oc-friend')),
    );
    expect(parts()).toEqual(before);
    expect(order()).toBe('0123456789');
    button('Update order')?.click();
    expect(order()).toBe('8765432109');
    expect(button('Update order')).toBeUndefined();
  });

  it('drops columns when the table gets less room than the window has', async () => {
    const tell: ((width: number) => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: unknown[]) => void) {
          tell.push((width) => {
            callback([{ contentRect: { width } }]);
          });
        }
        observe = (): void => undefined;
        unobserve = (): void => undefined;
        disconnect = (): void => undefined;
      },
    );
    await visit();
    const columnsAt = (width: number): string => {
      for (const callback of tell) callback(width);
      return one('tbody').style.getPropertyValue('--oc-friends-columns');
    };
    expect([1272, 1192, 1191, 938, 731, 511].map(columnsAt)).toEqual(['5', '5', '4', '3', '2', '1']);
  });

  it('offers no new order when the answer changes none', async () => {
    await visit();
    await filled();
    expect(button('Update order')).toBeUndefined();
  });

  it.each([
    [232, 1],
    [500, 2],
  ])('asks once for each batch: %i friends in %i requests, and nothing within 6 hours', async (count, requests) => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 22) });
    const people = Array.from({ length: count }, (_, at) => ({ handle: `lab_friend_${String(at)}`, rating: 1700 }));
    answerAll(people);
    openPage(people);
    await visit();
    const isFilled = () =>
      vi.waitFor(() => {
        expect(one('.oc-friend__rating').textContent).toBe('1700');
      });
    await isFilled();
    expect(callApi).toHaveBeenCalledTimes(requests);
    for (const [hours, total] of [
      [5, requests],
      [2, 2 * requests],
    ] as const) {
      await leavePage();
      vi.setSystemTime(Date.now() + hours * HOUR_MS);
      openPage(people);
      await visit();
      await isFilled();
      await vi.waitFor(() => {
        expect(callApi).toHaveBeenCalledTimes(total);
      });
    }
  });

  it('adds nothing and asks for nothing in Classic', async () => {
    const html = document.body.innerHTML;
    await visit('classic');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.body.innerHTML).toBe(html);
    expect(callApi).not.toHaveBeenCalled();
    expect(root.getAttributeNames().filter((name) => name.startsWith('data-oc-friend'))).toEqual([]);
  });

  it('gives the table back as it was when the look changes to Classic', async () => {
    const html = () => one('.datatable').outerHTML.replaceAll(/>\s+</g, '><');
    const before = html();
    await visit();
    await filled();
    choose('Group', 'Organization');
    choose('Sort', 'Rating');
    await leavePage();
    expect(html()).toBe(before);
    expect(all('[class*="oc-friend"]')).toEqual([]);
  });

  it('keeps every native row, link and star, with the elements around them', async () => {
    const nodes = all('a.rated-user, img.friendStar');
    const around = (node: HTMLElement) => [node.closest('td'), node.closest('tr'), node.closest('tbody')];
    const before = nodes.map(around);
    await visit();
    await filled();
    choose('Group', 'Organization');
    choose('Sort', 'Rating');
    press('.oc-friends-views > button:nth-child(2)');
    expect(new Set(all('a.rated-user, img.friendStar'))).toEqual(new Set(nodes));
    expect(nodes.map(around)).toEqual(before);
  });

  it('shows a failure with a Retry, and keeps what it had', async () => {
    callApi.mockRejectedValue(new Error('Codeforces is down'));
    await visit();
    await vi.waitFor(() => {
      expect(one('.oc-friends-count').textContent).toContain('profiles did not load');
    });
    expect(order()).toBe('0123456789');
    answerAll();
    button('Retry')?.click();
    await filled();
    expect(one('.oc-friends-count').textContent).toBe('10 friends');
  });

  it('keeps old ratings when a later request fails, and says how old they are', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 22) });
    await visit();
    await filled();
    await leavePage();
    vi.setSystemTime(Date.now() + 72 * HOUR_MS);
    callApi.mockRejectedValue(new Error('Codeforces is down'));
    openPage();
    await visit();
    expect(one('tr[data-oc-friend="lab_0"] .oc-friend__rating').textContent).toBe('1610');
    await vi.waitFor(() => {
      expect(one('.oc-friends-count').textContent).toMatch(/ratings from 3 days ago/);
    });
  });

  it('shows only the real name on the second line, in every grouping', async () => {
    await visit();
    await filled();
    for (const [, label] of GROUPINGS) {
      choose('Group', label);
      const nameOf = (handle: string) =>
        one(`tr[data-oc-friend="${handle}"] .oc-friend__name > .oc-friend__text`).textContent;
      expect(nameOf('lab_0')).toBe('Name9');
      expect(one('tr[data-oc-friend="lab_9"] .oc-friend__name').textContent).toBe('');
    }
  });

  it('shows the first letter without a picture, and with pictures turned off', async () => {
    await visit();
    await filled();
    const pictures = () =>
      all('.oc-friend__picture').map(
        (slot) => `${slot.textContent}${String(slot.querySelectorAll('.oc-friend__photo').length)}`,
      );
    expect(pictures()).toEqual([...Array<string>(9).fill('L1'), 'L0']);
    await saveSettings({ friendsPictures: false });
    await vi.waitFor(() => {
      expect(new Set(pictures())).toEqual(new Set(['L0']));
    });
  });

  it('keeps a choice that is made and saved while the stored people are still read', async () => {
    const release = Promise.withResolvers<undefined>();
    const read = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local);
    const slow = vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation((async (keys: string) => {
      await release.promise;
      return read(keys);
    }) as never);
    await visit();
    choose('Sort', 'Rating');
    await new Promise((resolve) => setTimeout(resolve, 20));
    release.resolve(undefined);
    await filled();
    await new Promise((resolve) => setTimeout(resolve, 20));
    slow.mockRestore();
    expect(one('.oc-friends-choice[aria-label^="Sort by"]').getAttribute('aria-label')).toContain('Rating');
  });

  it('loads no picture before the settings answer when a remote flag switched pictures off', async () => {
    // A sorted list waits for the stored people, so its first draw has them.
    await saveSettings({ friendsSort: 'rating' });
    await visit();
    await filled();
    await vi.waitFor(() => {
      expect(localStorage.getItem('oc-friends-page')).toContain('"friendsPictures":true');
    });
    await leavePage();
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    localStorage.setItem('oc-flags', 'setting:friendsPictures');
    const manifest = vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    // Without its listener the page reads the settings again, as after a load.
    fakeBrowser.storage.onChanged.removeAllListeners();
    const read = vi.spyOn(fakeBrowser.storage.sync, 'get').mockReturnValue(new Promise(() => undefined) as never);
    try {
      openPage();
      await visit();
      expect(one('tr[data-oc-friend="lab_0"] .oc-friend__rating').textContent).toBe('1610');
      expect(all('.oc-friend__photo')).toEqual([]);
    } finally {
      // Every later test saves settings first, and would wait for this read.
      read.mockRestore();
      manifest.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('gives each choice one mark, and shows the mark of the current choice on its button', async () => {
    await visit();
    await filled();
    // A press on the current choice would reverse it.
    choose('Sort', 'Last seen');
    for (const [name, options] of [
      ['Group', GROUPINGS],
      ['Sort', SORTINGS],
    ] as const) {
      const marks = new Set<string | undefined>();
      for (const [, label] of options) {
        choose(name, label);
        const trigger = one(`.oc-friends-choice[aria-label="${name} by ${label}"]`);
        const items = openMenu(trigger);
        expect(items.map((item) => item.querySelectorAll('svg[data-oc-friends-mark]').length)).toEqual(
          items.map(() => 1),
        );
        const markIn = (node?: Element) =>
          node?.querySelector<SVGElement>('svg[data-oc-friends-mark]')?.dataset.ocFriendsMark;
        const current = items.find((item) => item.getAttribute('aria-current') === 'true');
        expect(current?.textContent).toBe(label);
        expect(markIn(trigger)).toBe(markIn(current));
        marks.add(markIn(trigger));
      }
      expect(marks.size).toBe(options.length);
    }
    expect(all('.oc-friends-views svg[data-oc-friends-mark]')).toHaveLength(2);
  });

  it('closes a group in an open page after an update, and saves nothing', async () => {
    await visit();
    await filled();
    choose('Group', 'Rank');
    const { runtime, storage } = fakeBrowser;
    const { id } = runtime;
    const failures: unknown[] = [];
    const onFailure = (error: unknown): unknown => failures.push(error);
    process.on('unhandledRejection', onFailure);
    Object.assign(fakeBrowser, { storage: undefined });
    Object.assign(runtime, { id: undefined });
    try {
      const title = one('tbody button.oc-friends-title');
      title.click();
      expect(title.getAttribute('aria-expanded')).toBe('false');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(failures).toEqual([]);
    } finally {
      Object.assign(fakeBrowser, { storage });
      Object.assign(runtime, { id });
      process.off('unhandledRejection', onFailure);
    }
  });

  it('reverses a sort that is chosen again, and saves the choices for the next visit', async () => {
    await visit();
    await filled();
    choose('Sort', 'Rating');
    expect(order()).toBe('8765432109');
    choose('Sort', 'Rating');
    expect(order()).toBe('0123456789');
    expect(one('.oc-friends-choice[aria-label="Sort by Rating, reversed"]')).toBeTruthy();
    press('.oc-friends-views > button:nth-child(2)');
    await vi.waitFor(async () => {
      const stored =
        JSON.stringify(await fakeBrowser.storage.local.get(null)) +
        JSON.stringify(await fakeBrowser.storage.sync.get(null));
      expect(stored).toContain('"friendsSortReversed":true');
      expect(stored).toContain('"friendsView":"list"');
    });
  });

  describe('with 300 friends', () => {
    const MANY = Array.from({ length: 300 }, (_, at) => ({ handle: `lab_${String(at)}`, rating: 1200 + at }));
    const handles = (): string[] => all('tr[data-oc-friend]').map((row) => row.dataset.ocFriend ?? '');

    beforeEach(async () => {
      openPage(MANY);
      answerAll(MANY);
      await visit();
      await vi.waitFor(() => {
        expect(one('tr[data-oc-friend="lab_299"] .oc-friend__rating').textContent).toBe('1499');
      });
    });

    it('places the friends in the window first in a new order, then all the others', async () => {
      const byRating = MANY.map(({ handle }) => handle).reverse();
      choose('Sort', 'Rating');
      const atOnce = handles();
      expect(atOnce.length).toBeGreaterThan(window.innerHeight / 56);
      expect(atOnce.length).toBeLessThan(300);
      expect(atOnce).toEqual(byRating.slice(0, atOnce.length));
      await vi.waitFor(() => {
        expect(handles()).toEqual(byRating);
      });
      expect(one('tbody').style.minHeight).toBe('');
    });

    it('keeps only the last of two choices made at once', async () => {
      choose('Sort', 'Rating');
      choose('Sort', 'Codeforces order');
      await vi.waitFor(() => {
        expect(handles()).toEqual(MANY.map(({ handle }) => handle));
      });
    });

    it('gives every row back when the look changes before all are placed', async () => {
      choose('Sort', 'Rating');
      await leavePage();
      expect(all('tbody a.rated-user').map((link) => link.textContent)).toEqual(MANY.map(({ handle }) => handle));
    });
  });

  it("keeps its titles out of Codeforces' script for column heads, which hides and moves columns", async () => {
    await visit();
    await filled();
    const heads: Element[] = [];
    // As `Codeforces.applyDatatableJs` listens: a press on any th of the table.
    one('table').addEventListener('click', ({ target }) => {
      const head = (target as Element).closest('th');
      if (head) heads.push(head);
    });
    for (const view of [1, 2]) {
      choose('Group', view === 1 ? 'Organization' : 'None');
      press(`.oc-friends-views > button:nth-child(${String(view)})`);
      for (const cell of all('tbody .oc-friends-title, tbody .oc-friends-columns')) cell.click();
    }
    expect(heads).toEqual([]);
    expect(all('tbody th')).toEqual([]);
  });

  it('draws when the table is complete, before the page is parsed, and takes no row out of the page', async () => {
    // Codeforces binds its star to the rows in the page once the page is parsed.
    const many = Array.from({ length: 300 }, (_, at) => ({ handle: `lab_${String(at)}`, rating: 1200 + at }));
    answerAll(many);
    await saveSettings({ friendsGroup: 'rank', friendsSort: 'rating' });
    openPage(many);
    const held: number[] = [];
    const watch = new MutationObserver(() => {
      held.push(all('img.friendStar').length);
    });
    watch.observe(document.body, { subtree: true, childList: true });
    const loading = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    one('#pageContent').after(document.createElement('br'));
    await visit();
    loading.mockRestore();
    await vi.waitFor(() => {
      expect(all('.oc-friend__name')).toHaveLength(300);
    });
    watch.disconnect();
    expect(held.length).toBeGreaterThan(1);
    expect(new Set(held)).toEqual(new Set([300]));
  });

  it('starts with the choices of the last visit when the settings come late', async () => {
    await visit();
    await filled();
    choose('Group', 'Organization');
    await vi.waitFor(() => {
      expect(localStorage.getItem('oc-friends-page')).toContain('"friendsGroup":"institute"');
    });
    await leavePage();
    openPage();
    await visit();
    expect(all('.oc-friends-title').length).toBeGreaterThan(1);
    expect(one('#pageContent').getAttribute('style')).toBeNull();
  });

  it('finds friends from the / key, opens closed groups for a search, and clears with Escape', async () => {
    await visit();
    await filled();
    choose('Group', 'Rank');
    press('.oc-friends-title');
    const shown = () => all('tr[data-oc-friend]:not([data-oc-friend-hidden])').map((row) => row.dataset.ocFriend);
    expect(shown()).toEqual(['lab_9']);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    const field = one('.oc-friends-find__input') as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    const type = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
    };
    type('name3');
    expect(shown()).toEqual(['lab_6']);
    expect(one('.oc-friends-count').textContent).toBe('1 of 10');
    type('nobody here');
    expect(one('.oc-friends-none').textContent).toBe('No friend matches "nobody here".');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(shown()).toEqual(['lab_9']);
  });

  it('marks a friend that Codeforces removed, and one it added again', async () => {
    const setFriend = vi.spyOn(friendStore, 'setFriend').mockImplementation(() => undefined);
    await visit();
    const star = one('tr[data-oc-friend="lab_2"] img.friendStar');
    // What Codeforces' own script does after it answered.
    const grey = star.cloneNode() as HTMLElement;
    grey.className = 'addFriend friendStar';
    star.style.display = 'none';
    star.after(grey);
    const isRemoved = () => one('tr[data-oc-friend="lab_2"]').hasAttribute('data-oc-friend-removed');
    await vi.waitFor(() => {
      expect(isRemoved()).toBe(true);
    });
    expect(setFriend).toHaveBeenLastCalledWith('lab_2', false);
    grey.style.display = 'none';
    star.style.display = '';
    await vi.waitFor(() => {
      expect(isRemoved()).toBe(false);
    });
    expect(setFriend).toHaveBeenLastCalledWith('lab_2', true);
  });

  it('says so when you follow no one, without a toolbar', async () => {
    openPage([]);
    await visit();
    expect(one('.oc-friends-none').textContent).toContain('You follow no one yet');
    expect(all('.oc-friends-bar')).toEqual([]);
    expect(callApi).not.toHaveBeenCalled();
  });
});
