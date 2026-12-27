import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';
import { getSettings, saveSettings } from '@/settings/settings';

import { startThemeController } from './theme-controller';
import { findPaletteTheme, setUserThemes, themesOfKind } from './themes';
import { addUserTheme, getUserThemes, removeUserTheme } from './user-themes';

const nordFile = readFileSync(join(import.meta.dirname, 'library/nord.tokens.json'), 'utf8');
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const userStyle = (): string => document.querySelector('#oc-user-themes')?.textContent ?? '';

describe('user themes', () => {
  beforeAll(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation(() => undefined);
    localStorage.clear();
    startThemeController(buildPaletteStylesheet);
  });

  afterAll(() => {
    setUserThemes([]);
  });

  it('rejects a file that is not JSON or fails the theme checks, naming the file and the token', async () => {
    await expect(addUserTheme('{', 'mine.tokens.json')).rejects.toThrow(/^mine\.tokens\.json is not valid theme JSON/);
    await expect(addUserTheme('{not json', 'The pasted text')).rejects.toThrow(
      /^The pasted text is not valid theme JSON: Expected property name or '}' at line 1 column 2$/,
    );
    await expect(addUserTheme('abc', 'The pasted text')).rejects.toThrow(
      /^The pasted text is not valid theme JSON: Unexpected token 'a'$/,
    );
    const broken = JSON.parse(nordFile) as { base: Record<string, unknown> };
    delete broken.base.accent;
    await expect(addUserTheme(JSON.stringify(broken), 'mine.tokens.json')).rejects.toThrow(
      'mine.tokens.json: base.accent: missing',
    );
    expect(await getUserThemes()).toEqual([]);
  });

  it('saves a valid file under a user- id, derives its roles with the build engine and applies it', async () => {
    const theme = await addUserTheme(nordFile, 'nord.tokens.json');
    expect(theme.id).toBe('user-nord');
    expect((await getUserThemes()).map((t) => t.id)).toEqual(['user-nord']);
    await saveSettings({ theme: 'user-nord' });
    await settle();
    expect(findPaletteTheme('user-nord')?.name).toBe('Nord');
    expect(themesOfKind('dark').filter((theme) => theme.id === 'user-nord')).toHaveLength(1);
    expect(document.documentElement.dataset.ocTheme).toBe('user-nord');
    const builtIn = buildPaletteStylesheet([findPaletteTheme('nord') ?? theme])
      .split('\n')
      .slice(2)
      .join('\n');
    expect(userStyle()).toContain(builtIn.replaceAll("'nord'", "'user-nord'").replace(/^.*\n/, ''));
  });

  it('keeps a saved user theme id before the user themes are read, and drops the theme on removal', async () => {
    setUserThemes([]);
    expect((await getSettings()).theme).toBe('user-nord');
    await removeUserTheme('user-nord');
    await settle();
    expect(findPaletteTheme('user-nord')).toBeUndefined();
    expect(document.documentElement.dataset.ocTheme).toBeUndefined();
    expect(userStyle()).not.toContain('user-nord');
  });
});
