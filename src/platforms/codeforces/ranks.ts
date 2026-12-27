import { GRAPH_RANKS, type GraphRankColor, rankAt } from '@/platforms/codeforces/rating-graph/model';
import { contrast, fromOklch, luminance, mix, mixOklab, shadeForContrast, toOklch } from '@/themes/color';
import { rankScale, type RankScaleName } from '@/themes/rank-scale';
import type { PaletteTheme } from '@/themes/theme-model';
import { findPaletteTheme } from '@/themes/themes';
import type { VividColor } from '@/themes/vivid';

/** A Codeforces rank: the lowest rating that reaches it, its official color and its title. */
export interface Rank {
  readonly minRating: number;
  readonly color: string;
  readonly title: string;
}

/** Problem ratings Codeforces uses: 800 to 3500 in steps of 100. */
export const PROBLEM_RATINGS: readonly number[] = Array.from({ length: 28 }, (_, i) => 800 + i * 100);

/** Text on a fill of the lowest rank's grey, a middle grey in every look, so the ink does not follow the theme. */
export const RANK_FILL_INK = '#000';

/** The same rank colors, lightened to stay readable on dark backgrounds. Kept equal to the
 * `--oc-rank-*` tokens in site-tokens.css. */
const DARK_RANK_COLORS: Readonly<Record<string, string>> = {
  '#808080': '#a3a3a3',
  '#008000': '#4ade80',
  '#03a89e': '#2dd4bf',
  '#0000ff': '#7c9cff',
  '#aa00aa': '#d58cff',
  '#ff8c00': '#fdaa4a',
  '#ff0000': '#ff7575',
  '#aa0000': '#ff8a8a',
};

/** The rank colors below 4.5:1 on white and on tinted rows, in the nearest darker shade of the same hue. Kept equal
 * to the `--oc-rank-*` tokens in site-tokens.css. */
const LIGHT_RANK_COLORS: Readonly<Record<string, string>> = {
  '#808080': '#696969',
  '#008000': '#007b00',
  '#03a89e': '#02766f',
  '#ff8c00': '#9e5700',
  '#ff0000': '#d60000',
  '#9aa0a6': '#6b7280',
};

const UNRATED_COLOR = '#9aa0a6';

/** Codeforces' own rank colors by `--oc-rank-*` token name. */
const RANK_TOKEN_COLORS = {
  gray: '#808080',
  green: '#008000',
  cyan: '#03a89e',
  blue: '#0000ff',
  violet: '#aa00aa',
  orange: '#ff8c00',
  red: '#ff0000',
  legendary: '#aa0000',
  unrated: UNRATED_COLOR,
} as const;

type RankToken = keyof typeof RANK_TOKEN_COLORS;

/** The `--oc-rank-*` token name of each handle color token in the rating graph's rank table. */
const RANK_TOKEN_OF_GRAPH_COLOR: Readonly<Record<GraphRankColor, RankToken>> = {
  '--rank-gray': 'gray',
  '--rank-green': 'green',
  '--rank-cyan': 'cyan',
  '--rank-blue': 'blue',
  '--rank-violet': 'violet',
  '--rank-orange': 'orange',
  '--rank-red': 'red',
  '--oc-rank-legendary': 'legendary',
};

const themeRankCache = new Map<string, Readonly<Record<RankScaleName, VividColor>>>();

/**
 * The rank colors of a palette theme: the design's rank scale at the lightness where every rank reaches 4.5:1 on
 * the theme's page and surface (`src/themes/rank-scale.ts`). `first` is the first letter of a legendary handle;
 * `legendary` and `unrated` serve Overclock's own components. The theme generator writes the same values as
 * `--oc-rank-*`.
 */
export function themeRankColors(theme: PaletteTheme): Readonly<Record<RankScaleName, VividColor>> {
  const key = `${theme.kind} ${theme.colors.bg} ${theme.colors.surface}`;
  const cached = themeRankCache.get(key);
  if (cached) return cached;
  const { colors } = rankScale(theme.kind, [theme.colors.bg, theme.colors.surface]);
  themeRankCache.set(key, colors);
  return colors;
}

/** The ranks with a display color, by `--oc-rank-display-*` token name. */
export type DisplayRank = Exclude<RankToken, 'unrated'>;

