import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { rankAt } from '@/platforms/codeforces/rating-graph/model';

import { rankEmblem } from './rank-emblem';
import { cardPictureUrl, hasRankPicture, loadRankPicture } from './rank-picture';

const FILES = join(import.meta.dirname, '../../../../public');
const EMBLEMS = [
  ...[800, 1250, 1450, 1700, 2000, 2150, 2350, 2500, 2700, 3200].map((rating) => rankAt(rating).id),
  'tourist',
];
const fileOf = (url: string): string => join(FILES, /\/ranks\/.*/.exec(url)?.[0] ?? 'no address');

describe('the pictures of the 3D model', () => {
  it.each(EMBLEMS)('%s has all its files or stays a drawing', async (id) => {
    const addresses = [cardPictureUrl(id, 'dark'), cardPictureUrl(id, 'light')];
    const large = fileOf(addresses[0]?.replace('card-dark', 'large') ?? '');
    expect([...addresses.map(fileOf), large].filter(existsSync)).toHaveLength(hasRankPicture(id) ? 3 : 0);
    if (!hasRankPicture(id)) expect(await loadRankPicture(id)).toBeNull();
  });

  it('are only for large emblems of an approved rank', () => {
    const isPictured = (size: number, rating: number) =>
      rankEmblem(rankAt(rating), size).hasAttribute('data-oc-emblem-picture');
    expect(isPictured(136, 1700)).toBe(hasRankPicture('expert'));
    expect(isPictured(56, 1700)).toBe(false);
  });

  it('lie on the square of the drawings, past the box that is cut to the artwork', async () => {
    vi.resetModules();
    vi.doMock('./rank-picture', async (original) => ({ ...(await original<object>()), hasRankPicture: () => true }));
    const { rankEmblem: picturedEmblem } = await import('./rank-emblem');
    vi.doUnmock('./rank-picture');
    const { style } = picturedEmblem(rankAt(1700), 136, { trim: true });
    const [width = 0, height = 0] = style.aspectRatio.split('/').map(Number);
    const [top = 0, right = 0, bottom = 0, left = 0] = style
      .getPropertyValue('--oc-emblem-picture-inset')
      .split(' ')
      .map((part) => parseFloat(part) / 100);
    expect(width * (1 - left - right)).toBeCloseTo(136, 1);
    expect(height * (1 - top - bottom)).toBeCloseTo(136, 1);
    expect(style.getPropertyValue('--oc-emblem-picture-on-dark')).toContain('/ranks/3d/expert-card-dark.avif');
  });
});
