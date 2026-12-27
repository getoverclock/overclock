import { cardSize, fillContestCard } from './contest-card';
import type { GraphContest } from './model';

const contest = (rating: number, change: number, rated = true): GraphContest => ({
  time: Date.UTC(2025, 0, 5),
  rating,
  change,
  place: 7,
  name: 'Round 1',
  url: '/contest/1/standings',
  rated,
});

const titleOf = (one: GraphContest, small = false): string | undefined => {
  const card = document.createElement('div');
  fillContestCard(card, one, small);
  return card.querySelector('.oc-graph-card-title')?.textContent;
};

describe('fillContestCard', () => {
  it('calls a rank a new title only when the rating went up to it', () => {
    expect(titleOf(contest(1210, 30))).toBe('New title Pupil');
    expect(titleOf(contest(1390, -40))).toBe('Now Pupil');
    expect(titleOf(contest(1250, 10))).toBeUndefined();
    expect(titleOf(contest(1250, 0, false))).toBeUndefined();
  });

  it('leaves only a long rank name in the small card, so that it keeps to one line', () => {
    expect(titleOf(contest(3010, 30), true)).toBe('Legendary Grandmaster');
    expect(titleOf(contest(1910, 30), true)).toBe('New title Candidate Master');
  });
});

describe('cardSize', () => {
  it('keeps room for the title line', () => {
    const plain = cardSize(contest(1250, 10), 312).height;
    const short = cardSize(contest(1210, 30), 312).height;
    expect(short).toBeGreaterThan(plain);
    expect(cardSize(contest(3010, 30), 1200).height).toBe(cardSize(contest(1210, 30), 1200).height);
  });
});
