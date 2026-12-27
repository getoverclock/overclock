import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { readKeptDrawing } from '@/platforms/codeforces/home-marks/drawing';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import { currentHandle } from '@/platforms/codeforces/session';
import { drawOwnBell, moveBellIntoBar } from '@/platforms/codeforces/skin/adapters/bar-bell';
import { PRACTICE_TAB } from '@/platforms/codeforces/ui/bar-parts';
import { getSettings, onSettingsChanged } from '@/settings/settings';
import { onBarStyleApplied } from '@/themes/bar-style-controller';

import { mountClassicNotesEntry } from './classic-notes-entry';
import { mountNavTabs } from './nav-tabs';
import { mountPageHead } from './page-head';
import { customizeOverclockButton, SiteBar } from './site-bar';
import { mountAccountMenu } from './user-menu';

const NOT_FOUND_LINKS = [
  ['Home', '/'],
  ['Problemset', '/problemset'],
  ['Contests', '/contests'],
] as const;

const NOT_FOUND_MESSAGE = /not found|не найден/i;

/**
 * The server's 404 page is a bare message with no menu; this gives it a way back. Another refusal in the same form
 * keeps its own words as the title. Classic gets a row of links under Codeforces' message. A palette theme shows the
 * page state instead: title, message, path, then the buttons. Only the messages the state repeats go.
 */
function mountNotFoundPage(): void {
  const message = document.querySelector('body > #header + h3');
  if (!message?.nextElementSibling?.matches('hr') || document.querySelector('.oc-not-found')) return;
  const words = message.textContent.trim();
  const isNotFound = NOT_FOUND_MESSAGE.test(words);
  const links = el(
    'nav',
    { class: 'oc oc-not-found', 'aria-label': 'Go to' },
    NOT_FOUND_LINKS.map(([label, href]) => el('a', { href, class: 'oc-button' }, label)),
  );
  const back = el('button', { type: 'button', class: 'oc-button oc-button--ghost' }, 'Back');
  back.addEventListener('click', () => {
    history.back();
  });
  const state = el('main', { class: 'oc oc-pagestate' }, [
    el('h1', { class: 'oc-pagestate__title' }, isNotFound ? 'Page not found' : words),
    isNotFound ? el('p', { class: 'oc-pagestate__text' }, words) : null,
    el('div', { class: 'oc-pagestate__meta' }, location.pathname),
    el('div', { class: 'oc-pagestate__actions' }, [
      el('a', { href: '/problemset', class: 'oc-button oc-button--primary' }, 'Go to problemset'),
      back,
    ]),
  ]);
  document.body.append(links, state);
  for (const line of document.querySelectorAll('body > h3')) {
    const repeats = line === message || (isNotFound && NOT_FOUND_MESSAGE.test(line.textContent));
    line.toggleAttribute('data-oc-repeated', repeats);
  }
  document.body.setAttribute('data-oc-page-state', 'not-found');
}

/**
 * The site header, the main menu and the row of page tabs. In every palette theme one bar replaces Codeforces'
 * header and menu: the home mark that the user picked, the navigation, Jump to, the bell and the account menu, with a row under it for
 * the section title and the page tabs. The user picks the bar's style (`src/themes/bar-styles.ts`). Classic keeps
 * Codeforces' header and gets only the tab editor in its menu. In every theme the user can hide and reorder the main
 * menu tabs.
 */
export const siteHeader: ContentFeature = {
  name: 'site-header',
  topFrameOnly: true,
  matches: () => true,
  async start() {
    const loading = getSettings();
    const loadingMark = readKeptDrawing().catch(() => null);
    // The header and menu come before #pageContent, so they change before the first paint instead of after it.
    await whenElementParsed('#pageContent');
    let settings = await loading;
    const keptMark = await loadingMark;
    const header = document.querySelector<HTMLElement>('#header');
    if (!header || document.querySelector('.oc-bar-wrap')) return;
    mountNotFoundPage();
    const bar = new SiteBar(keptMark);
    // The view reads the header for the name of its user, so a guest and a page without a header get no tab for it.
    const isPracticeOff = flagsOnPage().has(featureFlag('practice-view'));
    const hasPractice = (): boolean => settings.practicePage && !isPracticeOff && currentHandle() !== '';
    const openTabEditor = mountNavTabs(
      settings.navTabs,
      (layout) => {
        settings = { ...settings, navTabs: layout };
        bar.renderNav(layout, hasPractice());
      },
      () => (hasPractice() ? [PRACTICE_TAB] : []),
    );
    // Classic keeps Codeforces' header, so its entry sits beside the tab editor, the other Overclock tool in its menu.
    const ownMenuItem = document.querySelector('ul.main-menu-list > li.oc-tab-edit');
    const customize = customizeOverclockButton('oc-tab-edit-btn', 'title');
    if (customize) ownMenuItem?.append(customize);
    if (ownMenuItem && !document.documentElement.hasAttribute('data-oc-theme'))
      void mountClassicNotesEntry(ownMenuItem);
    if (openTabEditor) {
      bar.setTabEditor((opener) => {
        openTabEditor(bar.nav, opener);
      });
      onPageEvent('oc-edit-tabs', () => {
        const opener = bar.visibleMore ?? bar.tools.querySelector<HTMLElement>('.oc-account, .oc-bar__icon-button');
        if (opener) openTabEditor(bar.nav, opener);
      });
    }
    bar.setPalette(settings.palette);
    bar.renderNav(settings.navTabs, hasPractice());
    onSettingsChanged((next) => {
      bar.setPalette(next.palette);
      const changed = next.practicePage !== settings.practicePage;
      settings = { ...next, navTabs: settings.navTabs };
      if (changed) bar.renderNav(settings.navTabs, hasPractice());
    });
    onBarStyleApplied(() => {
      bar.measureRow();
    });
    mountAccountMenu(bar, settings);
    (document.querySelector('#body') ?? header).before(bar.root);
    drawOwnBell(bar.bellSlot, bar.tools.querySelector('.oc-account') !== null);
    moveBellIntoBar();
    // The head takes its tabs from Codeforces' tab row, the first child, which may arrive after #pageContent opens.
    await whenElementParsed('#pageContent > :not(.second-level-menu)');
    mountPageHead();
  },
};
