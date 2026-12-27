import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getUserInfo } from '@/platforms/codeforces/api/queries';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { pageRows } from './features/command-palette/page-rows';
import { heroActions } from './features/profile-card/actions';
import { readHeroValues } from './features/profile-card/hero-values';
import { readUserbox } from './features/profile-card/read-userbox';
import { SiteBar } from './features/site-header/site-bar';
import { mountAccountMenu } from './features/site-header/user-menu';
import { rememberNewEntryLink } from './new-entry-link';

vi.mock('@/platforms/codeforces/api/queries', () => ({ getUserInfo: vi.fn() }));

const NEW_ENTRY = '/blog/entry/new/77';

/**
 * Every link that Codeforces puts into the box of the signed-in person and into the menu beside the content, with the
 * row that opens it from any page: in the menu of the avatar and in the search. `null`: that place does not have it.
 */
const OWN_LINKS: readonly {
  readonly native: string;
  readonly menu: string | null;
  readonly search: string | null;
  /** Our address, where it is not the one of Codeforces. */
  readonly ours?: string;
}[] = [
  { native: '/profile/me', menu: 'Profile', search: 'My profile' },
  { native: '/friends', menu: 'Friends', search: 'Friends' },
  { native: '/settings/general', menu: 'Settings', search: 'Codeforces account settings' },
  { native: '/blog/me', menu: 'Blog', search: 'My blog' },
  { native: '/comments/with/me', menu: 'Comments', search: 'My comments' },
  { native: NEW_ENTRY, menu: 'Write a blog entry', search: 'Write a blog entry' },
  { native: '/usertalk', menu: 'Talks', search: 'Talks' },
  { native: '/submissions/me', menu: 'Submissions', search: 'My submissions' },
  { native: '/contests/with/me', menu: 'My contests', search: 'My contests' },
  { native: '/teams', menu: 'Teams', search: null },
  { native: '/groups/with/me', menu: 'Groups', search: null },
  // The page of favourites has a tab for each kind, and ours opens the one with problems.
  { native: '/favourite/blogEntries', menu: 'Favourites', search: 'Favourites', ours: '/favourite/problems' },
];

/** The links in the box of another person. The search finds that person from any page, and their profile has the rest. */
const OTHER_LINKS = {
  '/blog/other': 'Blog (3)',
  '/comments/with/other': 'Comments',
  '/usertalk/with/other': 'Talks with this user',
  '/usertalk?other=other': 'Message',
};

const link = (href: string, text = href): string => `<a href="${href}">${text}</a>`;
const header = (account: string): string =>
  `<div id="header"><div class="lang-chooser"><div></div><div>${account}</div></div></div>`;
const SIGNED_IN = header(`${link('/profile/me', 'me')} | ${link('/abc/logout', 'Logout')}`);
const SIGNED_OUT = header(`${link('/enter?back=%2F', 'Enter')} | ${link('/register', 'Register')}`);

const userbox = (handle: string, lines: string): string => `
  <div id="pageContent"><div class="userbox"><div class="info">
    <div class="main-info"><h1>${link(`/profile/${handle}`, handle)}</h1></div><ul>${lines}</ul></div></div></div>`;
const OWN_BOX = userbox(
  'me',
  `<li>${link('/friends', 'My friends')}</li><li>${link('/settings/general', 'Change settings')}</li>
   <li>${link('/blog/me', 'Blog entries (0)')}, ${link('/comments/with/me', 'comments')}</li>
   <li>${link(NEW_ENTRY, 'Write new entry')}</li><li>${link('/usertalk', 'View my talks')}</li>`,
);
const OWN_SIDE_MENU = `<div id="sidebar"><div class="personal-sidebar"><ul>
  ${['/settings/general', '/blog/me', '/favourite/blogEntries', '/teams', '/submissions/me', '/groups/with/me']
    .map((href) => `<li>${link(href)}</li>`)
    .join('')}
  <li>${link('/usertalk', 'Talks')}</li><li>${link('/contests/with/me', 'Contests')}</li></ul></div></div>`;