/** What large text needs (WCAG, from 24 px, or 18.66 px in bold), with a margin for rounding. */
const LARGE_TEXT_CONTRAST = 3.02;
/** The strongest tint of a rank color that Overclock draws text of the same rank on, in percent. */
export const RANK_WASH_PERCENT = 14;

/** On a dark theme 3:1 is legible and still dull, so large type reaches what small text needs, with the same margin. */
const DARK_DISPLAY_CONTRAST = 4.52;
/** More chroma than sRGB shows at any lightness: `fromOklch` lowers it to the strongest color there is. */
const FULL_CHROMA = 0.4;
/** How much of a hue's chroma a dark theme keeps at least. Below it red reads as salmon and blue as pastel. */
const KEPT_CHROMA = 0.8;

/**
 * The large color of a rank on a dark theme: the first shade of the official hue with 4.5:1, at all the chroma sRGB has.
 * Where that shade has lost over 20% of the chroma the hue had on the way, it is the most vivid one with 3:1, also on a
 * wash of itself when the 20% allow it.
 */
function darkDisplayColor(official: string, bg: string, surface: string): string {
  const [start, ownChroma, hue] = toOklch(official);
  if (ownChroma < 0.01) return shadeForContrast(official, [bg, surface], DARK_DISPLAY_CONTRAST) ?? official;
  const chroma = (color: string): number => toOklch(color)[1];
  const reaches = (color: string, minimum: number): boolean =>
    [bg, surface].every((ground) => contrast(color, ground) >= minimum);
  const shades = [official];
  for (let at = start + 0.005; at < 1 && !reaches(shades.at(-1) ?? official, DARK_DISPLAY_CONTRAST); at += 0.005)
    shades.push(fromOklch([at, FULL_CHROMA, hue]));
  const mostVivid = (colors: readonly string[]): string =>
    colors.reduce((best, color) => (chroma(color) > chroma(best) ? color : best), colors[0] ?? official);
  const target = shades.at(-1) ?? official;
  const least = KEPT_CHROMA * chroma(mostVivid(shades));
  if (chroma(target) >= least) return target;
  const large = shades.filter((color) => reaches(color, LARGE_TEXT_CONTRAST));
  const onWash = mostVivid(
    large.filter((color) => contrast(color, mixOklab(color, RANK_WASH_PERCENT, surface)) >= LARGE_TEXT_CONTRAST),
  );
  return chroma(onWash) >= least ? onWash : mostVivid(large);
}

/**
 * The rank colors for type of 24 px and up, emblems and bars, in the hue of Codeforces' own color. A light theme moves
 * that color in lightness only, as far as 3:1 needs on the page, on the surface and on a wash of the rank over the
 * surface; a dark theme follows `darkDisplayColor`. Never the `--oc-rank-*` shades of smaller text: those are lightened
 * for 13 px and look pastel at this size. The theme generator writes these as `--oc-rank-display-*`.
 */
export function displayRankColors(bg: string, surface: string): Readonly<Record<DisplayRank, string>> {
  const isDark = luminance(surface) < 0.18;
  const shade = (official: string): string => {
    if (isDark) return darkDisplayColor(official, bg, surface);
    let color = official;
    // The wash is drawn in the color itself, so a moved color moves its wash too.
    for (let attempt = 0; attempt < 8; attempt++) {
      const washes = [official, color].map((ink) => mixOklab(ink, RANK_WASH_PERCENT, surface));
      const next = shadeForContrast(color, [bg, surface, ...washes], LARGE_TEXT_CONTRAST);
      if (next === null || next === color) break;
      color = next;
    }
    return color;
  };
  return Object.fromEntries(
    Object.entries(RANK_TOKEN_COLORS)
      .filter(([token]) => token !== 'unrated')
      .map(([token, official]) => [token, shade(official)]),
  ) as Record<DisplayRank, string>;
}

/** Codeforces' band colors, equal to the `--oc-rank-<rank>-band` tokens in site-tokens.css. */
export const RANK_BAND_COLORS: Readonly<Record<string, string>> = {
  newbie: '#ced2d9',
  pupil: '#77ff77',
  specialist: '#77ddbb',
  expert: '#aaaaff',
  'candidate-master': '#ff88ff',
  master: '#ffcc88',
  'international-master': '#ffbb55',
  grandmaster: '#ff7777',
  'international-grandmaster': '#ff3333',
  'legendary-grandmaster': '#aa0000',
};

