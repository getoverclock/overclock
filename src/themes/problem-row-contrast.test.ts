import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildColorRolesStylesheet } from '@/platforms/codeforces/themes/palette-css';

import { fromOklch, type Oklch, oklchToLinear, toOklch } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { type PaletteTheme, readableColors } from './theme-model';
import { inGamut } from './vivid';

const TEXT_FLOOR = 4.5;
const TILE_FLOOR = 3;
/** The least chroma of a fill after the gamut cut it: below this a green looks gray and a red looks brown or pink. */
const RICH = 0.15;

const tokens = readFileSync(join(import.meta.dirname, '../platforms/codeforces/themes/site-tokens.css'), 'utf8');

/** The hue of a state in a theme, held between the two ends that the token of its base color names. */
function rowHue(theme: PaletteTheme, base: 'green' | 'red'): number {
  const ends = new RegExp(`--oc-row-${base}: oklch\\([^;]*clamp\\((\\d+), h.*?, (\\d+)\\)\\);`).exec(tokens);
  if (!ends) throw new Error(`--oc-row-${base} has no ends of its hue`);
  const degrees = (toOklch(readableColors(theme)[base === 'green' ? 'ok' : 'bad'])[2] * 180) / Math.PI;
  const hue = degrees > 180 && base === 'red' ? degrees - 360 : (degrees + 360) % 360;
  return Math.min(Number(ends[2]), Math.max(Number(ends[1]), hue));
}

/** The chroma of a fill: `calc(<chroma> * var(--oc-gamut, 1))`, or the same under a cap. Any other chroma is fixed. */
function chromaIn(value: string, gamut: number): number {
  const fill = /^(?:calc\(|min\(([\d.]+), )([\d.]+) \* var\(--oc-gamut, 1\)\)$/.exec(value);
  return fill ? Math.min(Number(fill[1] ?? 1), Number(fill[2]) * gamut) : Number(value);
}

/** The color of `--oc-row-<name>` in a theme: one shade for every theme, or one for Light and one for Dark. */
function rowColor(theme: PaletteTheme, name: string, gamut: number): Oklch {
  const value = new RegExp(`--oc-row-${name}:([^;]+);`).exec(tokens)?.[1] ?? '';
  const shades = [
    ...value.matchAll(/oklch\(\s*from var\(--oc-row-(green|red)\) ([\d.]+)% ([\d.]+|(?:calc|min)\(.+?, 1\)\)) h\s*\)/g),
  ];
  const shade = shades.length === 2 && theme.kind === 'dark' ? shades[1] : shades[0];
  if (!shade) throw new Error(`--oc-row-${name} is not a shade this test knows: ${value}`);
  const [, base, lightness, chroma = ''] = shade;
  const hue = rowHue(theme, base === 'green' ? 'green' : 'red');
  const color: Oklch = [Number(lightness) / 100, chromaIn(chroma, gamut), (hue * Math.PI) / 180];
  return gamut === 1 ? toOklch(fromOklch(color)) : color;
}

function contrast(a: Oklch, b: Oklch): number {
  const [low = 0, high = 0] = [a, b]
    .map((color) => {
      const [red, green, blue] = oklchToLinear(color);
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .toSorted((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const FILLS = ['solved', 'solved-active', 'tried', 'tried-active'] as const;
const wideGamut = Number(/color-gamut: p3[^}]*--oc-gamut: ([\d.]+);/.exec(buildColorRolesStylesheet())?.[1]);

describe.each([
  ['a normal screen', 1],
  ['a wide gamut screen', wideGamut],
])('the row of a solved and of a tried problem on %s', (_, gamut) => {
  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme] as const))('%s', (_id, theme) => {
    const color = (name: string): Oklch => rowColor(theme, name, gamut);
    for (const state of ['solved', 'tried']) {
      for (const fill of [color(state), color(`${state}-active`)]) {
        expect(contrast(color(`${state}-ink`), fill)).toBeGreaterThanOrEqual(TEXT_FLOOR);
        expect(contrast(color(`${state}-ink-soft`), fill)).toBeGreaterThanOrEqual(TEXT_FLOOR);
        expect(fill[1]).toBeGreaterThanOrEqual(RICH);
      }
    }
    expect(contrast(color('solved-tile'), color('solved'))).toBeGreaterThanOrEqual(TILE_FLOOR);
    expect(contrast(color('solved-tile-ink'), color('solved-tile'))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    // Red and green look alike to some people, so the two fills also differ in lightness.
    expect(contrast(color('solved'), color('tried'))).toBeGreaterThanOrEqual(1.4);
  });
});

describe('the chroma of the fills (D256)', () => {
  const chromas = (gamut: number): number[] =>
    FILLS.flatMap((name) => {
      const value = new RegExp(`--oc-row-${name}:([^;]+);`).exec(tokens)?.[1] ?? '';
      return [...value.matchAll(/% ((?:calc|min)\(.+?, 1\)\)) h/g)].map(([, chroma = '']) => chromaIn(chroma, gamut));
    });

  it('is the one the owner approved on a normal screen', () => {
    expect(chromas(1)).toEqual([0.2, 0.2, 0.2, 0.2, 0.225, 0.21]);
  });

  it('is higher on a wide gamut screen, in every theme inside Display P3, so the hue and the lightness stay', () => {
    const normal = chromas(1);
    for (const [i, chroma] of chromas(wideGamut).entries()) expect(chroma / (normal[i] ?? 0)).toBeGreaterThan(1.15);
    for (const theme of PALETTE_THEMES)
      for (const name of FILLS)
        expect(inGamut(rowColor(theme, name, wideGamut), 'p3'), `${theme.id} ${name}`).toBe(true);
  });
});
