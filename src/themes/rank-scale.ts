/**
 * The rank scale: Codeforces' rank colors as one tuned set per theme. The reference values are the design's own,
 * chosen for its light and dark page (hue within 12 degrees of the Codeforces original, 4.5:1 or more, neighbours in
 * rank order clearly apart, one visual weight). A theme gets the reference at the lightness its backgrounds need.
 */
import type { Oklch } from './color';
import { type Gamut, inGamut, oklchContrast, toVividColor, type VividColor } from './vivid';

/** The ranks in rank order. Neighbours in this order must stay apart. */
export const RANK_ORDER = ['gray', 'green', 'cyan', 'blue', 'violet', 'orange', 'red'] as const;

/**
 * Every member of a theme's scale: the ranks, `first` (the first letter of a legendary handle), and two colors
 * only Overclock's own components use: `legendary` (the red hue, further from the background) and `unrated`.
 */
export type RankScaleName = (typeof RANK_ORDER)[number] | 'first' | 'legendary' | 'unrated';

/** One reference color: OKLCH lightness, chroma on sRGB screens, chroma on Display P3 screens, hue in degrees. */
type Reference = readonly [lightness: number, chroma: number, wideChroma: number, hue: number];

const REFERENCE: Readonly<
  Record<'light' | 'dark', Readonly<Record<(typeof RANK_ORDER)[number] | 'first', Reference>>>
> = {
  light: {
    gray: [0.47, 0.012, 0.012, 85],
    green: [0.53, 0.168, 0.2, 143],
    cyan: [0.535, 0.09, 0.118, 192],
    blue: [0.55, 0.23, 0.245, 264],
    violet: [0.575, 0.262, 0.285, 325],
    orange: [0.567, 0.146, 0.166, 50],
    red: [0.555, 0.224, 0.25, 24],
    first: [0.22, 0.004, 0.004, 75],
  },
  dark: {
    gray: [0.74, 0.008, 0.008, 85],
    green: [0.735, 0.165, 0.2, 146],
    cyan: [0.745, 0.1, 0.125, 192],
    blue: [0.74, 0.13, 0.14, 262],
    violet: [0.755, 0.165, 0.19, 322],
    orange: [0.755, 0.135, 0.16, 66],
    red: [0.735, 0.16, 0.195, 25],
    first: [0.975, 0.002, 0.002, 85],
  },
};

const MIN_CONTRAST = 4.5;
/** Keeps a ratio above the minimum after rounding to hex or to 4 decimals. */
const ROUNDING_MARGIN = 0.02;
const LIGHTNESS_STEP = 0.005;
/** How far a linear channel may sit outside 0 to 1 and still count as inside the gamut, as the design's tool has it. */
const GAMUT_TOLERANCE = 5e-4;
/**
 * One visual weight: the highest contrast among the coloured ranks (green to red) divided by the lowest. The ratio
 * is the same on every background, because a background scales every rank's contrast alike.
 */
export const RANK_BAND_LIMIT = { light: 1.15, dark: 1.2 } as const;
/** The least OKLab distance between neighbours in rank order, as the design's tool has it. */
export const RANK_NEIGHBOUR_DISTANCE = 0.1;
/** Rounding to hex moves a color by up to this much in OKLab. */
const DISTANCE_MARGIN = 0.003;
/** How much further from the background than red the legendary color sits, in OKLCH lightness. */
const LEGENDARY_OFFSET = 0.07;

/** A theme's rank scale and how far the reference had to move for it. */
export interface RankScale {
  /** Steps of 0.005 OKLCH lightness the ranks moved away from the background. 0 means the reference as it is. */
  readonly shift: number;
  readonly colors: Readonly<Record<RankScaleName, VividColor>>;
}

/** The color at this lightness and hue with `chroma`, or with the highest lower chroma the gamut can show. */
function fit(lightness: number, chroma: number, hueDegrees: number, gamut: Gamut): Oklch {
  const hue = (hueDegrees * Math.PI) / 180;
  const clamped = Math.min(1, Math.max(0, lightness));
  if (inGamut([clamped, chroma, hue], gamut, GAMUT_TOLERANCE)) return [clamped, chroma, hue];
  let [low, high] = [0, chroma];
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inGamut([clamped, mid, hue], gamut, GAMUT_TOLERANCE)) low = mid;
    else high = mid;
  }
  return [clamped, low, hue];
}

function oklabDistance([l1, c1, h1]: Oklch, [l2, c2, h2]: Oklch): number {
  return Math.hypot(l1 - l2, c1 * Math.cos(h1) - c2 * Math.cos(h2), c1 * Math.sin(h1) - c2 * Math.sin(h2));
}

