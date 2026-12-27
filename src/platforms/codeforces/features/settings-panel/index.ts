import { browser } from 'wxt/browser';

import { readAvailability } from '@/core/availability/availability';
import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { ContentFeature } from '@/core/features/content-feature';
import { playSound } from '@/core/sound/sound-player';
import { openDataPage } from '@/platforms/codeforces/data-page';
import { copyOfMark } from '@/platforms/codeforces/home-marks/drawing';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import {
  MORE_PRACTICE,
  type SettingsHost,
  settingsSection,
  SettingsSections,
  SPOILERS_GROUP,
} from '@/platforms/codeforces/settings-ui/settings-sections';
import { reportFacts, supportLinkNodes } from '@/platforms/codeforces/support-links';
import { openSideSheet, type SideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { getSavedSettings, onSavedSettingsChanged, saveSettings } from '@/settings/settings';
import { count } from '@/telemetry/count';
import { loadBarStyleSheets } from '@/themes/bar-style-controller';
import type { TopBarSettings } from '@/themes/bar-styles';
import { appearanceMode, type ThemeChoice, themesOfKind } from '@/themes/themes';

import { homeMarkRow } from './home-mark-row';
import { creditsSection } from './logo-credits';
import { areNotificationsAllowed } from './notification-permission';
import { openPictureCredits } from './picture-credits';
import { themeCards, themeCardStylesheet } from './theme-cards';
import { topBarSection } from './top-bar-section';

const FOCUSABLE = 'button, input, [tabindex]';
/** The home mark of the page's own bar, not of a preview. */
const DRAWN_MARK = '.oc-bar-wrap:not([data-oc-bar-preview]) .oc-home > .oc-home-mark';

/**
 * Opens Customize Overclock: every setting of the toolbar popup, drawn by the same code, in a modal sheet on the
 * page, with the top bar styles, which only a page can show. It redraws when the settings change elsewhere, keeping
 * its scroll and the focused control.
 */
async function openSettingsPanel(): Promise<void> {
  if (document.querySelector('.oc-settings-panel[open]')) return;
  count('settings.open');
  const body = el('div', { class: 'oc-sheet__body oc-settings-panel__body' });
  let drawn = await getSavedSettings();
  const host: SettingsHost = {
    notifications: {
      isGranted: areNotificationsAllowed,
      request: null,
      openRequestPage: () => void openDataPage('notifications'),
    },
    backup: {
      openExport: () => void openDataPage('export'),
      openImport: () => void openDataPage('import'),
    },
    switchedOff: (await readAvailability()).off,
    onSaved: (_, patch) => {
      // Only what the pressed control shows already: another change in the newest settings still has to be drawn.
      drawn = { ...drawn, ...patch };
    },
  };
  const sections = new SettingsSections(drawn, host);
  const openedBar = sections.settings.topBar;
  let sheet: SideSheet | null = null;
  let drawing = 0;

  const chooseTheme = async (next: ThemeChoice): Promise<void> => {
    sections.settings = await saveSettings(next);
    playSound('theme-changed');
    count('theme.change');
    await draw();
  };

  const chooseTopBar = async (topBar: TopBarSettings): Promise<void> => {
    sections.settings = await saveSettings({ topBar });
    playSound('toggle-on');
    count('settings.change');
    await draw();
    // Undo and Reset leave the panel once they are used; the last choice of the group takes the focus they held.
    if (!body.contains(document.activeElement)) {
      [...body.querySelectorAll<HTMLElement>('.oc-bar-section [aria-pressed="true"]:not(:disabled)')]
        .at(-1)
        ?.focus({ preventScroll: true });
    }
  };

  const editTabs = (): void => {
    sheet?.close();
    emitPageEvent('oc-edit-tabs');
  };

  const markRow = homeMarkRow(openedBar, (patch) => void chooseTopBar({ ...sections.settings.topBar, ...patch }));
  // The new drawing can arrive after the panel has drawn its cards.
  const stopFollowingMark = onPageEvent('oc-home-mark-drawn', () => {
    const mark = document.querySelector(DRAWN_MARK);
    if (!mark) return;
    for (const old of body.querySelectorAll('[data-oc-bar-preview] .oc-home')) old.replaceChildren(copyOfMark(mark));
  });

  async function draw(): Promise<void> {
    const run = ++drawing;
    drawn = sections.settings;
    const hasBar = appearanceMode(sections.settings) !== 'classic';
    if (hasBar) loadBarStyleSheets();
    markRow.update(sections.settings.topBar);
    // The row itself stays in the open panel until the new sections are ready, or it would lose the focus it holds.
    const markPlace = el('div');
    const barSection = topBarSection({
      topBar: sections.settings.topBar,
      opened: openedBar,
      drawn: hasBar,
      ratingDisplay: sections.settings.ratingDisplay,
      sources: {
        mark: document.querySelector(DRAWN_MARK),
        account: document.querySelector('.oc-bar .oc-account'),
        hasJump: sections.settings.palette,
      },
      homeMark: markPlace,
      save: (next) => void chooseTopBar(next),
      editTabs:
        document.querySelector('ul.main-menu-list') && !flagsOnPage().has(featureFlag('site-header')) ? editTabs : null,
    });
    barSection.classList.add('oc-bar-section');
    const nodes = [
      settingsSection(
        'Theme',
        themeCards(sections.settings, (next) => void chooseTheme(next)),
      ),
      barSection,
      settingsSection(SPOILERS_GROUP, ...sections.practiceRows(true), sections.toggleRow(MORE_PRACTICE, true)),
      ...(await sections.moreSections()),
      creditsSection(() => void openSettingsPanel()),
      el('div', { class: 'oc-settings__section oc-settings-panel__foot' }, [
        keepUntranslated(el('span', { class: 'oc-mono' }, `v${browser.runtime.getManifest().version}`)),
        el('span', { class: 'oc-support-links' }, supportLinkNodes(reportFacts(sections.settings, location.pathname))),
      ]),
    ];
    if (run !== drawing) return;
    const focused = document.activeElement;
    const focusAt = focused ? [...body.querySelectorAll(FOCUSABLE)].indexOf(focused) : -1;
    const scroll = body.scrollTop;
    markPlace.replaceWith(markRow.element);
    body.replaceChildren(...nodes);
    if (hasBar) markRow.fill();
    body.scrollTop = scroll;
    // The row of the home mark stays the same element, so its control takes the focus back itself.
    if (focused instanceof HTMLElement && markRow.element.contains(focused)) focused.focus({ preventScroll: true });
    else if (focusAt >= 0) body.querySelectorAll<HTMLElement>(FOCUSABLE)[focusAt]?.focus({ preventScroll: true });
  }

  const stopWatching = onSavedSettingsChanged((next) => {
    if (JSON.stringify(next) === JSON.stringify(drawn)) return;
    sections.settings = next;
    void draw();
  });
  await draw();
  // The permission is given in another tab, and its answer changes no setting, so coming back is what shows it.
  const onVisible = (): void => {
    if (!document.hidden && body.querySelector('[data-setting="verdictNotifications"] button')) void draw();
  };
  document.addEventListener('visibilitychange', onVisible);
  // The top bar stands under a long list of themes, so the head of the panel has a way straight to it.
  const toTopBar = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm',
      onclick: () => {
        const section = body.querySelector<HTMLElement>('.oc-bar-section');
        if (!section) return;
        body.scrollTop += section.getBoundingClientRect().top - body.getBoundingClientRect().top;
        section.querySelector<HTMLElement>('button:not(:disabled), input')?.focus({ preventScroll: true });
      },
    },
    'Top bar',
  );
  const cardStyles = el('style', {}, themeCardStylesheet([...themesOfKind('light'), ...themesOfKind('dark')]));
  sheet = openSideSheet({
    title: 'Customize Overclock',
    actions: toTopBar,
    body: [cardStyles, body],
    width: '640px',
    modal: true,
    onClose: () => {
      stopWatching();
      document.removeEventListener('visibilitychange', onVisible);
      stopFollowingMark();
      markRow.close();
      // After a switch to or from Classic the entry that opened the panel may be hidden; the visible one takes focus.
      // It stands at the top, and the page must stay where the person was.
      [...document.querySelectorAll<HTMLElement>('[data-oc-settings-entry]')]
        .find((entry) => entry.offsetWidth > 0)
        ?.focus({ preventScroll: true });
    },
  });
  sheet.element.classList.add('oc-settings-panel');
}

/** Customize Overclock: the panel with every setting, opened from the site bar, Classic's menu or the palette. */
export const settingsPanel: ContentFeature = {
  name: 'settings-panel',
  topFrameOnly: true,
  matches: () => true,
  start() {
    onPageEvent('oc-open-settings', () => {
      void openSettingsPanel();
    });
    onPageEvent('oc-open-picture-credits', (key) => {
      void openPictureCredits(key, null);
    });
  },
};
