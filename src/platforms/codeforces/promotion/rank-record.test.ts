import { describe, expect, it } from 'vitest';

import {
  firstRecord,
  mayBePromoted,
  promotionOf,
  rankFloor,
  type RatingStep,
  REPLAY_BUTTON_MS,
  replayPlace,
} from './rank-record';
const step = (at: number, oldRating: number, newRating: number): RatingStep => ({
  contestName: `Round ${String(at)}`,
  ratingUpdateTimeSeconds: at,
  oldRating,
  newRating,
});
const old = [step(10, 0, 1390), step(20, 1390, 1574)];
const seen = firstRecord(1574, 1574, 100);
describe('rank up record', () => {
  it.each([
    [-20, 0],
    [1199, 0],
    [1200, 1200],
    [1599, 1400],
    [1600, 1600],
    [3999, 3000],
    [4000, 4000],
  ])('gives %i the rank from %i', (r, f) => {
    expect(rankFloor(r)).toBe(f);
  });
  it('only saves the rank on the first start', () => {
    expect(mayBePromoted(seen, 1574)).toBe(false);
    expect(promotionOf(seen, old, 1).show).toBeNull();
  });
  it('shows an upgrade once', () => {
    const history = [...old, step(200, 1574, 1612)];
    const { record, show } = promotionOf(seen, history, 5);
    expect(show).toMatchObject({ was: 1574, now: 1612, from: 1400, to: 1600, contest: 'Round 200', shownAt: 5 });
    expect(promotionOf(record, history, 6).show).toBeNull();
  });
  it('stays silent when ratings are taken back and given again', () => {
    const { record } = promotionOf(seen, [...old, step(200, 1574, 1612)], 5);
    expect(promotionOf(record, old, 6)).toEqual({ record, show: null });
    expect(promotionOf(record, [...old, step(300, 1574, 1609)], 7).show).toBeNull();
  });
  it('shows nothing when the rating is taken back before the page asks', () => {
    expect(promotionOf(seen, old, 5)).toEqual({ record: seen, show: null });
  });
  it('shows nothing for a lost rank or a rank won back', () => {
    const { record } = promotionOf(seen, [...old, step(200, 1574, 1612)], 5);
    expect(promotionOf(record, [...old, step(200, 1574, 1612), step(300, 1612, 1580)], 6).show).toBeNull();
    expect(
      promotionOf(record, [...old, step(200, 1574, 1612), step(300, 1612, 1580), step(400, 1580, 1650)], 7).show,
    ).toBeNull();
  });
  it('notes in silence a rank that was reached before the installation and lost', () => {
    const record = firstRecord(1580, null, 100);
    const result = promotionOf(record, [step(10, 0, 1610), step(20, 1610, 1580), step(200, 1580, 1620)], 5);
    expect(result).toEqual({ record: { ...record, best: 1600 }, show: null });
  });
  it('shows the last rank of a jump over several', () => {
    expect(promotionOf(seen, [...old, step(200, 1574, 1930)], 5).show).toMatchObject({ from: 1400, to: 1900 });
  });
  it('shows a first rating ever', () => {
    expect(promotionOf(firstRecord(null, null, 100), [step(200, 1400, 392)], 5).show).toMatchObject({
      was: 0,
      now: 392,
      from: null,
      to: 0,
    });
  });
  it('keeps the button three days while the rank is held, then the quiet entry', () => {
    const { record } = promotionOf(seen, [...old, step(200, 1574, 1612)], 5);
    expect(replayPlace(record, 1612, 6)).toBe('button');
    expect(replayPlace(record, 1580, 6)).toBe('quiet');
    expect(replayPlace(record, 1612, 5 + REPLAY_BUTTON_MS)).toBe('quiet');
    expect(replayPlace(seen, 1574, 6)).toBe('none');
  });
});
