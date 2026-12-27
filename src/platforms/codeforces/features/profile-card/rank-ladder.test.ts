import { rankAt } from '@/platforms/codeforces/rating-graph/model';

import { nextRank, pinPosition, rankColorName, rankLadder, rankProgress } from './rank-ladder';

const rated = (value: number) => ({ value, rank: rankAt(value), title: rankAt(value).title });

describe('rank ladder', () => {
  it('gives the way inside a rank in percent', () => {
    expect(rankProgress(rated(1200))).toBe(0);
    expect(rankProgress(rated(1500))).toBe(50);
    expect(rankProgress(rated(3500))).toBe(50);
    expect(rankProgress(rated(4500))).toBe(100);
  });

  it.each([
    [0, 6],
    [9, 6],
    [12, 14],
    [50, 50],
    [88, 86],
    [95, 94],
  ])('puts a pin at %i%% to %i%%, so no sliver of the segment stays', (percent, position) => {
    expect(pinPosition(percent)).toBe(position);
  });

  it('has ten bands, the current one with its pin, and the peak in its own rank', () => {
    const ladder = rankLadder(rated(1500), rated(1650));
    expect(ladder.getAttribute('aria-label')).toBe('1500, 100 points to Expert');
    expect(ladder.children).toHaveLength(10);
    expect(ladder.querySelector('.oc-rank-ladder-current')?.getAttribute('data-oc-band')).toBe('specialist');
    expect(ladder.querySelector('.oc-rank-ladder-peak')?.parentElement?.getAttribute('data-oc-band')).toBe('expert');
  });

  it('has no peak pin beside the current one, and no pin without a rating', () => {
    expect(rankLadder(rated(1500), rated(1505)).querySelector('.oc-rank-ladder-peak')).toBeNull();
    const empty = rankLadder(null, null);
    expect(empty.querySelector('.oc-rank-ladder-pin')).toBeNull();
    expect(empty.getAttribute('aria-label')).toBe('No rating yet');
  });

  it('gives the points to the next rank, and nothing at the top rank', () => {
    expect(nextRank(1424)).toMatchObject({ points: 176, rank: { title: 'Expert' } });
    expect(nextRank(3408)).toBeNull();
  });

  it('colours a rank by its colour name', () => {
    expect(rankColorName(rankAt(1650))).toBe('blue');
    expect(rankColorName(rankAt(3408))).toBe('red');
  });
});
