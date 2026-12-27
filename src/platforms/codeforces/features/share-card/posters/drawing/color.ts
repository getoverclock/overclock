import { LIGHT_COLORS } from '@/platforms/codeforces/promotion/moment-colors';
import type { MomentRank, Tone } from '@/platforms/codeforces/promotion/moment-ranks';

export const WHITE = '#ffffff';

/** The inks on the painting of Winter Night, which has one form for every theme. */
export const WINTER_NIGHT = {
  words: 'rgb(253 251 244)',
  mark: 'rgb(146 172 218)',
  symbolShadow: 'rgb(2 8 30 / 0.62)',
  credit: 'rgb(206 216 238)',
  creditOnSnow: 'rgb(232 238 250)',
} as const;

type Lch = readonly [lightness: number, chroma: number, hue: number];

const channels = (hex: string): readonly [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** `color` with this opacity, for the stops of a gradient. */
export const faded = (color: string, alpha: number): string =>
  `rgba(${channels(color).join(',')},${String(Number(alpha.toFixed(4)))})`;

const toLinear = (value: number): number =>
  value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;
const fromLinear = (value: number): number =>
  Math.round(255 * Math.max(0, Math.min(1, value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055)));

function toLch(hex: string): Lch {
  const [r, g, b] = channels(hex).map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(a, bb),
    (Math.atan2(bb, a) * 180) / Math.PI,
  ];
}

/** The colour as saturated as sRGB can show it at this lightness. */
function fromLch([lightness, chroma, hue]: Lch): string {
  const linear = (c: number): readonly number[] => {
    const a = c * Math.cos((hue * Math.PI) / 180);
    const b = c * Math.sin((hue * Math.PI) / 180);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  };
  let c = chroma;
  let rgb = linear(c);
  while (c > 0.002 && rgb.some((value) => value < -0.002 || value > 1.002)) {
    c *= 0.97;
    rgb = linear(c);
  }
  return `#${rgb.map((value) => fromLinear(value).toString(16).padStart(2, '0')).join('')}`;
}

/** The colours of one rank on a card. */
export interface RankPalette {
  readonly isLight: boolean;
  /** The colour of the rank at this lightness, with this share of its saturation. */
  readonly at: (lightness: number, saturation?: number) => string;
}

export function rankPalette(rank: MomentRank, tone: Tone): RankPalette {
  const [, chroma, hue] = toLch(LIGHT_COLORS.dark[rank.hue]);
  const strength = Math.max(0.03, chroma);
  return {
    isLight: tone === 'light',
    at: (lightness, saturation = 1) => fromLch([lightness, strength * saturation, hue]),
  };
}
