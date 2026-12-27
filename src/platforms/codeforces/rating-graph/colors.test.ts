import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { contrast, fromLinear, mix, mixOklab, oklchToLinear, toHex } from '@/themes/color';

import { GRAPH_RANKS } from './model';

const TOKENS = readFileSync(join(import.meta.dirname, '../themes/site-tokens.css'), 'utf8').split(
  '@media (color-gamut',
)[0];
const DARK_TOKENS = /html\.oc-ui-dark \{[^}]*\}/.exec(TOKENS ?? '')?.[0] ?? '';

/** A token's sRGB value as hex, and its alpha: hex values as they are, `oklch()` converted. */
function token(name: string, tokens = TOKENS ?? ''): { hex: string; alpha: number } {
  const value = new RegExp(`--${name}: ([^;]+);`).exec(tokens)?.[1]?.trim();
  if (!value) throw new Error(`missing --${name}`);
  if (value.startsWith('#')) return { hex: value.length === 4 ? value.replace(/\w/g, '$&$&') : value, alpha: 1 };
  const parts = /oklch\(([\d.]+)% ([\d.]+) ([\d.]+)deg(?: \/ ([\d.]+)%)?\)/.exec(value);
  if (!parts) throw new Error(`unreadable --${name}: ${value}`);
  const [, l, c, h, a] = parts.map(Number) as [number, number, number, number, number];
  const linear = oklchToLinear([l / 100, c, (h * Math.PI) / 180]);
  return {
    hex: toHex(
      linear.map((channel) => fromLinear(Math.min(1, Math.max(0, channel)))) as unknown as [number, number, number],
    ),
    alpha: Number.isNaN(a) ? 1 : a / 100,
  };
}

const CHART = readFileSync(join(import.meta.dirname, '../skin/kit/chart.css'), 'utf8');

interface Ink {
  hex: string;
  alpha: number;
}

/** A declaration of the drawn graph. */
function chartValue(name: string): string {
  const block = CHART.split('\n.oc-rgraph-svg {')[1]?.split('\n}')[0] ?? '';
  const value = new RegExp(`--oc-rgraph-${name}: ([^;]+);`).exec(block)?.[1];
  if (!value) throw new Error(`missing --oc-rgraph-${name}`);
  return value.replace(/\s+/g, ' ');
}

/** A color of chart.css as it is painted: a token, or a mix of two of them.  */
function resolve(value: string): Ink {
  const own = /^var\(--oc-rgraph-([a-z-]+)\)$/.exec(value)?.[1];
  if (own) return resolve(chartValue(own));
  const site = /^var\(--([a-z-]+)\)$/.exec(value)?.[1];
  if (site) return token(site);
  const parts = /^color-mix\(in oklab, (var\([^)]+\)) (\d+)%, (var\([^)]+\)|transparent)\)$/.exec(value);
  if (!parts) throw new Error(`unreadable color: ${value}`);
  const [, first = '', share = '0', second = ''] = parts;
  const part = Number(share) / 100;
  const one = resolve(first);
  if (second === 'transparent') return { hex: one.hex, alpha: one.alpha * part };
  const other = resolve(second);
  return { hex: mixOklab(one.hex, part * 100, other.hex), alpha: one.alpha * part + other.alpha * (1 - part) };
}

const over = (ink: Ink, under: string): string => mix(ink.hex, ink.alpha * 100, under);
const BANDS = [...GRAPH_RANKS.map(({ id }) => ({ id, tokens: TOKENS })), { id: 'newbie', tokens: DARK_TOKENS }].map(
  ({ id, tokens }) => ({
    id,
    band: token(`oc-rank-${id}-band`, tokens).hex,
    text: token(`oc-rank-${id}-band-text`, tokens).hex,
  }),
);

describe('rating graph colors', () => {
  it.each(BANDS)('reads the $id band name at 4.5:1 or more', ({ text, band }) => {
    expect(contrast(text, band)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(BANDS)('separates the line and the points from the $id band at 3:1 or more', ({ band }) => {
    const casing = over(resolve(chartValue('casing')), band);
    const line = resolve(chartValue('line')).hex;
    // The line is read against what touches it: its casing, or the band under it.
    expect(contrast(line, casing)).toBeGreaterThanOrEqual(3);
    expect(Math.max(contrast(casing, band), contrast(line, band))).toBeGreaterThanOrEqual(3);
    const edge = over(resolve(chartValue('point-edge')), band);
    const point = resolve(chartValue('point')).hex;
    expect(contrast(point, edge)).toBeGreaterThanOrEqual(4.5);
    expect(Math.max(contrast(edge, band), contrast(point, band))).toBeGreaterThanOrEqual(3);
  });

  it('reads the text on the pill at 4.5:1 or more on every band', () => {
    for (const { band } of BANDS) {
      const pill = over(resolve(chartValue('pill')), band);
      expect(contrast(token('oc-rating-on-pill').hex, pill)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('uses the same band colors in light and dark themes, except a calmer grey for a newbie', () => {
    expect([...DARK_TOKENS.matchAll(/--oc-rank-([a-z-]+)-band:/g)].map(([, id]) => id)).toEqual(['newbie']);
    expect(contrast(token('oc-rank-newbie-band', DARK_TOKENS).hex, '#0e0e0c')).toBeLessThan(5);
  });
});
