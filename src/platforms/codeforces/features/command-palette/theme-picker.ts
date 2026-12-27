import { previewTheme } from '@/themes/theme-controller';
import {
  type AppearanceMode,
  appearanceMode,
  findPaletteTheme,
  keptThemeId,
  settingsForAppearanceMode,
  settingsForKeptTheme,
  type ThemeChoice,
  themesOfKind,
} from '@/themes/themes';

import type { PaletteItem } from './palette-list';

/** One row of the theme list: a palette theme, or a mode that is not a theme (Match system, Classic). */
interface ThemeRow {
  readonly id: string;
  readonly name: string;
  readonly group: 'Light' | 'Dark' | 'Mode';
}

const MODE_ROWS: readonly ThemeRow[] = [
  { id: 'auto', name: 'Match system', group: 'Mode' },
  { id: 'classic', name: 'Classic', group: 'Mode' },
];

/** The filter text of a theme query such as `theme`, `themes tokyo` or `> appearance nord`, or null for other queries. */
export function themeQuery(query: string): string | null {
  const match = /^>?\s*(?:themes?|appearance)(?:\s+(.*))?$/i.exec(query.trim());
  return match ? (match[1] ?? '').trim().toLowerCase() : null;
}

/** True when every word of `filter` is in the theme's name, id or group, so "dark gruv" finds Gruvbox Dark. */
function rowMatches(row: ThemeRow, filter: string): boolean {
  const text = `${row.name} ${row.id} ${row.group}`.toLowerCase();
  return filter.split(/\s+/).every((word) => text.includes(word));
}

/** What a pick changed. While Match system stays on, a theme only becomes its light or its dark theme. */
function keptMessage(row: ThemeRow, next: ThemeChoice): string {
  return row.group !== 'Mode' && next.theme === 'auto'
    ? `${row.group} theme: ${row.name} (Match system stays on)`
    : `Theme: ${row.name}`;
}

/**
 * The theme rows for `filter`: the light themes, the dark themes, then the two modes that are not a theme (Match
 * system and Classic). The kept choice shows a check; while Match system is kept, so do its two themes. `choose`
 * gets the settings to save and the message for the user. A pick follows `settingsForKeptTheme`, as in the popup and
 * on the theme cards, so it never turns Match system off.
 */
export function themeItems(
  filter: string,
  choice: ThemeChoice,
  choose: (next: ThemeChoice, message: string) => void,
): PaletteItem[] {
  const mode = appearanceMode(choice);
  const systemLight = keptThemeId(choice, 'light');
  const systemDark = keptThemeId(choice, 'dark');
  const themeRows = (kind: 'light' | 'dark', group: ThemeRow['group']): ThemeRow[] =>
    themesOfKind(kind).map((theme) => ({ id: theme.id, name: theme.name, group }));
  return [...themeRows('light', 'Light'), ...themeRows('dark', 'Dark'), ...MODE_ROWS]
    .filter((row) => !filter || rowMatches(row, filter))
    .map((row): PaletteItem => {
      const colors = findPaletteTheme(row.id)?.colors;
      const isSystemLight = row.id === systemLight;
      const isSystemDark = row.id === systemDark;
      const rowMode: AppearanceMode | null = row.id === 'auto' ? 'system' : row.id === 'classic' ? 'classic' : null;
      const kept = rowMode
        ? rowMode === mode
        : row.id === choice.theme || (mode === 'system' && (isSystemLight || isSystemDark));
      return {
        kind: row.group,
        title: row.name,
        sub:
          row.id === 'auto'
            ? `${findPaletteTheme(systemLight)?.name ?? ''} or ${findPaletteTheme(systemDark)?.name ?? ''}, as the system is`
            : row.id === 'classic'
              ? 'Codeforces keeps its own look'
              : mode === 'system' && isSystemLight
                ? 'System light'
                : mode === 'system' && isSystemDark
                  ? 'System dark'
                  : '',
        kept,
        ...(colors
          ? {
              swatch: {
                bg: colors.bg,
                text: colors.text,
                accent: colors.accent,
                surface: colors.surface,
                line: colors.line,
              },
            }
          : { modeIcon: row.id === 'auto' ? ('system' as const) : ('classic' as const) }),
        themeId: row.id,
        preview: {
          key: `theme:${row.id}`,
          apply: () => {
            previewTheme(row.id);
          },
          restore: () => {
            previewTheme(null);
          },
        },
        run: () => {
          const next = rowMode ? settingsForAppearanceMode(rowMode, choice) : settingsForKeptTheme(row.id, choice);
          choose(next, keptMessage(row, next));
        },
      };
    });
}

/** The row to select first in a theme list: the current theme when nothing is typed, else the best match. */
export function initialThemeRow(items: readonly PaletteItem[], filter: string, current: string): number {
  if (filter) return 0;
  return Math.max(
    0,
    items.findIndex((item) => item.themeId === current),
  );
}
