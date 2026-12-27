import { el } from '@/core/dom/create-element';
import { contestsLayout, contestsLayoutSwitch } from '@/platforms/codeforces/contests-layout';
import { isEduCoursePath } from '@/platforms/codeforces/page-routes';
import { mountPlaceTabs } from '@/platforms/codeforces/skin/adapters/ratings/place-tabs';
import { attachBarMenu } from '@/platforms/codeforces/ui/bar-menu';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

const CHEVRON_ICON = ['m6 9 6 6 6-6'];
const FILTER_ICON = ['M4 6h16', 'M7 12h10', 'M10 18h4'];
/** Pages of submissions: the full width table pushes Codeforces' status filter under it. */
const SUBMISSIONS_PAGE = /\/status(?:\/|$)/;

interface HeadTab {
  readonly label: string;
  readonly href: string;
  readonly current: boolean;
}

/** Codeforces labels that the design shortens. */
const TAB_LABEL_BY_SITE_LABEL: Readonly<Record<string, string>> = {
  'submit code': 'Submit',
  'custom invocation': 'Custom test',
};

/** The tabs every contest page shows, in this order: address after the contest's own, label, needs an account. */
const CONTEST_TABS: readonly (readonly [string, string, boolean])[] = [
  ['', 'Problems', false],
  ['/submit', 'Submit', true],
  ['/my', 'My submissions', true],
  ['/status', 'Status', false],
  ['/standings', 'Standings', false],
  ['/customtest', 'Custom test', true],
];
const CONTEST_BASE = /^\/(?:group\/[^/]+\/)?(?:contest|gym)\/\d+/;
const LAST_CONTEST_KEY = 'oc-last-contest';

