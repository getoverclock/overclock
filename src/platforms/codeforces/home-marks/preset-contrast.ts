import { themeRankColors } from '@/platforms/codeforces/ranks';
import { contrast, fromLinear, mixOklab, oklchToLinear, parseHex, type Rgb, toHex, toOklch } from '@/themes/color';
import { accentTextColor, type PaletteTheme, readableColors } from '@/themes/theme-model';

import { RANK_OF_LETTER, WARM_SHARES } from './paint';

const MIN_CONTRAST = 4.5;
/** Keeps a ratio above the minimum after the browser rounds. */
const ROUNDING_MARGIN = 0.02;
/** The shares of text ink a theme may add to a preset, in percent. More would leave nothing of its colours. */
const INK_SHARES = [0, 10, 20, 30, 40, 50] as const;
/** The share that says no smaller one helps: the mark is plain and the picker does not offer the preset. */
export const LEFT_OUT = 100;

function over(color: string, alpha: number, ground: string): string {
  const [top, under] = [parseHex(color), parseHex(ground)];
  return toHex(top.map((value, index) => value * alpha + (under[index] ?? 0) * (1 - alpha)) as unknown as Rgb);
}

/**
 * The colour behind the mark for each background that a top bar style (`skin/bars/`) gives the bar, by its role.
 * `--site-bar` is translucent, so it stands over the page; its mixes are those of `themes/palette-css.ts`.
 */
export function barSurfaces(theme: PaletteTheme): Readonly<Record<string, string>> {
  const { bg, surface, text } = theme.colors;
  return {
    '--site-bar': theme.kind === 'light' ? over(mixOklab(text, 7, surface), 0.88, bg) : over(surface, 0.8, bg),
    '--site-bg': bg,
  };
}

/** The same result as CSS `color-mix(in oklch, <a>, <b> <percent>%)`, the shorter way around the hues. */
function mixOklch(a: string, b: string, percent: number): string {
  const [from, to] = [toOklch(a), toOklch(b)];
  const share = percent / 100;
  const turn = ((((to[2] - from[2] + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const mixed = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + turn * share];
  return toHex(oklchToLinear(mixed as unknown as Rgb).map(fromLinear) as unknown as Rgb);
}

/** The colours of Ranks and of Sunset in a theme, before any text ink. */
export function presetStops(theme: PaletteTheme): Readonly<Record<'rank' | 'warm', readonly string[]>> {
  const ranks = themeRankColors(theme);
  const { warn } = readableColors(theme);
  return {
    rank: RANK_OF_LETTER.map((rank) => ranks[rank].srgb),
    warm: WARM_SHARES.map((share) => mixOklch(accentTextColor(theme), warn, share)),
  };
}

/** The smallest share of text ink with which every colour of a preset has 4.5:1 on every bar, or `LEFT_OUT`. */
export function inkForPreset(theme: PaletteTheme, preset: 'rank' | 'warm'): number {
  const stops = presetStops(theme)[preset];
  const surfaces = Object.values(barSurfaces(theme));
  const reads = (share: number): boolean =>
    stops.every((stop) => {
      const color = mixOklab(theme.colors.text, share, stop);
      return surfaces.every((surface) => contrast(color, surface) >= MIN_CONTRAST + ROUNDING_MARGIN);
    });
  return INK_SHARES.find(reads) ?? LEFT_OUT;
}
