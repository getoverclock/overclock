import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { unlitColor } from './moment-colors';
import { momentRank, type Tone } from './moment-ranks';
import { rankFileName, rankLayers } from './rank-layers';

const FLOORS = [null, 0, 1200, 1400, 1600, 1900, 2100, 2300, 2400, 2600, 3000, 4000];
const TONES: readonly Tone[] = ['dark', 'light'];
const layersOf = (floor: number | null, tone: Tone) => {
  const rank = momentRank(floor);
  const file = join(import.meta.dirname, `../../../../public/ranks/${rankFileName(rank, tone)}`);
  return rankLayers(readFileSync(file, 'utf8'), rank, tone);
};

describe('rankLayers', () => {
  // The scene moves these parts, so a rank file that loses a name would leave a still or invisible piece.
  it.each(FLOORS.flatMap((floor) => TONES.map((tone) => [momentRank(floor).id, tone, floor] as const)))(
    'finds every part of %s on a %s page, unlit and lit',
    (id, tone, floor) => {
      const layers = layersOf(floor, tone);
      expect(layers.lit('shield')).toHaveLength(1);
      expect(layers.all()).toHaveLength(layers.all().filter((node) => node.closest('.on')).length * 2);
      expect(layers.lit('mark')).toHaveLength(id === 'unrated' ? 0 : 1);
      const hasWings = (floor ?? 0) >= 1600 && id !== 'tourist';
      if (hasWings) expect(layers.lit('feather').length).toBeGreaterThan(5);
      for (const node of layers.all('feather')) expect(node.dataset.root).toMatch(/^[\d.-]+ [\d.-]+$/);
      if (['candidate-master', 'grandmaster', 'tourist'].includes(id)) expect(layers.lit('crown')).toHaveLength(1);
    },
  );

  it.each(TONES)('takes the two stripes of Specialist apart on a %s page, each with its outline and shadow', (tone) => {
    const stripes = layersOf(1400, tone).lit('stripes');
    expect(stripes).toHaveLength(2);
    expect(stripes[0]?.childElementCount).toBe(stripes[1]?.childElementCount);
    for (const stripe of stripes)
      expect(stripe.querySelectorAll(':scope > g > use')).toHaveLength(tone === 'light' ? 1 : 0);
    expect(layersOf(1200, tone).lit('stripes')).toHaveLength(1);
  });

  it.each(TONES)('takes the laurel apart on a %s page, the same leaves on both sides', (tone) => {
    for (const floor of [2300, 2600]) {
      const layers = layersOf(floor, tone);
      expect(layers.lit('stalk')).toHaveLength(2);
      expect(layers.lit('clasp')).toHaveLength(1);
      const roots = layers.lit('leaf').map((leaf) => (leaf.dataset.root ?? '').split(' ').map(Number));
      expect(roots).toHaveLength(14);
      roots.slice(0, 7).forEach(([x = 0, y], i) => {
        expect(roots[i + 7]?.[0]).toBeCloseTo(128 - x);
        expect(roots[i + 7]?.[1]).toBe(y);
      });
    }
  });

  it.each(TONES)('takes the ring of Legendary apart on a %s page', (tone) => {
    const layers = layersOf(3000, tone);
    expect(['hoop', 'stud', 'seal'].map((name) => layers.lit(name).length)).toEqual([1, 4, 1]);
    expect(layers.lit('stud').map((stud) => stud.dataset.root)).toEqual([
      '107.8 101.5',
      '88 115.9',
      '40 115.9',
      '20.2 101.5',
    ]);
  });

  it('shows the picture without light under the lit one when a layer is an image', () => {
    const layer = (unlit: string): string =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image data-part="shield" href="data:lit"${unlit}/></svg>`;
    const layers = rankLayers(layer(' data-unlit="data:unlit"'), momentRank(1600), 'dark');
    expect(layers.all('shield').map((node) => node.getAttribute('href'))).toEqual(['data:unlit', 'data:lit']);
    expect(() => rankLayers(layer(''), momentRank(1600), 'dark')).toThrow('no picture without light');
  });

  it('gives every drawing ids of its own, because the files repeat them', () => {
    const ids = [layersOf(1400, 'dark'), layersOf(1600, 'dark')].flatMap(({ drawing }) =>
      [...drawing.querySelectorAll('[id]')].map((node) => node.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('takes the light off with less brightness on dark and more on paper', () => {
    const lightnessOf = (color: string): number => Number(/^oklch\(([\d.]+)/.exec(color)?.[1]);
    expect(lightnessOf(unlitColor('#ffffff', 'dark', 264))).toBeCloseTo(0.42);
    expect(lightnessOf(unlitColor('#000', 'dark', 264))).toBe(0);
    expect(lightnessOf(unlitColor('#0005c0', 'light', 264))).toBeGreaterThan(0.85);
    expect(lightnessOf(unlitColor('#000', 'light', 264, true))).toBeLessThan(
      lightnessOf(unlitColor('#000', 'light', 264)),
    );
  });
});
