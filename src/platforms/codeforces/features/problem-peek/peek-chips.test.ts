import { describe, expect, it } from 'vitest';

import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { rankColor } from '@/platforms/codeforces/ranks';
import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { type PeekData, statusChips } from './peek-chips';

const problem: ProblemsetProblem = {
  key: '4A',
  contestId: 4,
  index: 'A',
  name: 'Watermelon',
  rating: 1400,
  tags: ['math'],
  solvedCount: 100,
};

function chips(settings: Partial<Settings>, progress: PeekData['progress'] = new Map()): HTMLElement {
  return statusChips('4A', {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    problems: new Map([['4A', problem]]),
    progress,
    ability: { m: 1500, v: 3600, tl: Date.now() / 1000 },
  });
}

describe('peek status chips', () => {
  it('say "Not tried yet" only when the submissions are known', () => {
    expect(chips({}).textContent).toContain('Not tried yet');
    expect(chips({}, null).textContent).not.toContain('Not tried yet');
  });

  it('render no rating and no control that reveals it while ratings are hidden', () => {
    const root = chips({ ratingDisplay: 'hidden', solveChance: true });
    expect(root.innerHTML).not.toContain('1400');
    expect(root.textContent).not.toContain('chance');
    expect(root.querySelector('.oc-veil:not(.oc-veil--tags)')).toBeNull();
  });

  it('render the level of the rating in the color mode, without the number or a chance', () => {
    const root = chips({ ratingDisplay: 'color', solveChance: true });
    expect(root.querySelector('.oc-badge.oc-rating-level')?.getAttribute('aria-label')).toBe('Specialist level');
    expect(root.innerHTML).not.toContain('1400');
    expect(root.textContent).not.toContain('chance');
  });

  it('render the number in its rank color, on a badge that no chip rule recolors', () => {
    const rating = chips({}).querySelector<HTMLElement>('.oc-badge.oc-peek-rating');
    expect(rating?.textContent).toBe('1400');
    expect(rating?.style.getPropertyValue('--rank')).toBe(rankColor(1400));
    expect(rating?.classList.contains('oc-chip')).toBe(false);
  });

  it('show the solve chance only while the setting is on', () => {
    expect(chips({}).textContent).not.toContain('solve chance');
    expect(chips({ solveChance: true }).textContent).toContain('solve chance');
  });
});
