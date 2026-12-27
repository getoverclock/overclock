import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { shortcutLabel } from '@/core/dom/keyboard';
import { byUser } from '@/core/dom/user-gesture';
import type { HomeMarkDrawing } from '@/platforms/codeforces/home-marks/drawing';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { attachBarMenu } from '@/platforms/codeforces/ui/bar-menu';
import { BAR_ICONS, PRACTICE_TAB, REORDER_ICON, tabParts } from '@/platforms/codeforces/ui/bar-parts';
import { runTabRow } from '@/platforms/codeforces/ui/bar-row';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import type { NavTabsLayout } from '@/settings/settings';
import { count, type CounterName } from '@/telemetry/count';

import { brandRow } from './brand-logo';
import { homeMarkSlot } from './home-mark-slot';
import { barLayout } from './nav-tabs';
import { followNextPage } from './next-page';
import { tabOfPage } from './tab-of-page';

/** The Overclock mark as a line icon: a dial with its needle turned up. */
export const OVERCLOCK_ICON = ['M18.1 11.6A6.3 6.3 0 1 1 12.4 5.9', 'M11.8 12.2 18.5 5.5'];
export const NOTES_ICON = [
  'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
  'M9 8h6',
  'M9 12h6',
  'M9 16h3',
];

/** Codeforces' main menu, for pages that have none (the server's 404 page). */
const DEFAULT_SITE_TABS: readonly (readonly [label: string, path: string])[] = [
  ['Home', '/'],
  ['Top', '/top'],
  ['Catalog', '/catalog'],
  ['Contests', '/contests'],
  ['Gym', '/gyms'],
  ['Problemset', '/problemset'],
  ['Groups', '/groups/my'],
  ['Rating', '/ratings'],
  ['Edu', '/edu/courses'],
  ['API', '/apiHelp'],
  ['Calendar', '/calendar'],
  ['Help', '/help'],
];

/** Which tabs give way first when the bar is narrow, in the terms of `tabsThatMoveIntoMore`; `2` for the rest. */
const OVERFLOW_PRIORITY_BY_PATH: Readonly<Record<string, string>> = {
  '/': '1b',
  '/contests': '1',
  '/problemset': '1',
  '/ratings': '1',
  [PRACTICE_TAB.key]: '1b',
  '/edu/courses': '3',
  '/apiHelp': '3',
  '/calendar': '3',
  '/help': '3',
};

/** The tabs with a counter of their own; every other tab counts as `tab.other`. */
const TAB_COUNTERS: Readonly<Record<string, CounterName>> = {
  '/contests': 'tab.contests',
  '/problemset': 'tab.problemset',
  '/gyms': 'tab.gym',
  '/ratings': 'tab.rating',
  '/calendar': 'tab.calendar',
};

function countTabClick(event: MouseEvent): void {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a.oc-nav__item, a.oc-barmenu__item');
  if (link) count(TAB_COUNTERS[link.dataset.key ?? ''] ?? 'tab.other');
}

/** My practice lies over the page and leaves the bar in view, so while it is open its tab is the current one. */
const isPracticeOpen = (): boolean =>
  location.hash === PRACTICE_TAB.href && document.documentElement.classList.contains('oc-view-open');

interface BarTab {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  readonly current: boolean;
}

function readBarTabs(): BarTab[] {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('ul.main-menu-list > li > a')];
  if (!links.length) {
    return DEFAULT_SITE_TABS.map(([label, path]) => ({ key: path, label, href: path, current: false }));
  }
  return links.map((link) => ({
    key: new URL(link.href, location.origin).pathname,
    label: link.textContent.trim(),
    href: link.getAttribute('href') ?? '/',
    current: link.parentElement?.classList.contains('current') === true,
  }));
}

/**
 * The entry to Customize Overclock, the panel with every Overclock setting. The bar's tooltips read `data-label`;
 * Classic's menu has none, so its entry takes a `title`. Null while a remote flag keeps the panel off.
 */
