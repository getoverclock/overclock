import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { rankFiles } from './finished-files';
import { withPlainColors } from './plain-colors';

const FOLDER = join(import.meta.dirname, '../../public/ranks');

/** The corners of a path that is one closed shape of straight lines, else none. */
function cornersOf(d: string): [number, number][] {
  if (!/^[Mm][^MmAaCcHhQqSsTtVv]*[Zz]$/.test(d)) return [];
  const corners: [number, number][] = [];
  for (const [, letter, numbers = ''] of d.matchAll(/([MmLl])([^MmLlZz]*)/g)) {
    const values = (numbers.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    for (let i = 0; i < values.length; i += 2) {
      const [x, y] = letter === 'm' || letter === 'l' ? (corners.at(-1) ?? [0, 0]) : [0, 0];
      corners.push([x + (values[i] ?? 0), y + (values[i + 1] ?? 0)]);
    }
  }
  return corners;
}

/** A star of four points beside the middle of the shield. The mark of a rank stands on the middle, at x = 64. */
function isSparkle(d: string): boolean {
  const corners = cornersOf(d);
  if (corners.length !== 8) return false;
  const [x, y] = [0, 1].map((axis) => corners.reduce((sum, corner) => sum + (corner[axis] ?? 0), 0) / 8);
  const reach = corners.map((corner) => Math.hypot(corner[0] - (x ?? 0), corner[1] - (y ?? 0)));
  const [even, odd] = [0, 1].map((rest) => reach.filter((_, i) => i % 2 === rest));
  const isFar = (points: number[] = [], notches: number[] = []) => Math.min(...points) > 1.6 * Math.max(...notches);
  return Math.abs((x ?? 0) - 64) > 1 && (isFar(even, odd) || isFar(odd, even));
}

describe('the files of the rank emblems', () => {
  it('are what the drawing programs draw (pnpm generate:ranks)', () => {
    const drawn = rankFiles();
    expect([...drawn.keys()].sort()).toEqual(
      readdirSync(FOLDER)
        .filter((name) => name !== '3d')
        .sort(),
    );
    const old = [...drawn].filter(([name, svg]) => readFileSync(join(FOLDER, name), 'utf8') !== svg);
    expect(old.map(([name]) => name)).toEqual([]);
  });

  it('give the smallest Specialist a pointed stone above its stripes, not a frame that reads as a padlock', () => {
    const drawn = rankFiles();
    for (const tone of ['dark', 'light']) {
      const svg = drawn.get(`specialist-mini-${tone}.svg`) ?? '';
      // After the two paths of the shield come the stripes and the stone with its half in shade.
      const [, , upper = '', , ...stone] = [...svg.matchAll(/<path d="([^"]+)"/g)].map(([, d = '']) => d);
      expect(stone.map((d) => cornersOf(d).length)).toEqual([4, 3]);
      const lowest = Math.max(...stone.flatMap(cornersOf).map(([, y]) => y));
      const highestInTheMiddle = Number(/^M40 (\d+)/.exec(upper)?.[1]) + 12;
      expect(highestInTheMiddle - lowest).toBeGreaterThanOrEqual(8);
    }
  });

  it('show light without a sparkle star', () => {
    expect(isSparkle('M52.6 44L55.7 54.8L66.5 57.9L55.7 61L52.6 71.8L49.5 61L38.7 57.9L49.5 54.8Z')).toBe(true);
    const sparkling = [...rankFiles()].filter(([, svg]) =>
      [...svg.matchAll(/ d="([^"]+)"/g)].some(([, d = '']) => isSparkle(d)),
    );
    expect(sparkling.map(([name]) => name)).toEqual([]);
  });
});

describe('withPlainColors', () => {
  const tones = new Map([
    ['--c', '#1c59fe'],
    ['--ink', 'color-mix(in oklab,var(--c) 22%,var(--k,#000))'],
  ]);

  // The expected values are what Chrome drew on 25 December 2026.
  it('gives the colours that Chrome gives', () => {
    const plain = (color: string): string => withPlainColors(color, tones);
    expect(plain('var(--c)')).toBe('#1c59fe');
    expect(plain('var(--ink)')).toBe('#00041a');
    expect(plain('oklch(from var(--c) calc(l + 0.23) calc(c * 1.02) calc(h + -4))')).toBe('#44acff');
  });
});