/** The Player card's glow starts with this much of the rank's color, and this much of the glow is left at its title. */
const GLOW_PERCENT = 22;
const GLOW_AT_TITLE_PERCENT = 65;

/** What the profile head draws behind the large type of one rank, and the contrast the type has there. */
export interface RankTint {
  /** The rank of the graph's table, such as `expert`. */
  readonly band: string;
  readonly color: DisplayRank;
  /** The strongest tint of the Standard card, and of the Player card's glow. */
  readonly tint: string;
  readonly glow: string;
  /** False where the tint is the plain mix the stylesheet has anyway. */
  readonly movesTint: boolean;
  readonly movesGlow: boolean;
  readonly onTint: number;
  readonly onGlow: number;
}

/**
 * The tints of the profile head in one theme. Each is the plain mix of the rank's color where the large type has 3:1 on
 * it. Elsewhere the tint yields, not the type: it keeps its hue and chroma and moves in lightness, deeper on a dark
 * theme. A weaker mix would not do, because blue has little more than 3:1 on the bare surface.
 */
export function rankTints(bg: string, surface: string): RankTint[] {
  const large = displayRankColors(bg, surface);
  const away = luminance(surface) < 0.18 ? -0.0025 : 0.0025;
  const yielding = (plain: string, contrastOn: (tint: string) => number): string => {
    const [start, chroma, hue] = toOklch(plain);
    let tint = plain;
    for (let at = start; contrastOn(tint) < LARGE_TEXT_CONTRAST && at > 0 && at < 1;) {
      at += away;
      tint = fromOklch([at, chroma, hue]);
    }
    return tint;
  };
  return GRAPH_RANKS.map(({ id, color: graphColor }) => {
    const token = RANK_TOKEN_OF_GRAPH_COLOR[graphColor];
    // The head gives a legendary grandmaster the red type of every grandmaster.
    const color = token === 'legendary' || token === 'unrated' ? 'red' : token;
    const type = large[color];
    const plainTint = mix(RANK_BAND_COLORS[id] ?? surface, RANK_WASH_PERCENT, surface);
    const plainGlow = mixOklab(type, GLOW_PERCENT, surface);
    const onTint = (tint: string): number => contrast(type, tint);
    const onGlow = (glow: string): number => contrast(type, mixOklab(glow, GLOW_AT_TITLE_PERCENT, surface));
    const [tint, glow] = [yielding(plainTint, onTint), yielding(plainGlow, onGlow)];
    return {
      band: id,
      color,
      tint,
      glow,
      movesTint: tint !== plainTint,
      movesGlow: glow !== plainGlow,
      onTint: onTint(tint),
      onGlow: onGlow(glow),
    };
  });
}

/** True when the page shows Display P3 colors: the user allows vivid colors and the screen supports them. */
function showsWideGamut(): boolean {
  return 'ocVivid' in document.documentElement.dataset && matchMedia('(color-gamut: p3)').matches;
}

/** The rank a rating falls in, from the rating graph's table, with its official color. */
export function rankOf(rating: number): Rank {
  const rank = rankAt(rating);
  return { minRating: rank.min, color: RANK_TOKEN_COLORS[RANK_TOKEN_OF_GRAPH_COLOR[rank.color]], title: rank.title };
}

/** True while a dark look without a palette theme is active. */
function isDarkUi(): boolean {
  return document.documentElement.dataset.ocMode === 'dark';
}

/** The rank color for a rating, adjusted for the active theme. A rating of 0 means unrated. */
export function rankColor(rating: number): string {
  const color = rating ? rankOf(rating).color : UNRATED_COLOR;
  const palette = findPaletteTheme(document.documentElement.dataset.ocTheme ?? '');
  if (palette) {
    const token = (Object.keys(RANK_TOKEN_COLORS) as RankToken[]).find((key) => RANK_TOKEN_COLORS[key] === color);
    const vivid = token ? themeRankColors(palette)[token] : null;
    return vivid ? (showsWideGamut() ? vivid.p3 : vivid.srgb) : color;
  }
  return (isDarkUi() ? DARK_RANK_COLORS : LIGHT_RANK_COLORS)[color] ?? color;
}
