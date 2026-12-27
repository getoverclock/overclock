import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { momentRank } from '@/platforms/codeforces/promotion/moment-ranks';
import { GRAPH_RANKS } from '@/platforms/codeforces/rating-graph/model';
import { TOURIST_RATING } from '@/platforms/codeforces/ui/rank-emblem';

import { type CardFacts, type CardRequest, type Shape, SHAPES } from '../card-model';
import { winterNight } from './winter-night';
import { WINTER_SHAPES } from './winter-night-layout';

const PACKAGE = join(import.meta.dirname, '../../../../../../public');
const { asked } = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock('../card-pictures', () => ({
  packagePicture: (path: string) => Promise.resolve(asked.push(path)),
  gildedSymbol: ({ id }: { id: string }) => Promise.resolve(asked.push(`/share-pictures/gold-${id}.avif`)),
  letterFace: (_family: string, path: string) => Promise.resolve(asked.push(path)),
  winterMark: () => Promise.resolve('dial'),
}));

const RANKS = [...GRAPH_RANKS.map(({ min }) => momentRank(Math.max(0, min))), momentRank(TOURIST_RATING)];
const ALL_SHAPES = Object.keys(SHAPES) as Shape[];
const FACTS: CardFacts = {
  ...{ rank: momentRank(1400), before: null, name: null, handle: 'oc_ada', line: null, ratingBefore: null },
  ...{
    rating: 1408,
    ratingToday: 1408,
    contestsToRank: 43,
    earlyContests: null,
    contest: null,
    date: null,
    place: null,
    fieldSize: null,
  },
  ...{ ratings: Array.from({ length: 43 }, (_, i) => 1000 + i), hasMark: true, crop: { zoom: 1, x: 0, y: 0 } },
};

interface Written {
  readonly text: string;
  readonly font: string;
  readonly left: number;
  readonly right: number;
}

/** What is written on the card. Each letter is 0.6 of its size wide. */
async function written(facts: Partial<CardFacts>, shape: Shape): Promise<Written[]> {
  const lines: Written[] = [];
  const g = {
    font: '',
    measureText: (text: string) => ({ width: text.length * 0.6 * Number(/(\d+)px/.exec(g.font)?.[1]) }),
    fillText: (text: string, left: number) =>
      lines.push({ text, font: g.font, left, right: left + g.measureText(text).width }),
    ...{ drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(), getTransform: () => ({ a: 1 }) },
  };
  const request = { facts: { ...FACTS, ...facts }, shape, tone: 'dark' } as CardRequest;
  await winterNight.draw(g as unknown as CanvasRenderingContext2D, request);
  return lines;
}
const texts = async (facts: Partial<CardFacts>, shape: Shape): Promise<string[]> =>
  (await written(facts, shape)).map(({ text }) => text);

afterEach(() => {
  asked.length = 0;
});

describe('Winter Night', () => {
  it.each(ALL_SHAPES)('keeps both credit lines in the shape %s, with and without the mark', async (shape) => {
    for (const hasMark of [true, false]) {
      const lines = await texts({ hasMark }, shape);
      expect(lines).toContainEqual(
        expect.stringMatching(/^(?:after )?Harald Sohlberg, Winter Night in the Mountains, 1914(?: \(detail\))?$/),
      );
      expect(lines).toContain('Photo Børre Høstland, Nasjonalmuseet, CC BY 4.0');
      expect(lines.includes('Overclock')).toBe(hasMark);
    }
  });

  it('says the rank, the handle and the number of contests, and no number without the history', async () => {
    expect((await texts({}, 'post')).slice(0, 3)).toEqual([
      'Specialist',
      'oc_ada',
      '43 programming contests on Codeforces',
    ]);
    expect(await texts({ ratings: [] }, 'post')).toContain('Programming contests on Codeforces');
    expect(await texts({ ratings: [392] }, 'post')).toContain('1 programming contest on Codeforces');
  });

  it.each(ALL_SHAPES)('keeps the longest handle inside the shape %s', async (shape) => {
    const handle = 'W'.repeat(24);
    const line = (await written({ rank: momentRank(2600), handle }, shape)).find(({ text }) => text === handle);
    expect(line?.left).toBeGreaterThanOrEqual(80);
    expect(line?.right).toBeLessThanOrEqual(SHAPES[shape][0] - 64);
  });

  it('keeps a wide handle off the symbol that stands beside it', async () => {
    const handle = 'W'.repeat(24);
    for (const rank of RANKS) {
      const line = (await written({ rank, handle }, 'wide')).find(({ text }) => text === handle);
      expect(line?.right).toBeLessThan(WINTER_SHAPES.wide.ranks[rank.id]?.[1] ?? 0);
    }
  });

  it('has a place and a file for every rank', async () => {
    expect(RANKS).toHaveLength(11);
    for (const rank of RANKS) {
      expect(winterNight.fits({ ...FACTS, rank })).toBe(true);
      for (const shape of ALL_SHAPES) expect((await texts({ rank }, shape))[0]).toBe(rank.title.split(' ')[0]);
    }
    expect(new Set(asked).size).toBe(RANKS.length + 3);
    expect([...new Set(asked)].filter((path) => !existsSync(join(PACKAGE, path)))).toEqual([]);
    expect(winterNight.fits({ ...FACTS, rank: momentRank(null) })).toBe(false);
  });
});
