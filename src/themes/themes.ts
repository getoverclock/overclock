import { PALETTE_THEMES } from './palette-themes';
import { derivedColor, type PaletteTheme } from './theme-model';

export const DEFAULT_LIGHT_THEME = 'overclock-light';
export const DEFAULT_DARK_THEME = 'overclock-dark';

/** Theme names that older versions saved, with the theme that took their place. */
const LEGACY_THEME_IDS: Readonly<Record<string, string>> = {
  modern: DEFAULT_LIGHT_THEME,
  dark: DEFAULT_DARK_THEME,
  'serika-dark': 'lamplight',
};

/** Ids of themes the user added; settings keep them even before the user's themes are read. */
export const USER_THEME_PREFIX = 'user-';

let userThemes: readonly PaletteTheme[] = [];

/** The id of today for a theme that an older version saved under another name. */
export const themeIdOfToday = (id: string): string => LEGACY_THEME_IDS[id] ?? id;

/** Lists the user's own themes next to the built-in ones, in every lookup and picker of this page. */
export function setUserThemes(themes: readonly PaletteTheme[]): void {
  userThemes = themes;
}

/** The palette theme with this id, built in or added by the user. */
export function findPaletteTheme(id: string): PaletteTheme | undefined {
  return [...PALETTE_THEMES, ...userThemes].find((theme) => theme.id === id);
}

/** A saved theme value in today's terms: old names map to their Overclock themes, unknown ids to Classic. */
export function normalizeThemeId(id: string | undefined): string {
  const value = id ? themeIdOfToday(id) : 'classic';
  const known = ['classic', 'auto'].includes(value) || value.startsWith(USER_THEME_PREFIX);
  return known || findPaletteTheme(value) ? value : 'classic';
}

/** Like {@link normalizeThemeId} for the light or dark choice of Match system, which must be a palette theme. */
export function normalizeAutoChoice(id: string | undefined, kind: 'light' | 'dark'): string {
  const value = id ? themeIdOfToday(id) : '';
  const theme = findPaletteTheme(value);
  if (theme ? theme.kind === kind : value.startsWith(USER_THEME_PREFIX)) return value;
  return kind === 'light' ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME;
}

/** The saved theme settings the look depends on. */
export interface ThemeChoice {
  readonly theme: string;
  readonly lightTheme: string;
  readonly darkTheme: string;
}

/** What to draw for a choice: Classic or a palette theme. Match system picks by `systemDark`. */
export function resolveLook(choice: ThemeChoice, systemDark: boolean): 'classic' | PaletteTheme {
  const theme = normalizeThemeId(choice.theme);
  if (theme === 'classic') return theme;
  const id =
    theme === 'auto'
      ? normalizeAutoChoice(systemDark ? choice.darkTheme : choice.lightTheme, systemDark ? 'dark' : 'light')
      : theme;
  return findPaletteTheme(id) ?? 'classic';
}

/** The four ways the site can look: Codeforces' own look, one light theme, one dark theme, or following the system. */
export type AppearanceMode = 'classic' | 'light' | 'dark' | 'system';

const KEPT_THEME_KEY = { light: 'lightTheme', dark: 'darkTheme' } as const;

/** The appearance mode a saved choice is in: Classic and Match system by value, else the kind of the theme. */
export function appearanceMode(choice: ThemeChoice): AppearanceMode {
  const theme = normalizeThemeId(choice.theme);
  if (theme === 'classic') return 'classic';
  if (theme === 'auto') return 'system';
  return findPaletteTheme(theme)?.kind ?? 'classic';
}

/** The theme id with the check in the list of `kind`: the theme in use when the mode is that kind, else the kept one. */
export function keptThemeId(choice: ThemeChoice, kind: 'light' | 'dark'): string {
  if (appearanceMode(choice) === kind) return normalizeThemeId(choice.theme);
  return normalizeAutoChoice(choice[KEPT_THEME_KEY[kind]], kind);
}

/** Both kept themes as saved fields, so a theme in use is remembered before the mode changes. */
function keptThemes(choice: ThemeChoice): Pick<ThemeChoice, 'lightTheme' | 'darkTheme'> {
  return { lightTheme: keptThemeId(choice, 'light'), darkTheme: keptThemeId(choice, 'dark') };
}

/** The settings to save when the user picks `mode`. The kept light and dark themes never get lost. */
export function settingsForAppearanceMode(mode: AppearanceMode, choice: ThemeChoice): ThemeChoice {
  const kept = keptThemes(choice);
  const theme = { classic: 'classic', system: 'auto', light: kept.lightTheme, dark: kept.darkTheme }[mode];
  return { theme, ...kept };
}

/**
 * The settings to save when the user keeps theme `id` from a list: it becomes the kept theme of its kind, and the
 * theme in use unless the mode is Match system, which goes on following the system.
 */
export function settingsForKeptTheme(id: string, choice: ThemeChoice): ThemeChoice {
  const kind = findPaletteTheme(id)?.kind;
  if (!kind) return { theme: normalizeThemeId(choice.theme), ...keptThemes(choice) };
  const kept = { ...keptThemes(choice), [KEPT_THEME_KEY[kind]]: id };
  return { theme: appearanceMode(choice) === 'system' ? 'auto' : id, ...kept };
}

/** Themes listed right after Overclock's own, dark ones first, then light ones close to them in spirit. */
const FEATURED_THEME_IDS = [
  'lava',
  'tokyo-night',
  'github-dark',
  'dracula',
  'nord',
  'catppuccin-mocha',
  'github-light',
  'catppuccin-latte',
  'solarized-light',
  'rose-pine-dawn',
];

/** The order of every theme list: Overclock's own themes, the featured few, then the rest by name. */
export function themeListOrder(themes: readonly PaletteTheme[]): PaletteTheme[] {
  const rank = (theme: PaletteTheme): number => {
    if (theme.id.startsWith('overclock-')) return -1;
    const featured = FEATURED_THEME_IDS.indexOf(theme.id);
    return featured < 0 ? FEATURED_THEME_IDS.length : featured;
  };
  return [...themes].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'en'));
}

/** The palette themes of one kind, built in and the user's own, in the order the lists show them. */
export function themesOfKind(kind: 'light' | 'dark'): PaletteTheme[] {
  return themeListOrder([...PALETTE_THEMES, ...userThemes].filter((theme) => theme.kind === kind));
}

/**
 * CSS that gives each `.oc-swatch[data-theme]` the color roles of its own theme, so a swatch draws any theme,
 * the user's included, from the theme data with no colors in a stylesheet.
 */
export function themeSwatchStylesheet(themes: readonly PaletteTheme[]): string {
  return themes
    .map((theme) => {
      const roles = {
        '--site-bg': theme.colors.bg,
        '--site-surface': theme.colors.surface,
        '--site-surface-2': derivedColor(theme, 'surface2'),
        '--site-text': theme.colors.text,
        '--site-line': theme.colors.line,
        '--site-line-strong': derivedColor(theme, 'lineStrong'),
        '--site-accent': theme.colors.accent,
      };
      const body = Object.entries(roles)
        .map(([name, value]) => `${name}: ${value};`)
        .join(' ');
      return `.oc-swatch[data-theme='${theme.id}'] { color-scheme: ${theme.kind}; ${body} }`;
    })
    .join('\n');
}