export function customizeOverclockButton(className: string, tip: 'title' | 'data-label'): HTMLButtonElement | null {
  if (flagsOnPage().has(featureFlag('settings-panel'))) return null;
  return el(
    'button',
    {
      type: 'button',
      class: className,
      'aria-label': 'Customize Overclock',
      [tip]: 'Customize Overclock',
      'aria-haspopup': 'dialog',
      'data-oc-settings-entry': '',
      onclick: byUser(() => {
        emitPageEvent('oc-open-settings');
      }),
    },
    lineIcon(BAR_ICONS.customize, 16),
  );
}

/** The bar that replaces Codeforces' header and main menu in every palette theme. Classic keeps it hidden. */
export class SiteBar {
  readonly root: HTMLElement;
  readonly nav: HTMLElement;
  readonly tools: HTMLElement;
  readonly bellSlot: HTMLElement;
  /** Measures the row of tabs again, for example after another style was applied. */
  readonly measureRow: (glide?: boolean) => void;
  private readonly more: HTMLButtonElement;
  private readonly jumpField = this.jump();
  private readonly siteTabs: readonly BarTab[];
  private hasPractice = false;
  private practiceOpen = false;
  /** The tab of the page that this tab of the browser is about to load. */
  private nextTab: string | null = null;
  private openTabEditor: ((opener: HTMLElement) => void) | null = null;
  private guestRows: (() => readonly Node[]) | null = null;

