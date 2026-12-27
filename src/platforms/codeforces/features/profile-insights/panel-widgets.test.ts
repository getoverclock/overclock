import { countTicks, errorMessage, formatCount, ratingBadge } from './panel-widgets';

describe('countTicks', () => {
  it('uses at most 5 ticks on a round step', () => {
    expect(countTicks(4)).toEqual([1, 2, 3, 4]);
    expect(countTicks(23)).toEqual([5, 10, 15, 20]);
    expect(countTicks(240)).toEqual([50, 100, 150, 200]);
    expect(countTicks(9000)).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000]);
  });
});

describe('formatCount', () => {
  it('shortens thousands', () => {
    expect(formatCount(950)).toBe('950');
    expect(formatCount(1520)).toBe('1.5k');
    expect(formatCount(23_400)).toBe('23k');
  });
});

describe('errorMessage', () => {
  it('reads errors and stringifies anything else', () => {
    expect(errorMessage(new Error('offline'))).toBe('offline');
    expect(errorMessage('timeout')).toBe('timeout');
  });
});

describe('ratingBadge', () => {
  it('shows the number, the level or the hidden mark', () => {
    expect(ratingBadge(1700, 'shown').textContent).toBe('1700');
    expect(ratingBadge(1700, 'color').outerHTML).not.toContain('1700');
    expect(ratingBadge(1700, 'color').title).toBe('Expert level');
    expect(ratingBadge(1700, 'hidden').outerHTML).not.toContain('1700');
  });

  it('keeps N/A for an unrated problem in the color mode', () => {
    expect(ratingBadge(0, 'color').textContent).toBe('N/A');
  });
});
