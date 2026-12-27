import { initialThemeRow, themeItems, themeQuery } from './theme-picker';

const settings = { theme: 'nord', lightTheme: 'github-light', darkTheme: 'tokyo-night' };

describe('theme picker', () => {
  it('reads theme queries from the top level and from command mode', () => {
    expect(themeQuery('theme')).toBe('');
    expect(themeQuery('theme Tokyo')).toBe('tokyo');
    expect(themeQuery('> themes nord')).toBe('nord');
    expect(themeQuery('> appearance')).toBe('');
    expect(themeQuery('1915F')).toBeNull();
    expect(themeQuery('themex')).toBeNull();
  });

  it('finds themes by every typed word, grouped by kind', () => {
    const titles = themeItems('tokyo', settings, () => undefined).map((i) => i.title);
    expect(titles).toEqual(['Tokyo Night', 'Tokyo Night Storm']);
    expect(themeItems('dark gruv', settings, () => undefined).map((i) => [i.kind, i.title])).toEqual([
      ['Dark', 'Gruvbox Dark'],
    ]);
  });

  it('lists light themes, dark themes, then the two modes, and opens at the kept theme', () => {
    const items = themeItems('', settings, () => undefined);
    expect([...new Set(items.map((i) => i.kind))]).toEqual(['Light', 'Dark', 'Mode']);
    expect(items.slice(-2).map((i) => [i.title, i.modeIcon])).toEqual([
      ['Match system', 'system'],
      ['Classic', 'classic'],
    ]);
    expect(items.filter((i) => i.kept).map((i) => i.themeId)).toEqual(['nord']);
    expect(items.find((i) => i.themeId === 'github-light')?.sub).toBe('');
    expect(items.find((i) => i.themeId === 'auto')?.sub).toBe('GitHub Light or Nord, as the system is');
    expect(items.find((i) => i.themeId === 'classic')?.sub).toBe('Codeforces keeps its own look');
    expect(items.every((i) => (i.swatch ? !i.modeIcon : i.kind === 'Mode'))).toBe(true);
    expect(items.find((i) => i.themeId === 'nord')?.preview?.key).toBe('theme:nord');
    expect(initialThemeRow(items, '', 'nord')).toBe(items.findIndex((i) => i.themeId === 'nord'));
    expect(initialThemeRow(items, 'tok', 'nord')).toBe(0);
  });

  it('checks Match system and its two themes while Match system is kept', () => {
    const items = themeItems('', { ...settings, theme: 'auto' }, () => undefined);
    expect(items.filter((i) => i.kept).map((i) => i.themeId)).toEqual(['github-light', 'tokyo-night', 'auto']);
    expect(items.find((i) => i.themeId === 'github-light')?.sub).toBe('System light');
    expect(items.find((i) => i.themeId === 'tokyo-night')?.sub).toBe('System dark');
  });

  it('keeps Match system on when a theme is picked, and says which theme changed', () => {
    const choose = vi.fn();
    const auto = { ...settings, theme: 'auto' };
    themeItems('dracula', auto, choose)[0]?.run?.();
    expect(choose).toHaveBeenLastCalledWith(
      { theme: 'auto', lightTheme: 'github-light', darkTheme: 'dracula' },
      'Dark theme: Dracula (Match system stays on)',
    );
    themeItems('latte', auto, choose)[0]?.run?.();
    expect(choose).toHaveBeenLastCalledWith(
      { theme: 'auto', lightTheme: 'catppuccin-latte', darkTheme: 'tokyo-night' },
      'Light theme: Catppuccin Latte (Match system stays on)',
    );
  });

  it('uses a picked theme at once outside Match system, and a mode row keeps both themes', () => {
    const choose = vi.fn();
    themeItems('dracula', settings, choose)[0]?.run?.();
    expect(choose).toHaveBeenLastCalledWith(
      { theme: 'dracula', lightTheme: 'github-light', darkTheme: 'dracula' },
      'Theme: Dracula',
    );
    themeItems('match', settings, choose)[0]?.run?.();
    expect(choose).toHaveBeenLastCalledWith(
      { theme: 'auto', lightTheme: 'github-light', darkTheme: 'nord' },
      'Theme: Match system',
    );
  });
});