/** Sections whose pages have no current item in the main menu, with the title the head row shows for them. */
const SECTION_TITLE_BY_PATH: readonly (readonly [RegExp, string])[] = [
  [/^\/(?:profile|submissions|userphoto|favourite|lists)(?:\/|$)/, 'Profile'],
  [/^\/contests\/\d+(?:,\d+)*$/, 'Contests'],
  [/^\/(?:contests|teams|problemsets|groups|writings|blog)\/(?:with\/)?[^/]+$/, 'Profile'],
  [/^\/blog\/entry\//, 'Blog'],
  [/^\/settings(?:\/|$)/, 'Settings'],
  [/^\/usertalk/, 'Talks'],
  [/^\/search/, 'Search'],
  [/^\/recent-actions/, 'Recent actions'],
  [/^\/friends/, 'Friends'],
];

function tabLabel(link: HTMLAnchorElement): string {
  const text = link.textContent.trim().replace(/\s+/g, ' ');
  const known = TAB_LABEL_BY_SITE_LABEL[text.toLowerCase()];
  if (known) return known;
  if (/^\/profile\/[^/]+$/.test(new URL(link.href, location.origin).pathname)) return 'Overview';
  const [first = '', ...rest] = text.split(' ');
  const lowered = rest.map((word) => (word === word.toUpperCase() && word.length <= 4 ? word : word.toLowerCase()));
  const head = first === first.toLowerCase() ? first.charAt(0).toUpperCase() + first.slice(1) : first;
  return [head, ...lowered].join(' ');
}

function readTabs(list: Element): HTMLAnchorElement[] {
  return [...list.querySelectorAll<HTMLAnchorElement>(':scope > li > a[href]')];
}

/** The link of the page the user is on: the one Codeforces marks, else the longest path that starts the URL. */
function currentLink(links: readonly HTMLAnchorElement[]): HTMLAnchorElement | null {
  const marked = links.find((link) => link.parentElement?.classList.contains('current'));
  if (marked) return marked;
  const here = location.pathname.replace(/\/$/, '');
  let best: HTMLAnchorElement | null = null;
  let bestLength = -1;
  for (const link of links) {
    const url = new URL(link.href, location.origin);
    const path = url.pathname.replace(/\/$/, '');
    const matches = here === path || here.startsWith(`${path}/`);
    if (!matches || path.length <= bestLength) continue;
    if (url.search && url.search !== location.search) continue;
    best = link;
    bestLength = path.length;
  }
  return best;
}

function contestHeadTitle(base: string): string {
  const contest = document.querySelector<HTMLElement>(
    '.contest-name a, #sidebar .rtable th a[href*="/contest/"], #sidebar .rtable th a[href*="/gym/"]',
  );
  let name = contest?.textContent.trim();
  // A page with no sidebar (standings) names the contest only further down; the document title has it already.
  const titleParts = document.title.split(' - ');
  if (!name && titleParts.length >= 3 && !location.pathname.includes('/problem/')) {
    name = titleParts.slice(1, -1).join(' - ');
  }
  // A submission page names its contest nowhere, so it reuses the name the last page of that contest showed.
  let remembered: { base?: string; name?: string } = {};
  try {
    if (name) localStorage.setItem(LAST_CONTEST_KEY, JSON.stringify({ base, name }));
    else remembered = JSON.parse(localStorage.getItem(LAST_CONTEST_KEY) ?? '{}') as typeof remembered;
  } catch {
    remembered = {};
  }
  if (name) return name;
  if (remembered.base === base && remembered.name) return remembered.name;
  const [, kind = 'contest', id = ''] = /\/(contest|gym)\/(\d+)/.exec(base) ?? [];
  return `${kind === 'gym' ? 'Gym' : 'Contest'} ${id}`;
}

/**
 * The name of the course from the "About Course" box, which is parsed before the content, so the head has it from the
 * first paint. The box also holds a like button with its script, so only its own text counts.
 */
function eduCourseName(): string | null {
  const box = document.querySelector('#sidebar div._EduCourseAboutSidebarFrame_name');
  const own = [...(box?.childNodes ?? [])].find((node) => node instanceof Text && node.data.trim() !== '');
  return own?.textContent?.trim() ?? document.querySelector('a.eduCoursePath')?.textContent.trim() ?? null;
}

/** The section the page belongs to, as a small link over the title. */
function headPath(): HTMLElement | null {
  const section = document.querySelector<HTMLAnchorElement>('ul.main-menu-list > li.current > a');
  const href = section?.getAttribute('href');
  if (!href || !isEduCoursePath(location.pathname)) return null;
  return el('a', { class: 'oc-head__path', href }, section?.textContent.trim());
}

function headTitle(): string | null {
  const course = isEduCoursePath(location.pathname) ? eduCourseName() : null;
  if (course) return course;
  const base = CONTEST_BASE.exec(location.pathname)?.[0];
  if (base) return contestHeadTitle(base);
  const section = SECTION_TITLE_BY_PATH.find(([path]) => path.test(location.pathname));
  if (section) return section[1];
  return document.querySelector('ul.main-menu-list > li.current > a')?.textContent.trim() ?? null;
}

function tabElement(tab: HeadTab): HTMLElement {
  return el(
    'a',
    { class: 'oc-tab', href: tab.href, 'data-label': tab.label, 'aria-current': tab.current ? 'page' : null },
    tab.label,
  );
}

function menuRows(tabs: readonly HeadTab[]): Node[] {
  return tabs.map((tab) =>
    el(
      'a',
      { class: 'oc-barmenu__item', role: 'menuitem', href: tab.href, 'aria-current': tab.current ? 'page' : null },
      tab.label,
    ),
  );
}

/**
 * One tab set for every page of a contest. Codeforces changes its second level menu from page to page (the
 * standings page lists the kinds of standings instead), so the set comes from the contest's address. Links of the
 * page's own menu that are not in the set go into the More tab.
 */
function contestTabs(pageTabs: readonly HeadTab[], signedIn: boolean): { shown: HeadTab[]; more: HeadTab[] } {
  const base = CONTEST_BASE.exec(location.pathname)?.[0] ?? '';
  const pathOf = (href: string): string => new URL(href, location.origin).pathname.replace(/\/$/, '');
  const here = pathOf(location.href);
  const marked = pageTabs.find((tab) => tab.current);
  const currentPath = marked ? pathOf(marked.href) : here;
  const set = CONTEST_TABS.filter(([, , needsAccount]) => signedIn || !needsAccount);
  const shown = set.map(([suffix, label]) => ({
    label,
    href: base + suffix,
    current: suffix
      ? currentPath === base + suffix || currentPath.startsWith(`${base}${suffix}/`)
      : currentPath === base || here.startsWith(`${base}/problem/`),
  }));
  return { shown, more: pageTabs.filter((tab) => !set.some(([suffix]) => pathOf(tab.href) === base + suffix)) };
}

/**
 * Builds the row under the bar for palette themes: the section title, the scope choice where Codeforces has one,
 * and Codeforces' second level tabs as text tabs. Classic keeps the row hidden and shows Codeforces' own tabs.
 */
/** Scrolls to the status filter under the table and puts the keys on its first field. */
function statusFilterButton(): HTMLElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm',
      title: 'Filter by problem, verdict, language and participant',
      'data-oc-status-filter-button': '',
      'data-oc-works-alone': 'go-to-status-filter',
      onclick: () => {
        const form = document.querySelector<HTMLFormElement>('form.status-filter');
        if (!form) return;
        form.scrollIntoView({ block: 'start', behavior: 'smooth' });
        form.querySelector<HTMLElement>('select, input:not([type="hidden"])')?.focus({ preventScroll: true });
      },
    },
    [lineIcon(FILTER_ICON, 16), 'Filter'],
  );
}

