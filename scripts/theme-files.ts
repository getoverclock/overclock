import { writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { format, resolveConfig } from 'prettier';

import { parseThemeFile, themeFileJson } from '../src/themes/theme-file';
import type { PaletteTheme } from '../src/themes/theme-model';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const LIBRARY_DIR = join(ROOT, 'src/themes/library');

/** Writes `theme` to `src/themes/library/<id>.tokens.json` after checking it as the build will. Returns the path. */
export async function writeThemeFile(theme: PaletteTheme): Promise<string> {
  const path = join(LIBRARY_DIR, `${theme.id}.tokens.json`);
  const json = themeFileJson(theme, './theme.schema.json');
  parseThemeFile(json, relative(ROOT, path));
  const config = await resolveConfig(path);
  writeFileSync(path, await format(JSON.stringify(json), { ...config, parser: 'json' }));
  return relative(ROOT, path);
}
