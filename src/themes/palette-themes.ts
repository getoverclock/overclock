import parsedThemes from './library/themes.generated.json' with { type: 'json' };
import type { PaletteTheme } from './theme-model';

/**
 * Every built-in palette theme, parsed, checked and ordered by `pnpm generate:themes` at build time, so a page does
 * not parse 33 theme files and check their contrast on every load.
 */
export const PALETTE_THEMES: readonly PaletteTheme[] = parsedThemes as PaletteTheme[];
