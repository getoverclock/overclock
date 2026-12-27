import { PALETTE_THEMES } from './palette-themes';
import {
  appearanceMode,
  keptThemeId,
  settingsForAppearanceMode,
  settingsForKeptTheme,
  themesOfKind,
  themeSwatchStylesheet,
} from './themes';

const choice = { theme: 'overclock-light', lightTheme: 'overclock-light', darkTheme: 'overclock-dark' };

describe('appearance control', () => {
  it('reads the mode: Classic and Match system by value, else the kind of the theme in use', () => {
    expect(appearanceMode({ ...choice, theme: 'classic' })).toBe('classic');
    expect(appearanceMode({ ...choice, theme: 'auto' })).toBe('system');
    expect(appearanceMode({ ...choice, theme: 'catppuccin-latte' })).toBe('light');
    expect(appearanceMode({ ...choice, theme: 'lava' })).toBe('dark');
    expect(appearanceMode({ ...choice, theme: 'modern' })).toBe('light');
    expect(appearanceMode({ ...choice, theme: 'gone' })).toBe('classic');
  });

  it('checks the theme in use in its own list and the kept theme in the other', () => {
    const tokyo = { ...choice, theme: 'tokyo-night' };
    expect(keptThemeId(tokyo, 'dark')).toBe('tokyo-night');
    expect(keptThemeId(tokyo, 'light')).toBe('overclock-light');
    expect(keptThemeId({ ...choice, theme: 'auto', darkTheme: 'lava' }, 'dark')).toBe('lava');
  });

  it('switches Light, Dark, Match system and Classic without losing a kept theme', () => {
    const dark = settingsForKeptTheme('tokyo-night', { ...choice, theme: 'overclock-dark' });
    expect(dark).toEqual({ theme: 'tokyo-night', lightTheme: 'overclock-light', darkTheme: 'tokyo-night' });
    const system = settingsForAppearanceMode('system', dark);
    expect(system).toEqual({ theme: 'auto', lightTheme: 'overclock-light', darkTheme: 'tokyo-night' });
    const classic = settingsForAppearanceMode('classic', system);
    expect(classic).toEqual({ ...system, theme: 'classic' });
    expect(settingsForAppearanceMode('dark', classic).theme).toBe('tokyo-night');
    expect(settingsForAppearanceMode('light', classic).theme).toBe('overclock-light');
  });

  it('remembers a theme in use that older versions saved without its kept field', () => {
    const old = { theme: 'lava', lightTheme: 'overclock-light', darkTheme: 'overclock-dark' };
    expect(settingsForAppearanceMode('light', old)).toEqual({ ...old, theme: 'overclock-light', darkTheme: 'lava' });
  });

  it('keeps a theme from a list: Match system stays on, any other mode takes the theme', () => {
    const auto = { ...choice, theme: 'auto' };
    expect(settingsForKeptTheme('catppuccin-latte', auto)).toEqual({ ...auto, lightTheme: 'catppuccin-latte' });
    expect(settingsForKeptTheme('lava', { ...choice, theme: 'classic' })).toEqual({
      ...choice,
      theme: 'lava',
      darkTheme: 'lava',
    });
    expect(settingsForKeptTheme('nope', choice)).toEqual(choice);
  });

  it('lists every palette theme once, by kind', () => {
    const listed = [...themesOfKind('light'), ...themesOfKind('dark')];
    expect(listed).toHaveLength(PALETTE_THEMES.length);
    expect(themesOfKind('dark').map((theme) => theme.id)).toContain('lava');
  });

  it('gives every swatch the roles of its own theme', () => {
    const css = themeSwatchStylesheet(PALETTE_THEMES);
    for (const theme of PALETTE_THEMES) expect(css).toContain(`.oc-swatch[data-theme='${theme.id}']`);
    expect(css).toMatch(/\[data-theme='lava'\] \{ color-scheme: dark; --site-bg: #[\da-f]{6};/);
  });
});
