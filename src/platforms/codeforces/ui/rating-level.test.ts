import { DEFAULT_SETTINGS } from '@/settings/settings';

import { ratingDisplayOf, ratingLevelChip, ratingLevelName, ratingRangeFor } from './rating-level';

describe('rating level', () => {
  it.each([
    [800, 'Newbie level'],
    [1200, 'Pupil level'],
    [1400, 'Specialist level'],
    [1600, 'Expert level'],
    [1900, 'Candidate Master level'],
    [2100, 'Master level'],
    [2400, 'Grandmaster level'],
    [3000, 'Legendary Grandmaster level'],
  ])('names %i as %s', (rating, name) => {
    expect(ratingLevelName(rating)).toBe(name);
  });

  it('gives ranks of one color one name, so 2300 alone does not name its rating', () => {
    expect(ratingLevelName(2300)).toBe('Master level');
    expect(ratingLevelName(2600)).toBe('Grandmaster level');
  });

  it('draws a chip without the number, with the level as tooltip and accessible name', () => {
    const chip = ratingLevelChip(1700);
    expect(chip.textContent).toBe('');
    expect(chip.title).toBe('Expert level');
    expect(chip.getAttribute('aria-label')).toBe('Expert level');
    expect(chip.getAttribute('role')).toBe('img');
    expect(chip.outerHTML).not.toContain('1700');
    expect(ratingLevelChip(1700, { estimated: true }).title).toBe('Expert level, estimated');
  });

  it('writes the word on the chip of the lowest level, whose grey alone reads as a placeholder', () => {
    expect(ratingLevelChip(1100).textContent).toBe('Newbie');
    expect(ratingLevelChip(1200).textContent).toBe('');
  });

  it.each([
    [1300, 1600, 1200, 1800],
    [1500, 1500, 1400, 1500],
    [800, 1100, 800, 1100],
    [2300, 2400, 2100, 2900],
    [800, 3500, 800, 3500],
  ])('widens %i to %i to whole levels unless numbers show', (low, high, from, to) => {
    expect(ratingRangeFor({ ratingDisplay: 'color' }, low, high)).toEqual([from, to]);
    expect(ratingRangeFor({ ratingDisplay: 'hidden' }, low, high)).toEqual([from, to]);
    expect(ratingRangeFor({ ratingDisplay: 'shown' }, low, high)).toEqual([low, high]);
  });

  it('shows the rating of a solved problem in full only when the user reveals ratings after a solve', () => {
    const color = { ...DEFAULT_SETTINGS, ratingDisplay: 'color' } as const;
    expect(ratingDisplayOf(color, false)).toBe('color');
    expect(ratingDisplayOf(color, true)).toBe('shown');
    expect(ratingDisplayOf({ ...color, revealAfterSolve: false }, true)).toBe('color');
  });
});
