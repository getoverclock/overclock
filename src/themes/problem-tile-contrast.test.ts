import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { contrast, mixOklab } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { derivedColor, type PaletteTheme, readableColors } from './theme-model';

const TEXT_FLOOR = 4.5;
const RING_FLOOR = 3;

const defaults = readFileSync(
  join(import.meta.dirname, '../platforms/codeforces/skin/systems/_defaults-data.css'),
  'utf8',
);

/** The value in `theme` of the role that a tile token names, so another role in the token is judged too. */
function tokenColor(theme: PaletteTheme, token: string): string {
  const role = new RegExp(`--oc-problem-${token}: var\\(--site-([\\w-]+)\\);`).exec(defaults)?.[1];
  const readable = readableColors(theme);
  const roles: Readonly<Record<string, string>> = {
    text: theme.colors.text,
    'text-3': theme.colors.text3,
    surface: theme.colors.surface,
    hover: derivedColor(theme, 'hover'),
    ok: readable.ok,
    warn: readable.warn,
  };
  const color = roles[role ?? ''];
  if (!color) throw new Error(`--oc-problem-${token} is not a role this test knows: ${String(role)}`);
  return color;
}

describe('the contrast of problem tiles', () => {
  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme] as const))('%s', (_, theme) => {
    const color = (token: string): string => tokenColor(theme, token);
    const { text, surface } = theme.colors;
    expect(contrast(color('tile-on-solved'), color('tile-solved'))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(contrast(color('tile-color'), color('tile-background'))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    // The soft fill lies over the tint of a focused row too.
    const focusedRow = mixOklab(text, 8, surface);
    expect(contrast(color('tile-color'), mixOklab(text, 6, focusedRow))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(contrast(color('number-color'), surface)).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(contrast(color('tile-tried'), surface)).toBeGreaterThanOrEqual(RING_FLOOR);
    expect(contrast(color('tile-unsent'), surface)).toBeGreaterThanOrEqual(RING_FLOOR);
  });
});
