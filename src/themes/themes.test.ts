import { contrast } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { type PaletteTheme, readableColors, textBackgrounds } from './theme-model';
import { normalizeAutoChoice, normalizeThemeId, resolveLook, themeListOrder, themesOfKind } from './themes';

const HEX = /^#[0-9a-f]{6}$/;

describe('theme registry', () => {
  it('has at least 20 themes beyond the two Overclock themes, in both kinds', () => {
    expect(PALETTE_THEMES.filter((t) => !t.id.startsWith('overclock-')).length).toBeGreaterThanOrEqual(20);
    expect(PALETTE_THEMES.some((t) => t.kind === 'light')).toBe(true);
    expect(PALETTE_THEMES.some((t) => t.kind === 'dark')).toBe(true);
  });

  it('gives every theme a unique kebab-case id, a name, credits and only six-digit hex colors', () => {
    expect(new Set(PALETTE_THEMES.map((t) => t.id)).size).toBe(PALETTE_THEMES.length);
    for (const theme of PALETTE_THEMES) {
      expect(theme.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(['classic', 'auto', 'modern', 'dark']).not.toContain(theme.id);
      expect(theme.name && theme.author && theme.license).toBeTruthy();
      expect(theme.source).toMatch(theme.author === 'Overclock' ? /^part of Overclock$/ : /^https:\/\//);
      for (const [role, value] of Object.entries({ ...theme.colors, ...theme.overrides }))
        expect([theme.id, role, value]).toEqual([theme.id, role, expect.stringMatching(HEX)]);
    }
  });

  it('keeps each kind honest: dark themes have dark backgrounds and light themes light ones', () => {
    for (const theme of PALETTE_THEMES) {
      const textIsLighter = contrast(theme.colors.text, '#000000') > contrast(theme.colors.bg, '#000000');
      expect([theme.id, textIsLighter]).toEqual([theme.id, theme.kind === 'dark']);
    }
  });
});

describe('contrast rules', () => {
  it.each(PALETTE_THEMES.map((t) => [t.id, t] as const))(
    '%s: text, link, status and syntax colors are readable',
    (_, theme) => {
      const readable = readableColors(theme);
      for (const role of ['link', 'ok', 'bad', 'warn'] as const)
        for (const bg of textBackgrounds(theme)) expect(contrast(readable[role], bg)).toBeGreaterThanOrEqual(4.5);
      for (const role of ['text', 'text2', 'text3'] as const)
        expect(contrast(theme.colors[role], theme.colors.surface)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('fails with the theme and the color when text misses 4.5:1', () => {
    const base: PaletteTheme | undefined = PALETTE_THEMES[0];
    if (!base) throw new Error('empty registry');
    const broken = { ...base, id: 'broken', colors: { ...base.colors, text3: base.colors.bg } };
    expect(() => readableColors(broken)).toThrow(/Theme "broken" misses 4.5:1 text contrast: text3/);
  });
});

describe('theme choice', () => {
  it('maps the names older versions saved, and unknown ids to Classic', () => {
    expect(normalizeThemeId('modern')).toBe('overclock-light');
    expect(normalizeThemeId('dark')).toBe('overclock-dark');
    expect(normalizeThemeId('serika-dark')).toBe('lamplight');
    expect(normalizeAutoChoice('serika-dark', 'dark')).toBe('lamplight');
    expect(normalizeThemeId('lava')).toBe('lava');
    expect(normalizeThemeId('nope')).toBe('classic');
    expect(normalizeThemeId(undefined)).toBe('classic');
    expect(normalizeAutoChoice('overclock-dark', 'light')).toBe('overclock-light');
  });

  it('resolves Match system to the chosen light or dark theme', () => {
    const choice = { theme: 'auto', lightTheme: 'overclock-light', darkTheme: 'overclock-dark' };
    expect(resolveLook(choice, false)).toMatchObject({ id: 'overclock-light' });
    expect(resolveLook(choice, true)).toMatchObject({ id: 'overclock-dark' });
    expect(resolveLook({ ...choice, theme: 'lava' }, false)).toMatchObject({ id: 'lava', kind: 'dark' });
    expect(resolveLook({ ...choice, darkTheme: 'lava' }, true)).toMatchObject({ id: 'lava' });
    expect(resolveLook({ ...choice, theme: 'serika-dark' }, false)).toMatchObject({ id: 'lamplight' });
    expect(resolveLook({ ...choice, darkTheme: 'serika-dark' }, true)).toMatchObject({ id: 'lamplight' });
    expect(resolveLook({ ...choice, theme: 'modern' }, true)).toMatchObject({ id: 'overclock-light' });
  });

  it('lists Overclock first, then the featured themes, then the rest by name', () => {
    const dark = themesOfKind('dark').map((t) => t.id);
    expect(dark.slice(0, 7)).toEqual([
      'overclock-dark',
      'lava',
      'tokyo-night',
      'github-dark',
      'dracula',
      'nord',
      'catppuccin-mocha',
    ]);
    const rest = themesOfKind('dark')
      .slice(7)
      .map((t) => t.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, 'en')));
    expect(
      themesOfKind('light')
        .map((t) => t.id)
        .slice(0, 3),
    ).toEqual(['overclock-light', 'github-light', 'catppuccin-latte']);
    expect(themeListOrder(PALETTE_THEMES)).toHaveLength(PALETTE_THEMES.length);
  });
});