/**
 * The rank scale for a theme of this kind, readable on every one of `backgrounds` (its page and its surface). The
 * reference moves away from the background as one set, in steps of 0.005 OKLCH lightness, until every rank reaches
 * 4.5:1 on all of them; a theme whose backgrounds already give that keeps the reference exactly. Hue never changes
 * and chroma drops only where the gamut cannot show it. Where that drop pushes a coloured rank out of the contrast
 * band, or two neighbours closer than 0.1 in OKLab, single ranks move in lightness until both rules hold again.
 * Display P3 values keep the lightness and take the reference's wider chroma.
 */
export function rankScale(kind: 'light' | 'dark', backgrounds: readonly string[]): RankScale {
  const reference = REFERENCE[kind];
  const away = kind === 'dark' ? 1 : -1;
  const [anyBackground = ''] = backgrounds;
  const readable = (lch: Oklch): boolean =>
    backgrounds.every((bg) => oklchContrast(lch, bg) >= MIN_CONTRAST + ROUNDING_MARGIN);
  const srgbOf = ([, chroma, , hue]: Reference, lightness: number): Oklch => fit(lightness, chroma, hue, 'srgb');

  let shift = 0;
  while (
    !RANK_ORDER.every((name) => readable(srgbOf(reference[name], reference[name][0] + away * shift * LIGHTNESS_STEP)))
  ) {
    shift++;
    if (shift * LIGHTNESS_STEP > 1)
      throw new Error('No lightness of the rank scale reaches 4.5:1 on these backgrounds');
  }
  const lightness = Object.fromEntries(
    RANK_ORDER.map((name) => [name, reference[name][0] + away * shift * LIGHTNESS_STEP]),
  ) as Record<(typeof RANK_ORDER)[number], number>;

  const coloured = RANK_ORDER.slice(1);
  const half = (away * LIGHTNESS_STEP) / 2;
  const byContrast = (): { name: (typeof coloured)[number]; ratio: number }[] =>
    coloured
      .map((name) => ({ name, ratio: oklchContrast(srgbOf(reference[name], lightness[name]), anyBackground) }))
      .sort((a, b) => a.ratio - b.ratio);
  const inBand = (): boolean => {
    const ratios = byContrast();
    return (ratios.at(-1)?.ratio ?? 1) / (ratios[0]?.ratio ?? 1) <= RANK_BAND_LIMIT[kind];
  };
  for (let guard = 0; guard < 400 && !inBand(); guard++) {
    const ratios = byContrast();
    const [low, high, middle] = [ratios[0], ratios.at(-1), ratios[Math.floor(ratios.length / 2)]];
    if (!low || !high || !middle) break;
    // The member further from the middle of the set is the one that left the band.
    if (high.ratio / middle.ratio > middle.ratio / low.ratio) lightness[high.name] -= half;
    else lightness[low.name] += half;
  }
  for (let guard = 0; guard < 400; guard++) {
    const pairs = RANK_ORDER.slice(0, -1).map((name, i) => {
      const next = RANK_ORDER[i + 1] ?? name;
      const distance = oklabDistance(
        srgbOf(reference[name], lightness[name]),
        srgbOf(reference[next], lightness[next]),
      );
      return { name, next, distance };
    });
    const closest = pairs.toSorted((a, b) => a.distance - b.distance)[0];
    if (!closest || closest.distance >= RANK_NEIGHBOUR_DISTANCE + DISTANCE_MARGIN) break;
    // Move the member that is already further from the background further still: it stays readable.
    const further = (lightness[closest.name] - lightness[closest.next]) * away >= 0 ? closest.name : closest.next;
    lightness[further] += half;
    if (!inBand()) {
      lightness[further] -= half;
      break;
    }
  }

  const member = ([, chroma, wideChroma, hue]: Reference, start: number): VividColor => {
    let at = start;
    while (!readable(fit(at, chroma, hue, 'srgb')) && at > 0 && at < 1) at += away * LIGHTNESS_STEP;
    const srgb = fit(at, chroma, hue, 'srgb');
    const widest = fit(at, wideChroma, hue, 'p3');
    for (let i = 0; i < 10; i++) {
      const wide: Oklch = [widest[0], widest[1] - ((widest[1] - srgb[1]) * i) / 10, widest[2]];
      if (readable(wide)) return toVividColor(srgb, wide);
    }
    return toVividColor(srgb, srgb);
  };

  const [, redChroma, redWideChroma, redHue] = reference.red;
  return {
    shift,
    colors: {
      ...(Object.fromEntries(RANK_ORDER.map((name) => [name, member(reference[name], lightness[name])])) as Record<
        (typeof RANK_ORDER)[number],
        VividColor
      >),
      first: member(reference.first, reference.first[0]),
      legendary: member([0, redChroma, redWideChroma, redHue], lightness.red + away * LEGENDARY_OFFSET),
      unrated: member([0, 0, 0, 0], lightness.gray),
    },
  };
}
