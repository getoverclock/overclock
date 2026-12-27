import type { Hue, MomentRank, Tone } from './moment-ranks';

/**
 * Every colour that the scripts of the rank up moment use. The scene is a dark room or white paper of its own, the same
 * under every theme, so these are no theme roles. It is the only file of the feature that may hold colour literals
 * (`themes/no-color-literals.test.ts`); the others take their colours from here.
 */

/** The colours of the light: Codeforces' own on paper, brighter ones on the dark page. */
export const LIGHT_COLORS: Readonly<Record<Tone, Readonly<Record<Hue, string>>>> = {
  dark: {
    gray: '#a6a8ad',
    green: '#08a305',
    cyan: '#03b8ad',
    blue: '#1c59fe',
    violet: '#e004e0',
    orange: '#ff8c00',
    red: '#ff1414',
  },
  light: {
    gray: '#46536a',
    green: '#008000',
    cyan: '#039a91',
    blue: '#0b2fe0',
    violet: '#aa00aa',
    orange: '#f07f00',
    red: '#f00000',
  },
};

/** On the dark page the pure blue and green are too deep to read at a glance, and a middle grey looks switched off. */
const BRIGHTER_TITLES: Readonly<Partial<Record<Hue, string>>> = {
  gray: '#d3dae6',
  blue: '#3f74ff',
  green: '#12b50e',
};

export const titleColor = ({ hue }: MomentRank, tone: Tone): string =>
  (tone === 'dark' ? BRIGHTER_TITLES[hue] : undefined) ?? LIGHT_COLORS[tone][hue];

/** The hue angle in OKLCH, which tints the metal while no light is on it. */
export const HUE_ANGLES: Readonly<Record<Hue, number>> = {
  gray: 260,
  green: 142,
  cyan: 188,
  blue: 264,
  violet: 328,
  orange: 62,
  red: 29,
};

/** On paper the symbol throws a shadow on the floor, not light. */
export const FLOOR_SHADOW = '#0a0c1e';

/** The thin edge inside the light that runs through a cut button. */
export const STONE_EDGE_LIGHT = '#fff';

/** `color` with this share of white or black in it. */
export function mixed(color: string, share: number, to: 'white' | 'black', alpha: number): string {
  const end = to === 'white' ? 255 : 0;
  const channels = [1, 3, 5].map((at) => {
    const value = Number.parseInt(color.slice(at, at + 2), 16);
    return String(Math.round(value + (end - value) * share));
  });
  return `rgba(${channels.join(',')},${String(Number(alpha.toFixed(3)))})`;
}

/** Perceived lightness of a hex colour, 0 to 1 (the L of OKLab). */
function lightness(hex: string): number {
  const digits = hex.length === 4 ? Array.from(hex.slice(1), (digit) => digit + digit).join('') : hex.slice(1, 7);
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => {
    const value = Number.parseInt(digits.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) +
    0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) -
    0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  );
}

/** The colour of the same place with no light on it: dark metal with a breath of its hue, on paper white porcelain. */
export function unlitColor(hex: string, tone: Tone, hue: number, isMark = false): string {
  const light = lightness(hex);
  if (tone === 'dark') return `oklch(${(light * 0.42).toFixed(3)} .033 ${String(hue)})`;
  // The mark in the middle stays darker than the shield, so the stone can be seen before its light comes.
  const [darkest, span] = isMark ? [0.56, 0.42] : [0.74, 0.26];
  return `oklch(${(darkest + span * light ** 0.6).toFixed(3)} .008 262)`;
}
