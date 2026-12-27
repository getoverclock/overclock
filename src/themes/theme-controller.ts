import { browser } from 'wxt/browser';

import { flagsOnPage } from '@/core/availability/page-start';
import { SKIN_FLAG } from '@/core/availability/remote-flags';
import { getSettings, onSettingsChanged, type Settings, switchedOffParts } from '@/settings/settings';

import { startLookChange } from './look-change';
import { parseThemeFile, themeFileJson } from './theme-file';
import type { PaletteTheme } from './theme-model';
import { resolveLook, setUserThemes, type ThemeChoice, USER_THEME_PREFIX } from './themes';
import { getUserThemes, onUserThemesChanged } from './user-themes';

/** The site's own `localStorage` keeps the last theme so it applies before extension storage answers. */
const THEME_CACHE_KEY = 'oc-theme';
/** The light and dark choices of Match system, as `<light id> <dark id>`. */
const AUTO_CACHE_KEY = 'oc-theme-auto';
/** The user's own themes, so a page that uses one draws it before extension storage answers. */
const USER_THEMES_CACHE_KEY = 'oc-user-themes';
const darkQuery = (): MediaQueryList => matchMedia('(prefers-color-scheme: dark)');

let saved: ThemeChoice | null = null;
let preview: string | null = null;

/**
 * Sets the theme on `<html>`: `data-oc-theme` with the palette theme id, `data-oc-mode` (`light` or `dark`) and the
 * `oc-ui-dark` class for every dark look, `oc-skin`
 * for every look except Classic.
 */
function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  const look = resolveLook(choice, darkQuery().matches);
  const palette = typeof look === 'string' ? null : look;
  const dark = palette?.kind === 'dark';
  const { ocMode: drawnMode, ocTheme: drawnTheme } = root.dataset;
  // The first look of a page replaces nothing, so a normal load has no change.
  if (drawnMode !== undefined && drawnTheme !== palette?.id) startLookChange();
  root.classList.toggle('oc-ui-dark', dark);
  root.dataset.ocMode = dark ? 'dark' : 'light';
  root.classList.toggle('oc-skin', look !== 'classic');
  if (palette) root.dataset.ocTheme = palette.id;
  else delete root.dataset.ocTheme;
}

/** Development builds only: a tab's `sessionStorage` can pin any theme id, so audits of several themes can run at once. */
function readDevThemeOverride(): string | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned = new URLSearchParams(location.search).get('oc-theme');
    if (pinned) sessionStorage.setItem('oc-dev-theme', pinned);
    return sessionStorage.getItem('oc-dev-theme');
  } catch {
    return null;
  }
}

function readCachedChoice(): ThemeChoice | null {
  try {
    const theme = localStorage.getItem(THEME_CACHE_KEY);
    const [lightTheme = '', darkTheme = ''] = (localStorage.getItem(AUTO_CACHE_KEY) ?? '').split(' ');
    return theme ? { theme, lightTheme, darkTheme } : null;
  } catch {
    return null;
  }
}

/** True while a remote flag keeps every page in Classic. */
const isLookSwitchedOff = (): boolean => flagsOnPage().has(SKIN_FLAG);

/** The choice to draw now: a palette preview first, then the development pin, then the saved settings. */
function current(choice: ThemeChoice): ThemeChoice {
  if (isLookSwitchedOff()) return { ...choice, theme: 'classic' };
  const theme = preview ?? readDevThemeOverride();
  return theme ? { ...choice, theme } : choice;
}

