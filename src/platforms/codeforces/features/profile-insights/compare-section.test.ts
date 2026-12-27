import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { compareSection, compareSubtitle } from './compare-section';
import type { ProfilePanel } from './panel-state';

const solved = (count: number, rating: number): ProblemProgress[] =>
  Array.from({ length: count }, (_, i) => ({
    key: `${rating}-${i}`,
    rating,
    solvedAt: 1,
    name: 'x',
    tags: [],
  })) as never;

const panel = (theirs: ProblemProgress[], myRating: number | null): ProfilePanel =>
  ({
    handle: 'someone',
    signedInHandle: 'viewer',
    viewingSelf: false,
    settings: DEFAULT_SETTINGS,
    ui: { selectedBucket: null, seed: 1, expanded: {} },
    data: {
      sum: { problems: theirs },
      me: { problems: [] },
      ps: [],
      myHist: myRating === null ? [] : [{ newRating: myRating }],
      errors: {},
    },
  }) as unknown as ProfilePanel;

const text = (of: ProfilePanel): string =>
  compareSection(of)
    .map((node) => node?.textContent ?? '')
    .join('');

describe('compare section', () => {
  it('counts only problems near the level of the signed-in user', () => {
    const theirs = [...solved(24, 800), ...solved(7, 1500), ...solved(9, 2800)];
    expect(compareSubtitle(panel(theirs, 1500))).toBe('7 problems near your level, 1400 to 1700, most solved first');
  });

  it('lists nothing from fewer than 6 such problems, or without a rating', () => {
    const few = panel([...solved(24, 800), ...solved(5, 1500)], 1500);
    expect(compareSubtitle(few)).toBeNull();
    expect(text(few)).toBe('someone solved fewer than 6 problems near your level that you did not.');
    expect(text(panel(solved(24, 1300), null))).toBe(
      'Overclock has no rating for you, so it cannot tell which problems are near your level.',
    );
  });
});
