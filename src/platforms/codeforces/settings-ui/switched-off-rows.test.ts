import { fakeBrowser } from 'wxt/testing/fake-browser';

import { FEATURE_NAMES } from '@/platforms/codeforces/flag-names';
import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { FEATURE_OF_SETTING } from './setting-features';
import { MORE_PRACTICE, settingRows, SettingsSections } from './settings-sections';

const HINT = 'Switched off for now while a problem is fixed';
const settings: Settings = { ...DEFAULT_SETTINGS, soundEnabled: true, solveChance: true };
const OFF = new Set([
  'setting:inlineSubmit',
  'setting:solveChance',
  'setting:verdictNotifications',
  'setting:soundEnabled',
  'feature:problem-peek',
  'skin',
]);

describe('rows of settings that a remote flag switched off', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
  });

  it('are off, disabled and say why; every other row is as before', async () => {
    const draw = async (switchedOff: ReadonlySet<string>): Promise<Map<string, HTMLElement>> => {
      const sections = new SettingsSections(settings, {
        notifications: { isGranted: () => Promise.resolve(true), request: null },
        backup: { openExport: () => undefined, openImport: () => undefined },
        switchedOff,
        onSaved: () => undefined,
      });
      const body = document.createElement('div');
      body.append(
        ...sections.practiceRows(true),
        sections.toggleRow(MORE_PRACTICE, true),
        ...(await sections.moreSections()),
      );
      const rows = [...body.querySelectorAll<HTMLElement>('.oc-settings__row')];
      return new Map(rows.map((row) => [row.querySelector('.oc-settings__text')?.textContent ?? row.textContent, row]));
    };
    const rows = await draw(OFF);
    const off = [...rows].filter(([, row]) => row.textContent.includes(HINT));
    expect(off.map(([label]) => label)).toEqual([
      'My chance to solve',
      'Submit box under the statement',
      'Desktop notification',
      'Sounds',
    ]);
    for (const [, row] of off) {
      const input = row.querySelector('input');
      expect(input?.disabled).toBe(true);
      expect(input?.checked).toBe(false);
    }
    const before = await draw(new Set());
    expect([...before.values()].some((row) => row.textContent.includes(HINT))).toBe(false);
  });

  it('names features and settings that exist', () => {
    expect(Object.values(FEATURE_OF_SETTING).filter((name) => !FEATURE_NAMES.includes(name))).toEqual([]);
    expect(Object.keys(FEATURE_OF_SETTING).filter((key) => !(key in DEFAULT_SETTINGS))).toEqual([]);
  });

  it('are off with the feature that alone reads them, also a row with choices', async () => {
    const off = new Set(['feature:problem-desk', 'feature:friends-page', 'feature:standings-card']);
    const sections = new SettingsSections(settings, {
      notifications: { isGranted: () => Promise.resolve(true), request: null },
      backup: { openExport: () => undefined, openImport: () => undefined },
      switchedOff: off,
      onSaved: () => undefined,
    });
    const body = document.createElement('div');
    body.append(...(await sections.moreSections()));
    const labels = [...body.querySelectorAll<HTMLElement>('.oc-settings__row')]
      .filter((row) => row.textContent.includes(HINT) && row.querySelector('input')?.disabled)
      .map((row) => row.querySelector('.oc-settings__text')?.textContent);
    expect(labels).toEqual([
      'Problem layout',
      'My result above the standings',
      'Friend photos',
      'Friends page layout',
      'Friends page: group by',
      'Friends page: sort by',
    ]);
    const inPalette = settingRows(settings, off).filter((row) => row.hint === HINT);
    expect(inPalette.map(({ label }) => label)).toEqual(labels);
    expect(inPalette.every(({ turnedOver, state }) => turnedOver === undefined && state === 'off')).toBe(true);
  });

  it('offer no switch in the palette', () => {
    const rows = settingRows(settings, OFF).filter((row) => row.hint === HINT);
    expect(rows.map((row) => row.key)).toEqual(['solveChance', 'inlineSubmit', 'verdictNotifications', 'soundEnabled']);
    expect(rows.every((row) => row.turnedOver === undefined && row.state === 'off')).toBe(true);
  });
});