function applySettings(settings: Settings): void {
  const root = document.documentElement;
  if (saved && root.hasAttribute('data-oc-vivid') !== settings.vividColors) startLookChange();
  saved = { theme: settings.theme, lightTheme: settings.lightTheme, darkTheme: settings.darkTheme };
  applyTheme(current(saved));
  root.classList.toggle('oc-clean', settings.cleanMode);
  root.classList.toggle('oc-aside-all', settings.asideBlocks === 'all');
  root.toggleAttribute('data-oc-vivid', settings.vividColors);
  // The copy keeps the saved theme, for the first paint after the flag is lifted.
  if (switchedOffParts().has(SKIN_FLAG)) return;
  try {
    localStorage.setItem(THEME_CACHE_KEY, settings.theme);
    localStorage.setItem(AUTO_CACHE_KEY, `${settings.lightTheme} ${settings.darkTheme}`);
  } catch {
    // The site may block storage; the theme then applies a moment later from extension storage.
  }
}

/**
 * Shows theme `id` on the page without saving it, for live previews in pickers. `null` ends the preview and
 * shows the saved theme again.
 */
export function previewTheme(id: string | null): void {
  preview = id;
  const base = saved ?? readCachedChoice();
  if (base) applyTheme(current(base));
}

/** The port the extension popup opens to a tab while it previews themes; the tab shows the saved theme on disconnect. */
export const THEME_PREVIEW_PORT = 'oc-theme-preview';

/** One preview step over {@link THEME_PREVIEW_PORT}: a theme id, or null to show the saved theme. */
export interface ThemePreviewMessage {
  readonly id: string | null;
}

/**
 * The user themes in the page storage copy. Page scripts can write that storage too, so each entry goes through the
 * theme file checks and an entry that fails them is dropped.
 */
function readCheckedCachedUserThemes(): PaletteTheme[] {
  const cached: unknown = JSON.parse(localStorage.getItem(USER_THEMES_CACHE_KEY) ?? '[]');
  if (!Array.isArray(cached)) return [];
  return cached.flatMap((entry: unknown) => {
    try {
      const theme = parseThemeFile(entry, USER_THEMES_CACHE_KEY);
      return theme.id.startsWith(USER_THEME_PREFIX) ? [theme] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Applies the saved theme as early as possible and keeps it in sync with settings and the system theme. The user's
 * own themes are drawn by `stylesheetFor` in a style element of their own: first from the page storage copy, then
 * from extension storage once it answers.
 */
export function startThemeController(stylesheetFor: (themes: readonly PaletteTheme[]) => string): void {
  const style = document.createElement('style');
  style.id = 'oc-user-themes';
  const drawUserThemes = (themes: readonly PaletteTheme[]): void => {
    setUserThemes(themes);
    const css = stylesheetFor(themes);
    if (style.isConnected && style.textContent !== css) startLookChange();
    style.textContent = css;
    if (!style.isConnected) document.documentElement.append(style);
  };
  try {
    const cached = readCheckedCachedUserThemes();
    if (cached.length) drawUserThemes(cached);
  } catch {
    setUserThemes([]);
  }
  applyTheme(current(readCachedChoice() ?? { theme: 'classic', lightTheme: '', darkTheme: '' }));
  void getSettings()
    .then(applySettings)
    .catch(() => undefined);
  onSettingsChanged(applySettings);
  darkQuery().addEventListener('change', () => {
    if (saved) applyTheme(current(saved));
  });
  const showUserThemes = (themes: readonly PaletteTheme[]): void => {
    drawUserThemes(themes);
    try {
      localStorage.setItem(USER_THEMES_CACHE_KEY, JSON.stringify(themes.map((theme) => themeFileJson(theme, ''))));
    } catch {
      // The site may block storage; a user theme then applies a moment later from extension storage.
    }
    const base = saved ?? readCachedChoice();
    if (base) applyTheme(current(base));
  };
  void getUserThemes()
    .then(showUserThemes)
    .catch(() => undefined);
  onUserThemesChanged(showUserThemes);
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== THEME_PREVIEW_PORT) return;
    port.onMessage.addListener((message: ThemePreviewMessage) => {
      previewTheme(message.id);
    });
    port.onDisconnect.addListener(() => {
      previewTheme(null);
    });
  });
}
