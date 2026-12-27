import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { TOP_BAR_ROWS } from '@/platforms/codeforces/settings-ui/top-bar-names';
import type { Settings } from '@/settings/settings';
import { BAR_STYLES, type BarStyle, findBarStyle, normalizeBarStyle, TAB_LIGHTS } from '@/themes/bar-styles';
import { choicesOf } from '@/themes/choices';
import { findHomeMark, HOME_MARKS } from '@/themes/home-marks';
import { appearanceMode } from '@/themes/themes';

import type { FeatureRow } from './offered-rows';
import { openSetting } from './open-setting';
import type { ChangeSettings } from './setting-commands';

/**
 * A command per top bar style while there is a choice of them, one per option the style takes, and the tab editor. Classic keeps Codeforces' own
 * header, so it gets none.
 */
export function topBarCommands(settings: Settings, change: ChangeSettings): Omit<FeatureRow, 'kind'>[] {
  if (appearanceMode(settings) === 'classic') return [];
  const { topBar } = settings;
  const { refuses = {} } = findBarStyle(topBar.style);
  const optionRow = (label: string, state: string, formerName: string): Omit<FeatureRow, 'kind'> => ({
    title: `Top bar: ${label.toLowerCase()}`,
    aliases: [formerName],
    sub: state,
    setting: 'topBar',
    feature: 'settings-panel',
    run: () => {
      openSetting(label);
    },
    keywords: 'header navigation tabs icons text accent neutral',
  });
  return [
    ...choicesOf<BarStyle>(BAR_STYLES).map(({ id, label, bestFor }) => ({
      title: `Top bar: ${label}`,
      sub: topBar.style === id ? 'Current' : bestFor,
      setting: 'topBar',
      ...change({ topBar: { ...topBar, style: normalizeBarStyle(id) } }, `Top bar: ${label}`),
      keywords: 'style header navigation menu layout',
    })),
    ...(refuses.labels ? [] : [optionRow(TOP_BAR_ROWS.labels, topBar.labels, 'top bar labels')]),
    ...(refuses.sticky
      ? []
      : [
          {
            title: `${TOP_BAR_ROWS.sticky}: ${{ tall: 'on tall windows', always: 'always', never: 'never' }[topBar.sticky]}`,
            name: TOP_BAR_ROWS.sticky,
            aliases: ['top bar always in view', 'top bar stays at the top', 'stay at the top'],
            sub: 'Choose when the top bar scrolls away with the page',
            setting: 'topBar',
            feature: 'settings-panel',
            run: () => {
              openSetting(TOP_BAR_ROWS.sticky);
            },
            keywords: 'sticky pinned fixed header scroll hide space height full screen',
          },
        ]),
    ...(refuses.light
      ? []
      : [
          {
            title: `${TOP_BAR_ROWS.light}: ${TAB_LIGHTS.find(({ id }) => id === topBar.light)?.label ?? ''}`,
            name: TOP_BAR_ROWS.light,
            aliases: ['tab light'],
            sub: 'Choose the light on the current tab of the top bar',
            setting: 'topBar',
            feature: 'settings-panel',
            run: () => {
              openSetting(TOP_BAR_ROWS.light);
            },
            keywords: `header navigation highlight glow marker current active ${TAB_LIGHTS.map(({ id }) => id).join(' ')}`,
          },
        ]),
    ...(refuses.accent ? [] : [optionRow(TOP_BAR_ROWS.accent, topBar.accent, 'top bar current tab colour')]),
    {
      title: `${TOP_BAR_ROWS.homeLogo}: ${findHomeMark(topBar.homeMark).name}`,
      name: TOP_BAR_ROWS.homeLogo,
      aliases: ['home mark'],
      sub: 'Choose the logo or the wordmark at the left end of the top bar, and its colour',
      setting: 'topBar',
      feature: 'settings-panel',
      run: () => {
        openSetting(TOP_BAR_ROWS.homeLogo);
      },
      keywords: `Codeforces logo wordmark mark colour color brand name symbol lettering ${HOME_MARKS.map(({ name }) => name).join(' ')}`,
    },
    {
      title: 'Customize tabs',
      feature: 'site-header',
      sub: 'Order the tabs of the top bar and choose which ones stay in More',
      run: () => {
        emitPageEvent('oc-edit-tabs');
      },
      keywords: 'top bar tabs order hide menu navigation reorder',
    },
  ];
}
