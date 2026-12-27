import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import type { Settings } from '@/settings/settings';
import { findPaletteTheme } from '@/themes/themes';

import { settingRows } from './settings-sections';

/** Names for the settings without a row in Customize Overclock, or with a row whose label names an action. */
const NAMES: Partial<Record<keyof Settings, string>> = {
  theme: 'Theme',
  lightTheme: 'Light theme',
  darkTheme: 'Dark theme',
  designSystem: 'Theme style',
  topBar: 'Top bar',
  navTabs: 'Tabs of the menu',
  tableColumns: 'Table columns',
  minRating: 'Lowest rating in the charts',
  maxRating: 'Highest rating in the charts',
  showUnrated: 'Unrated problems in the charts',
  profileSections: 'Profile sections',
  profileSectionOrder: 'Order of the profile sections',
  profileCardVariant: 'Profile card layout',
  ratingGraphView: 'Rating graph view',
  activityLook: 'Activity look',
  activityColour: 'Activity colour',
  zenItems: 'Parts of Zen mode',
  noteToolbar: 'Note toolbar',
  psHideSolved: 'Hide solved problems',
  lastLanguage: 'Last submit language',
  soundVolume: 'Sound volume',
  soundPack: 'Sound profile',
  soundGroups: 'Kinds of sounds',
  friendsSortReversed: 'Friends page: reversed order',
  problemLastSplit: 'Last split layout',
  problemDeskRatio: 'Statement width in Desk and Bench',
  problemBenchRatio: 'Tests height in Bench',
  problemSamplesRatio: 'Samples height in Desk',
  problemPeekWidth: 'Statement preview width',
  failedTestWidth: 'Failed test panel width',
};

/** So many changes are named; the rest is a number, or a file with every setting would fill the screen. */
const NAMED_CHANGES = 3;

function themeName(id: string): string {
  if (id === 'classic') return 'Classic';
  if (id === 'auto') return 'Match system';
  return findPaletteTheme(id)?.name ?? 'one of your own themes';
}

/** The value of one setting in the words of its row, or `undefined` for one that has no short words. */
function valueInWords(key: keyof Settings, settings: Settings): string | undefined {
  if (key === 'theme' || key === 'lightTheme' || key === 'darkTheme') return themeName(settings[key]);
  if (key === 'usageCounts') return settings.usageCounts === 'unset' ? 'not answered' : settings.usageCounts;
  if (key === 'soundVolume') return `${String(Math.round(settings.soundVolume * 100))}%`;
  if (key === 'minRating' || key === 'maxRating') return String(settings[key]);
  const value = settings[key];
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  return settingRows(settings).find((row) => row.key === key)?.state;
}

/** What `changes` do to `saved`, one sentence for each setting, the theme and the changes with short words first. */
export function describeSettingChanges(saved: Settings, changes: Partial<Settings>): string[] {
  const next = { ...saved, ...changes };
  const sentences = (Object.keys(changes) as (keyof Settings)[]).map((key) => {
    const name = NAMES[key] ?? settingRows(saved).find((row) => row.key === key)?.label ?? key;
    const from = valueInWords(key, saved);
    const to = valueInWords(key, next);
    return from !== undefined && to !== undefined && from !== to
      ? { rank: key === 'theme' ? 0 : 1, text: `${name}: ${from} becomes ${to}.` }
      : { rank: 2, text: `${name}: different in the file.` };
  });
  return sentences.toSorted((a, b) => a.rank - b.rank).map(({ text }) => text);
}

/**
 * Asks whether the settings of a backup file may replace those of the person. "Keep mine" has the focus, and Escape
 * and a click beside the question mean the same.
 */
export function askForFileSettings(saved: Settings, changes: Partial<Settings>): Promise<boolean> {
  const sentences = describeSettingChanges(saved, changes);
  const rest = sentences.length - NAMED_CHANGES;
  const opener = document.activeElement;
  return new Promise((resolve) => {
    let isTaken = false;
    const keep = el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--primary',
        onclick: () => {
          dialog.close();
        },
      },
      'Keep mine',
    );
    const dialog: HTMLDialogElement = el(
      'dialog',
      {
        class: 'oc oc-dialog',
        role: 'alertdialog',
        'aria-labelledby': 'oc-import-question',
        'aria-describedby': 'oc-import-changes',
        onclick: (event) => {
          if (event.target === dialog) dialog.close();
        },
        onclose: () => {
          dialog.remove();
          if (opener instanceof HTMLElement) opener.focus();
          resolve(isTaken);
        },
      },
      [
        el('div', { class: 'oc-dialog__title', id: 'oc-import-question' }, 'Replace your settings?'),
        el('div', { class: 'oc-dialog__text', id: 'oc-import-changes' }, [
          el('div', null, 'With the settings of the file:'),
          ...sentences.slice(0, NAMED_CHANGES).map((sentence) => el('div', null, sentence)),
          rest > 0
            ? el('div', null, `${String(rest)} more ${rest === 1 ? 'setting changes' : 'settings change'}.`)
            : null,
          el('div', null, 'Notes and drafts of the file are added in both cases.'),
        ]),
        el('div', { class: 'oc-dialog__foot' }, [
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button',
              onclick: byUser(() => {
                isTaken = true;
                dialog.close();
              }),
            },
            "Use the file's",
          ),
          keep,
        ]),
      ],
    );
    document.body.append(dialog);
    dialog.showModal();
    keep.focus();
  });
}