const otherBox = (talks: string): string =>
  userbox(
    'other',
    `<li>${link('/blog/other', 'Blog entries (3)')}, ${link('/comments/with/other', 'comments')}</li>${talks}`,
  );

const hrefsIn = (root: ParentNode): Record<string, string> =>
  Object.fromEntries(
    [...root.querySelectorAll<HTMLAnchorElement>('a[href]')].map((a) => [
      a.getAttribute('href')?.replace(location.origin, '') ?? '',
      a.getAttribute('aria-label') ?? a.textContent.trim(),
    ]),
  );

/** What the avatar offers on a page that has nothing but Codeforces' header. */
function linksOfTheBar(page: string): Record<string, string> {
  document.body.innerHTML = page;
  const bar = new SiteBar();
  mountAccountMenu(bar, { ratingDisplay: 'shown', topBar: DEFAULT_SETTINGS.topBar, practicePage: true });
  document.body.append(bar.root);
  // happy-dom has no popovers, so the test sends what the browser sends when the menu opens.
  const opens = Object.assign(new Event('beforetoggle'), { newState: 'open' });
  bar.tools.querySelector('[role="menu"]')?.dispatchEvent(opens);
  return hrefsIn(bar.tools);
}

const linksOfTheSearch = (handle: string): Record<string, string> =>
  Object.fromEntries(pageRows(handle).map((row) => [row.href ?? '', row.title]));

function linksOfTheCard(page: string): Record<string, string> {
  document.body.innerHTML = page;
  const box = document.querySelector('.userbox')!;
  const facts = readUserbox(box);
  return hrefsIn(
    heroActions(facts, readHeroValues(facts, false), box, document.createElement('button'), () => undefined),
  );
}

describe('the personal links of Codeforces in our themes', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    vi.mocked(getUserInfo).mockResolvedValue({ value: undefined } as never);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = (): void => undefined;
        disconnect = (): void => undefined;
      },
    );
    // The person has seen the own profile once.
    history.replaceState(null, '', '/profile/me');
    document.body.innerHTML = SIGNED_IN + OWN_BOX;
    await rememberNewEntryLink('me');
    history.replaceState(null, '', '/problemset');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  it('names a place for every link of the own box and the side menu', () => {
    document.body.innerHTML = OWN_BOX + OWN_SIDE_MENU;
    const native = Object.keys(hrefsIn(document));
    expect(native.filter((href) => !OWN_LINKS.some(({ native: known }) => known === href))).toEqual([]);
    expect(OWN_LINKS.filter(({ menu, search }) => !menu && !search)).toEqual([]);
  });

  it.each(OWN_LINKS)('opens $native from any page: "$menu" under the avatar, "$search" in the search', (own) => {
    const href = own.ours ?? own.native;
    expect(linksOfTheBar(SIGNED_IN)[href] ?? null).toBe(own.menu);
    expect(linksOfTheSearch('me')[href] ?? null).toBe(own.search);
  });

  it('keeps every link of the box of another person on their profile', () => {
    const talks = `<li>${link('/usertalk/with/other', 'Talks')} | ${link('/usertalk?other=other', 'Send message')}</li>`;
    expect(linksOfTheCard(SIGNED_IN + otherBox(talks))).toMatchObject(OTHER_LINKS);
  });

  it('gives a guest the doors of the site and the public links of a person, and no personal link', () => {
    expect(linksOfTheBar(SIGNED_OUT)).toMatchObject({ '/enter?back=%2F': 'Enter', '/register': 'Register' });
    expect(linksOfTheCard(SIGNED_OUT + otherBox(''))).toMatchObject({
      '/blog/other': 'Blog (3)',
      '/comments/with/other': 'Comments',
    });
    const search = Object.values(linksOfTheSearch(''));
    expect(search.filter((title) => /^My |Talks|Write/.test(title))).toEqual([]);
  });
});
