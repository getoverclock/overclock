import { FLOOR_SHADOW, mixed } from '@/platforms/codeforces/promotion/moment-colors';
import type { Tone } from '@/platforms/codeforces/promotion/moment-ranks';

/** A stop of a round light: how far out, how much white is in the colour, and its opacity. */
type Stop = readonly [at: number, white: number, alpha: number];

const LIGHTS = {
  dark: {
    back: [
      [0, 0.06, 1],
      [0.15, 0, 0.98],
      [0.34, 0, 0.5],
      [0.5, 0, 0.26],
      [0.68, 0, 0.11],
      [0.84, 0, 0.035],
      [1, 0, 0],
    ],
    core: [
      [0, 1, 1],
      [0.34, 1, 1],
      [0.52, 0.55, 1],
      [0.72, 0.1, 0.6],
      [0.88, 0, 0.18],
      [1, 0, 0],
    ],
    floor: [
      [0, 0, 0.6],
      [0.5, 0, 0.22],
      [1, 0, 0],
    ],
    heart: [
      [0, 1, 1],
      [0.12, 0.85, 0.95],
      [0.3, 0.35, 0.6],
      [0.6, 0, 0.2],
      [1, 0, 0],
    ],
  },
  light: {
    back: [
      [0, 0, 0.3],
      [0.3, 0, 0.2],
      [0.6, 0, 0.08],
      [0.82, 0, 0.02],
      [1, 0, 0],
    ],
    core: [],
    floor: [
      [0, 0, 0.34],
      [0.35, 0, 0.17],
      [0.7, 0, 0.04],
      [1, 0, 0],
    ],
    heart: [
      [0, 0, 1],
      [0.22, 0, 0.85],
      [0.5, 0, 0.3],
      [1, 0, 0],
    ],
  },
} as const satisfies Readonly<Record<Tone, Readonly<Record<string, readonly Stop[]>>>>;

/** The background of a round light behind the symbol; `none` where the scene has no such light. */
export function roundLight(tone: Tone, kind: keyof (typeof LIGHTS)['dark'], color: string): string {
  const stops: readonly Stop[] = LIGHTS[tone][kind];
  if (!stops.length) return 'none';
  // On paper the symbol throws a shadow on the floor, not light.
  const base = tone === 'light' && kind === 'floor' ? FLOOR_SHADOW : color;
  const list = stops.map(([at, white, alpha]) => `${mixed(base, white, 'white', alpha)} ${String(at * 100)}%`);
  return `radial-gradient(closest-side,${list.join(',')})`;
}

type FloodStop = readonly [share: number, to: 'white' | 'black', alpha: number, at: number];

/** The black stone of the highest rank floods the paper with night, and the colour stays only behind the symbol. */
const NIGHT: readonly FloodStop[] = [
  [0.12, 'white', 1, 0],
  [0.06, 'black', 1, 7],
  [0.56, 'black', 1, 17],
  [0.88, 'black', 1, 29],
  [0.95, 'black', 1, 50],
  [0.95, 'black', 0.8, 62],
  [0.94, 'black', 0.44, 74],
  [0.9, 'black', 0.13, 87],
  [0.9, 'black', 0, 100],
];

/** The colour that floods the paper: lighter behind the symbol, deeper further out, then a bloom with no edge to see. */
export function floodLight(color: string, isNight: boolean): string {
  const day: readonly FloodStop[] = [
    [0.26, 'white', 1, 0],
    [0.1, 'white', 1, 16],
    [0.08, 'black', 1, 30],
    [0.24, 'black', 1, 50],
    [0.24, 'black', 0.78, 62],
    [0.2, 'black', 0.42, 74],
    [0.1, 'black', 0.13, 87],
    [0, 'black', 0, 100],
  ];
  const list = (isNight ? NIGHT : day).map(
    ([share, to, alpha, at]) => `${mixed(color, share, to, alpha)} ${String(at)}%`,
  );
  return `radial-gradient(closest-side,${list.join(',')})`;
}

/** Broad, uneven beams, more of them the higher the rank. */
export function beams(level: number, color: string): string {
  const count = 5 + Math.round(level / 2.5);
  const list: [degrees: number, strength: number][] = [[0, 0]];
  for (let i = 0; i < count; i++) {
    const width = 7 + ((i * 53) % 11);
    const at = ((i + 0.5) * 360) / count + (((i * 37) % 17) - 8) * 0.8;
    list.push([at - width, 0], [at, 0.45 + ((i * 29) % 12) / 20], [at + width, 0]);
  }
  list.push([360, 0]);
  const stops = list.map(([at, strength]) => `${mixed(color, 0, 'black', strength)} ${at.toFixed(1)}deg`);
  return `conic-gradient(${stops.join(',')})`;
}
