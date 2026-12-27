import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { GRAPH_RANKS, rankAt } from '@/platforms/codeforces/rating-graph/model';

import { rankEmblem } from './rank-emblem';

const DRAWINGS = join(import.meta.dirname, '../../../../public/ranks');
const files = readdirSync(DRAWINGS).filter((file) => file.endsWith('.svg'));

const drawingOf = (emblem: HTMLElement, tone: 'dark' | 'light'): string =>
  /\/ranks\/([\w-]+\.svg)/.exec(emblem.style.getPropertyValue(`--oc-emblem-on-${tone}`))?.[1] ?? '';

describe('rankEmblem', () => {
  it('has a drawing for every rank, size and page tone, and no file that nothing shows', () => {
    const shown = [...GRAPH_RANKS, null].flatMap((rank) =>
      [136, 32, 24].flatMap((size) =>
        [rankEmblem(rank, size), rankEmblem(rank, size, { rating: 4000 })].flatMap((emblem) => [
          drawingOf(emblem, 'dark'),
          drawingOf(emblem, 'light'),
        ]),
      ),
    );
    expect([...new Set(shown)].sort()).toEqual([...files].sort());
  });

  it('gives a rating of 4000 its own emblem and leaves its rank Legendary', () => {
    const emblemAt = (rating: number): string | undefined =>
      rankEmblem(rankAt(rating), 136, { rating }).dataset.ocEmblem;
    expect(emblemAt(3999)).toBe('legendary-grandmaster');
    expect(emblemAt(4000)).toBe('tourist');
    expect(rankAt(4000).id).toBe('legendary-grandmaster');
  });

  it('draws nobody without a rank as unrated', () => {
    expect(rankEmblem(null, 32).dataset.ocEmblem).toBe('unrated');
  });

  it('keeps the shield of a low rank at the size of the others when the empty space is cut', () => {
    const shape = (rating: number): number => {
      const [width = 0, height = 1] = rankEmblem(rankAt(rating), 136, { trim: true })
        .style.aspectRatio.split('/')
        .map(Number);
      return width / height;
    };
    expect(shape(800)).toBeCloseTo(0.5, 1);
    expect(shape(1700)).toBeGreaterThan(1);
  });
});

describe('the drawings', () => {
  it.each(files)('%s is one square of shapes, with no picture, filter, script or movement', (file) => {
    const drawing = readFileSync(join(DRAWINGS, file), 'utf8');
    expect(drawing).toContain('viewBox="-4 -4 136 136"');
    expect(drawing).not.toMatch(
      /<(?:image|filter|script|animate|foreignObject|style)|https?:(?!\/\/www\.w3\.org)|var\(/,
    );
    const ids = [...drawing.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, id] of drawing.matchAll(/(?:url\(|href=")#([^)"]+)/g)) expect(ids).toContain(id);
  });
});
