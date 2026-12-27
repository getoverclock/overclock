import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { momentRank, type Tone } from '@/platforms/codeforces/promotion/moment-ranks';
import { rankLayers } from '@/platforms/codeforces/promotion/rank-layers';

import { OPENINGS } from './openings';

const TONES: readonly Tone[] = ['dark', 'light'];
const CASES = [0, 1200, 1400, 2300, 2600, 3000].flatMap((floor) =>
  TONES.map((tone) => [momentRank(floor).id, tone, floor] as const),
);

describe('OPENINGS', () => {
  it.each(CASES)('names only parts that %s has on a %s page', (id, tone, floor) => {
    const file = readFileSync(join(import.meta.dirname, `../../../../../public/ranks/${id}-full-${tone}.svg`), 'utf8');
    const layers = rankLayers(file, momentRank(floor), tone);
    const { moves = {}, lights = {}, reveals = {} } = OPENINGS[id] ?? {};
    const names = Object.keys({ ...moves, ...lights, ...reveals });
    expect(names).not.toHaveLength(0);
    for (const name of names) expect(layers.lit(name), name).not.toHaveLength(0);
  });

  // The blow is also the strike of the sound, so a blow beside the landing would be heard as a fault.
  it.each(Object.entries(OPENINGS))('strikes when a part of %s lands', (_, opening) => {
    const landings = Object.values(opening?.moves ?? {}).flatMap((way) => [way(0).at(-1)?.[0], way(1).at(-1)?.[0]]);
    for (const { at } of opening?.blows ?? []) expect(landings).toContain(at);
  });

  it('closes the laurel of the International ranks before the wings open', () => {
    for (const id of ['international-master', 'international-grandmaster']) {
      const { moves = {}, blows, wingsAt = 0 } = OPENINGS[id] ?? {};
      const lastLeaf = moves.leaf?.(6).at(-1)?.[0] ?? Infinity;
      expect(lastLeaf).toBeLessThanOrEqual(blows?.[0]?.at ?? 0);
      expect(wingsAt).toBeGreaterThan(moves.leaf?.(6)[0]?.[0] ?? Infinity);
    }
  });

  it('gives the second stripe of Specialist the harder lock, in picture and in sound', () => {
    const [first, second] = [520, 660].map((at) => OPENINGS.specialist?.blows.find((blow) => blow.at === at));
    const wayOf = (push = ''): number => Math.abs(Number(/,(-?[\d.]+)px/.exec(push)?.[1]));
    expect(wayOf(second?.push)).toBeGreaterThan(wayOf(first?.push));
    expect(second?.weight).toBeGreaterThan(first?.weight ?? 1);
  });
});
