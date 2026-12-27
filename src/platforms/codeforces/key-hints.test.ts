import { fakeBrowser } from 'wxt/testing/fake-browser';

import { shortcutKeys } from '@/core/dom/keyboard';
import { type PaletteItem, renderItems } from '@/platforms/codeforces/features/command-palette/palette-list';
import { shortcutHelp } from '@/platforms/codeforces/features/command-palette/shortcut-help';
import { problemHead } from '@/platforms/codeforces/features/problem-page/head';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { SettingsSections } from '@/platforms/codeforces/settings-ui/settings-sections';
import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import { readingWidthToggle, startReadingWidthController, switchReadingWidthWithNotice } from './reading-width';
import { followSingleKeySetting, hintedKeys, PRACTICE_KEYS } from './shortcut-keys';

async function turnSingleKeys(on: boolean): Promise<void> {
  await saveSettings({ singleKeyShortcuts: on });
  await vi.waitFor(() => {
    expect(document.documentElement.dataset.ocSingleKeys).toBe(on ? undefined : 'off');
  });
}

const drawnRow = (item: PaletteItem): string =>
  renderItems({
    items: [item],
    active: 0,
    settings: DEFAULT_SETTINGS,
    onHover: () => undefined,
    onChoose: () => undefined,
  })
    .map((node) =>
      [...node.querySelectorAll('.oc-palette__detail, .oc-palette__meta')].map((part) => part.textContent).join(''),
    )
    .join('');

describe('key hints follow the setting "Single-key shortcuts"', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    document.body.replaceChildren();
    followSingleKeySetting();
    await turnSingleKeys(true);
  });

  it('on a palette row: the keys go, the text of the row takes their place, and a modifier shortcut stays', async () => {
    const row: PaletteItem = { kind: 'Command', title: 'My practice', sub: 'Recent contests', keys: ['g', 'r'] };
    const withModifier: PaletteItem = { kind: 'Command', title: 'Run samples', keys: shortcutKeys("Mod-'") };
    expect(drawnRow(row)).toBe('gr');
    await turnSingleKeys(false);
    expect(drawnRow(row)).toBe('Recent contests');
    expect(drawnRow(withModifier)).toBe(shortcutKeys("Mod-'").join(''));
  });

  it('in the shortcut list: only modifier shortcuts and the keys of open surfaces stay', async () => {
    const kinds = (): string[] => [...new Set(shortcutHelp().map((row) => row.kind))];
    const openPalette = (): readonly string[] | undefined =>
      shortcutHelp().find((row) => row.title === 'Open this palette')?.keys;
    expect(kinds()).toContain('Problem page');
    expect(openPalette()).toContain('/');
    await turnSingleKeys(false);
    expect(kinds()).toEqual(['In this palette', 'Every page', 'Code editor', 'Solution viewer']);
    expect(shortcutHelp().filter((row) => row.kind === 'Every page')).toHaveLength(1);
    expect(openPalette()).toEqual(shortcutKeys('Mod-k'));
  });

  it('on Close of My practice: the keys of the shortcut list, which are the ones that open it', async () => {
    const listed = shortcutHelp().find((row) => row.title.startsWith('My practice'));
    expect(listed?.keys).toEqual(PRACTICE_KEYS);
    expect(hintedKeys(PRACTICE_KEYS)).toEqual(PRACTICE_KEYS);
    await turnSingleKeys(false);
    expect(hintedKeys(PRACTICE_KEYS)).toBeNull();
  });

  it('in the tooltips of Zen and the reading width, on a page that is already drawn', async () => {
    startReadingWidthController();
    const { root } = problemHead({
      problem: parseProblemRoute('/problemset/problem/4/A')!,
      settings: DEFAULT_SETTINGS,
    });
    document.body.append(root, readingWidthToggle('xs'));
    const titles = (): string[] =>
      [...document.querySelectorAll<HTMLElement>('.oc-zen-toggle, .oc-reading-toggle')].map((button) => button.title);
    const withKeys = titles();
    expect(withKeys).toContain('Zen mode: only the statement (Z)');
    expect(withKeys.filter((title) => title.endsWith('Press W for narrow.'))).toHaveLength(2);
    await turnSingleKeys(false);
    expect(new Set(titles())).toEqual(new Set(['Zen mode: only the statement', 'Reading width: comfortable']));
    await turnSingleKeys(true);
    expect(titles()).toEqual(withKeys);
  });

  it('in the notice after a change of the reading width', async () => {
    await turnSingleKeys(false);
    switchReadingWidthWithNotice('narrow');
    expect(document.querySelector('.oc-reading-notice')?.textContent).toBe('Reading width: narrow');
  });

  it('in Customize Overclock, as soon as its own switch is turned', async () => {
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
    const sections = new SettingsSections(DEFAULT_SETTINGS, {
      notifications: { isGranted: () => Promise.resolve(true), request: null },
      backup: { openExport: () => undefined, openImport: () => undefined },
      onSaved: () => undefined,
    });
    document.body.append(...(await sections.moreSections()));
    const row = (label: string): HTMLElement | undefined =>
      [...document.querySelectorAll<HTMLElement>('.oc-settings__row')].find(
        (node) => node.querySelector('.oc-settings__text')?.textContent === label,
      );
    const help = (label: string): string => row(label)?.querySelector('small')?.textContent ?? '';
    expect(help('Zen mode on problem pages')).toContain('Z turns it on and off');
    expect(help('My practice page')).toContain('Press g, then r');
    row('Single-key shortcuts')?.querySelector('input')?.click();
    await vi.waitFor(() => {
      expect(help('Zen mode on problem pages')).toBe('Only the statement and a slim submit strip.');
    });
    expect(help('My practice page')).toContain('Find it with Ctrl+K.');
  });
});
