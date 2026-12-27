import { describe, expect, it } from 'vitest';

import { momentRank } from '@/platforms/codeforces/promotion/moment-ranks';

import type { CardFacts } from '../card-model';
import { POSTERS } from '.';
import { PARKED_POSTERS } from './parked';

const FIRST_RANK: CardFacts = {
  rank: momentRank(0),
  before: null,
  name: null,
  handle: 'oc_ada',
  line: 'First rank',
  ratingBefore: null,
  rating: 392,
  ratingToday: 392,
  earlyContests: null,
  contest: null,
  date: null,
  place: null,
  fieldSize: null,
  contestsToRank: 1,
  ratings: [392],
  hasMark: true,
  crop: { zoom: 1, x: 0, y: 0 },
};
const offered = (facts: CardFacts): readonly string[] => POSTERS.filter(({ fits }) => fits(facts)).map(({ id }) => id);

describe('the kinds of card', () => {
  it('have a name of their own each, the parked ones too', () => {
    const ids = [...POSTERS, ...PARKED_POSTERS].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('have one for a person of whom only the rank is known', () => {
    expect(offered({ ...FIRST_RANK, rating: null, ratings: [] })).toEqual(['winter-night', 'stadium', 'cover']);
  });

  it('show a climb only when there is one', () => {
    expect(offered(FIRST_RANK)).not.toContain('climb');
    const next = { ...FIRST_RANK, rank: momentRank(1200), before: momentRank(0), rating: 1214, ratings: [1163, 1214] };
    expect(offered(next)).toEqual(['winter-night', 'stadium', 'cover', 'climb']);
  });

  it('keep a place for the climb only when the rating history can bring it', () => {
    const waits = (facts: CardFacts): readonly string[] =>
      POSTERS.filter(({ canFitWithHistory }) => canFitWithHistory?.(facts)).map(({ id }) => id);
    expect(waits(FIRST_RANK)).toEqual([]);
    expect(waits({ ...FIRST_RANK, rank: momentRank(1200), before: momentRank(0), ratings: [] })).toEqual(['climb']);
    expect(POSTERS.at(-1)?.id).toBe('climb');
  });
});