  /** `keptMark` is the home mark that the last page left ready. */
  constructor(keptMark: HomeMarkDrawing | null = null) {
    this.siteTabs = readBarTabs();
    const marker = el('span', { class: 'oc-nav__marker' });
    const [moreIcon, moreLabel] = tabParts('More');
    const chevron = lineIcon(BAR_ICONS.chevron, 14);
    chevron.classList.add('oc-nav__chev');
    this.more = el(
      'button',
      {
        type: 'button',
        class: 'oc-nav__item oc-nav__more',
        'data-label': 'More',
        'data-oc-works-alone': 'more-tabs-of-bar',
      },
      [moreIcon, moreLabel, chevron],
    );
    this.nav = el('nav', { class: 'oc-nav', 'aria-label': 'Main' }, [
      el('span', { class: 'oc-nav__glow' }),
      marker,
      this.more,
    ]);
    attachBarMenu(this.more, (close) => {
      count('tab.more_open');
      return this.moreRows(close);
    });
    this.nav.addEventListener('click', countTabClick);
    this.bellSlot = el('span', { class: 'oc-tools__bell', 'data-oc-bell-slot': true });
    this.tools = el('div', { class: 'oc-tools' }, [
      this.jumpField,
      customizeOverclockButton('oc-bar__icon-button', 'data-label'),
      this.bellSlot,
    ]);
    const isHomePage = this.siteTabs.some((tab) => tab.key === '/' && tab.current);
    const home = homeMarkSlot(isHomePage, keptMark);
    const bar = el('header', { class: 'oc-bar' }, [home, this.nav, this.tools]);
    this.root = el('div', { class: 'oc-bar-wrap' }, bar);
    this.measureRow = runTabRow({
      wrap: this.root,
      bar,
      home: [home],
      nav: this.nav,
      marker,
      more: this.more,
      moreLabel,
      tools: this.tools,
    });
    new MutationObserver(() => {
      if (isPracticeOpen() !== this.practiceOpen) this.markCurrent(true);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    followNextPage(bar, (page) => {
      const tab = page && tabOfPage(page);
      if (tab === this.nextTab) return;
      this.nextTab = tab;
      this.markCurrent(true);
    });
  }

  /** Lets the More menu and the account menu open the tab editor, under the button that asked for it. */
  setTabEditor(open: (opener: HTMLElement) => void): void {
    this.openTabEditor = open;
  }

  /** Shows Jump to and its key only while the command palette is on; without the palette they would do nothing. */
  setPalette(isOn: boolean): void {
    this.jumpField.hidden = !isOn || flagsOnPage().has(featureFlag('command-palette'));
  }

  /** Rows a guest gets at the end of More, which has the account menu's place for them. */
  setGuestRows(rows: () => readonly Node[]): void {
    this.guestRows = rows;
  }

  /** The More button, or null while the row has room for every tab and More has nothing to hold. */
  get visibleMore(): HTMLElement | null {
    return this.more.offsetWidth > 0 && getComputedStyle(this.more).visibility !== 'hidden' ? this.more : null;
  }

  /** The "Customize tabs" row of the menu under `opener`, or nothing on a page without Codeforces' menu. */
  tabEditorRow(close: () => void, opener: HTMLElement): HTMLElement | null {
    const open = this.openTabEditor;
    if (!open) return null;
    return el(
      'button',
      {
        type: 'button',
        class: 'oc-barmenu__item',
        role: 'menuitem',
        onclick: () => {
          close();
          open(opener);
        },
      },
      [lineIcon(REORDER_ICON, 16), 'Customize tabs'],
    );
  }

  /**
   * Draws the row in the user's order (or the Overclock default); the tabs kept out of the row go into More.
   * `withPractice` adds the tab of My practice.
   */
  renderNav(savedLayout: NavTabsLayout, withPractice: boolean): void {
    this.hasPractice = withPractice;
    const tabs = [...this.siteTabs, ...(withPractice ? [{ ...PRACTICE_TAB, current: false }] : [])];
    const byKey = new Map(tabs.map((tab) => [tab.key, tab]));
    const { order, hidden } = barLayout(savedLayout, [...byKey.keys()]);
    const inMore = (key: string): boolean => hidden.includes(key);
    for (const item of this.nav.querySelectorAll('a.oc-nav__item')) item.remove();
    for (const key of [...order.filter((key) => !inMore(key)), ...order.filter(inMore)]) {
      const tab = byKey.get(key);
      if (!tab) continue;
      this.more.before(
        el(
          'a',
          {
            class: 'oc-nav__item',
            href: tab.href,
            'data-key': key,
            'data-label': tab.label,
            'data-pri': OVERFLOW_PRIORITY_BY_PATH[key] ?? '2',
            'data-in-more': inMore(key) ? '' : null,
          },
          tabParts(tab.label),
        ),
      );
    }
    this.markCurrent();
  }

  /** Marks the tab of the next page once the person is on the way there, else the tab of what this page shows. */
  private markCurrent(glide = false): void {
    this.practiceOpen = isPracticeOpen();
    const inPractice = this.practiceOpen && this.hasPractice;
    const here = inPractice ? PRACTICE_TAB.key : this.siteTabs.find((tab) => tab.current)?.key;
    const current = this.siteTabs.some((tab) => tab.key === this.nextTab) ? this.nextTab : here;
    for (const item of this.nav.querySelectorAll<HTMLElement>('a.oc-nav__item')) {
      if (item.dataset.key === current) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    this.measureRow(glide);
  }

  private moreRows(close: () => void): Node[] {
    const overflowed = this.nav.querySelectorAll<HTMLAnchorElement>(
      'a.oc-nav__item:is([data-overflow], [data-in-more])',
    );
    const rows: Node[] = [...overflowed].map((item) =>
      el(
        'a',
        {
          class: 'oc-barmenu__item',
          role: 'menuitem',
          href: item.getAttribute('href') ?? '/',
          'data-key': item.dataset.key,
          'aria-current': item.getAttribute('aria-current'),
        },
        [el('span', { class: 'oc-nav__icon', 'aria-hidden': 'true' }), item.dataset.label ?? ''],
      ),
    );
    const editorRow = this.tabEditorRow(close, this.more);
    if (editorRow) rows.push(el('div', { class: 'oc-barmenu__sep', role: 'separator' }), editorRow);
    const brand = brandRow();
    return [...(brand ? [brand] : []), ...rows, ...(this.guestRows?.() ?? [])];
  }

  private jump(): HTMLElement {
    return el(
      'button',
      {
        type: 'button',
        class: 'oc-jump',
        'aria-label': 'Jump to',
        'data-label': 'Jump to a problem, contest, person or command',
        onclick: byUser(() => {
          emitPageEvent('oc-toggle-palette');
        }),
      },
      [
        lineIcon(BAR_ICONS.search, 16),
        el('span', { class: 'oc-jump__label' }, 'Jump to…'),
        el('span', { class: 'oc-jump__hint' }, 'Search problems, contests and people'),
        el('kbd', { class: 'oc-jump__kbd' }, shortcutLabel('Mod-k')),
      ],
    );
  }
}
