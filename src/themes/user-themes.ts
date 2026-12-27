/**
 * Themes a user adds from a `.tokens.json` file: checked by the same parser as the built-in library, kept in
 * `storage.local` as the file's JSON, and drawn by the same engine. Ids get a `user-` prefix so they never clash
 * with a built-in theme and so saved settings keep them before this storage is read.
 */
import { browser } from 'wxt/browser';

import { OutsideTextError } from '@/core/features/error-log';

import { parseThemeFile, THEME_EXTENSION_KEY } from './theme-file';
import type { PaletteTheme } from './theme-model';
import { USER_THEME_PREFIX } from './themes';

export const USER_THEMES_KEY = 'userThemes';
export const MAX_USER_THEMES = 20;
const MAX_FILE_BYTES = 64 * 1024;

type StoredFiles = Readonly<Record<string, unknown>>;

async function storedFiles(): Promise<StoredFiles> {
  const stored = await browser.storage.local.get<Record<string, StoredFiles | undefined>>(USER_THEMES_KEY);
  return stored[USER_THEMES_KEY] ?? {};
}

function themesIn(files: StoredFiles): PaletteTheme[] {
  return Object.entries(files).flatMap(([id, json]) => {
    try {
      return [parseThemeFile(json, id)];
    } catch {
      return [];
    }
  });
}

/** The user's themes, in the order they were added. A stored file that no longer passes the checks is skipped. */
export async function getUserThemes(): Promise<PaletteTheme[]> {
  return themesIn(await storedFiles());
}

/**
 * Checks the text of a theme file named `file` and saves it, replacing a user theme with the same id. Returns the
 * theme as saved. Throws with every problem, each naming the file and the token.
 */
export async function addUserTheme(text: string, file: string): Promise<PaletteTheme> {
  if (text.length > MAX_FILE_BYTES) throw new OutsideTextError(`${file}: larger than ${MAX_FILE_BYTES / 1024} KB`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    const reason = (error as Error).message
      .replace(/, ".*" is not valid JSON$/s, '')
      .replace(/ in JSON at position \d+(?: \((line \d+ column \d+)\))?/, (_, at?: string) => (at ? ` at ${at}` : ''));
    throw new OutsideTextError(`${file} is not valid theme JSON: ${reason}`, { cause: error });
  }
  const theme = parseThemeFile(json, file);
  const id = theme.id.startsWith(USER_THEME_PREFIX) ? theme.id : `${USER_THEME_PREFIX}${theme.id}`;
  const files = await storedFiles();
  if (!(id in files) && Object.keys(files).length >= MAX_USER_THEMES)
    throw new OutsideTextError(`${file}: at most ${MAX_USER_THEMES} themes can be added; remove one first`);
  const extensions = (json as { $extensions: Record<string, object> }).$extensions;
  const saved = {
    ...(json as object),
    $extensions: { ...extensions, [THEME_EXTENSION_KEY]: { ...extensions[THEME_EXTENSION_KEY], id } },
  };
  await browser.storage.local.set({ [USER_THEMES_KEY]: { ...files, [id]: saved } });
  return { ...theme, id };
}

/** Whether a theme file stored under `id` passes the checks {@link addUserTheme} made before it saved the file. */
export function isSavedUserThemeValid(id: string, json: unknown): boolean {
  if (!id.startsWith(USER_THEME_PREFIX) || JSON.stringify(json).length > MAX_FILE_BYTES) return false;
  try {
    return parseThemeFile(json, id).id === id;
  } catch {
    return false;
  }
}

/** Removes the user theme with this id. */
export async function removeUserTheme(id: string): Promise<void> {
  const files = await storedFiles();
  await browser.storage.local.set({
    [USER_THEMES_KEY]: Object.fromEntries(Object.entries(files).filter(([key]) => key !== id)),
  });
}

/** Calls `listener` with the user's themes whenever they change, in any tab. */
export function onUserThemesChanged(listener: (themes: PaletteTheme[]) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[USER_THEMES_KEY];
    if (area === 'local' && change) listener(themesIn((change.newValue as StoredFiles | undefined) ?? {}));
  });
}