export function mountPageHead(): void {
  const frame = document.querySelector('#pageContent')?.parentElement;
  if (!frame || frame.querySelector(':scope > .oc-head')) return;
  const lists = [...document.querySelectorAll('#pageContent > .second-level-menu ul.second-level-menu-list')];
  const scopeList = lists.length > 1 ? lists[0] : undefined;
  const tabLinks = (scopeList ? lists.slice(1) : lists).flatMap(readTabs);
  const current = currentLink(tabLinks);
  let tabs: HeadTab[] = tabLinks.map((link) => ({
    label: tabLabel(link),
    href: link.getAttribute('href') ?? '',
    current: link === current,
  }));

  const onProblemset = /^\/problemset(?:\/|$)/.test(location.pathname);
  const signedIn = document.querySelector('#header .lang-chooser a[href$="/logout"]') !== null;
  const submitAt = tabs.findIndex((tab) => tab.href === '/problemset/submit');
  if (onProblemset && signedIn && submitAt >= 0) {
    const mine = location.pathname === '/problemset/status' && new URLSearchParams(location.search).get('my') === 'on';
    tabs = tabs.map((tab) => (mine ? { ...tab, current: false } : tab));
    tabs.splice(submitAt + 1, 0, { label: 'My submissions', href: '/problemset/status?my=on', current: mine });
  }

  const title = headTitle();
  if (!title && !tabs.length) {
    frame.setAttribute('data-oc-no-head', '');
    return;
  }
  const head = el('div', { class: 'oc-head' });
  const path = headPath();
  if (path) head.append(path);
  if (title) head.append(el('h1', { class: 'oc-head__title', title }, title));

  if (scopeList) {
    const scopeLinks = readTabs(scopeList);
    const scopeCurrent = currentLink(scopeLinks) ?? scopeLinks[0];
    const scope = el('button', { type: 'button', class: 'oc-head__scope', 'data-oc-works-alone': 'page-scope-menu' }, [
      scopeCurrent ? tabLabel(scopeCurrent) : '',
      lineIcon(CHEVRON_ICON, 14),
    ]);
    head.append(scope);
    attachBarMenu(scope, () =>
      menuRows(
        scopeLinks.map((link) => ({
          label: tabLabel(link),
          href: link.getAttribute('href') ?? '',
          current: link === scopeCurrent,
        })),
      ),
    );
  }

  const onContest = CONTEST_BASE.test(location.pathname);
  const places = mountPlaceTabs();
  if (places) head.append(places);
  else if (tabs.length || onContest) {
    const { shown, more } = onContest ? contestTabs(tabs, signedIn) : { shown: tabs, more: [] };
    const nav = el('nav', { class: 'oc-tabs', 'aria-label': title ?? 'Section' }, shown.map(tabElement));
    if (title) head.append(el('span', { class: 'oc-head__sep' }));
    head.append(nav);
    if (more.length) {
      const moreTab = el(
        'button',
        {
          type: 'button',
          class: 'oc-tab',
          'data-current': more.some((tab) => tab.current) && !shown.some((tab) => tab.current) ? true : null,
          'data-label': 'More',
          'data-oc-works-alone': 'more-tabs-of-page',
          title: more.map((tab) => tab.label).join(', '),
        },
        ['More', lineIcon(CHEVRON_ICON, 14)],
      );
      nav.append(moreTab);
      attachBarMenu(moreTab, () => menuRows(more));
    }
  }

  const tools = el('div', { class: 'oc-head__tools' });
  if (SUBMISSIONS_PAGE.test(location.pathname) && document.querySelector('form.status-filter'))
    tools.append(statusFilterButton());
  if (contestsLayout()) tools.append(contestsLayoutSwitch());
  head.append(tools);
  frame.prepend(head);
}
