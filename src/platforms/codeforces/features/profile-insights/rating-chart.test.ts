import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { DEFAULT_SETTINGS, type RatingDisplay } from '@/settings/settings';

import type { ProfilePanel } from './panel-state';
import { bucketProblemsUnsolvedFirst, ratingSection } from './rating-chart';

const problem = (key: string, solvedAt: number, lastAt: number): ProblemProgress => ({
  key,
  contestId: 1,
  index: 'A',
  name: key,
  rating: 1400,
  tags: [],
  problemsetName: undefined,
  solvedAt,
  tries: 1,
  triesBeforeAc: 1,
  lastAt,
  contestSolve: false,
  lastVerdict: solvedAt ? 'OK' : 'WRONG_ANSWER',
});

describe('bucketProblemsUnsolvedFirst', () => {
  it('lists unsolved problems first by latest attempt, then solved ones by latest solve', () => {
    const list = [
      problem('solved-old', 100, 100),
      problem('tried-old', 0, 50),
      problem('solved-new', 300, 300),
      problem('tried-new', 0, 400),
    ];
    expect(bucketProblemsUnsolvedFirst(list).map((p) => p.key)).toEqual([
      'tried-new',
      'tried-old',
      'solved-new',
      'solved-old',
    ]);
  });
});

describe('ratingSection', () => {
  const tried = [problem('open-a', 0, 10), problem('open-b', 0, 20), problem('open-c', 0, 30)];
  const solved = [problem('done', 100, 100)];
  const draw = (ratingDisplay: RatingDisplay): HTMLElement => {
    const summary = { problems: [...tried, ...solved] };
    const panel = {
      handle: 'me',
      signedInHandle: 'me',
      viewingSelf: true,
      data: { sum: summary, me: null },
      ui: { selectedBucket: 1400 },
      settings: { ...DEFAULT_SETTINGS, ratingDisplay },
    } as unknown as ProfilePanel;
    const root = document.createElement('div');
    root.append(...ratingSection(panel, solved, tried, false));
    return root;
  };

  it('places an unsolved problem on its exact bar only while numbers show', () => {
    expect(draw('shown').innerHTML).toContain('3 tried and not solved');
    for (const mode of ['color', 'hidden'] as const) expect(draw(mode).innerHTML).not.toContain('tried and not solved');
  });

  it('groups unsolved problems by level in the color mode and leaves them out while hidden', () => {
    const color = draw('color');
    expect(color.querySelector('[data-oc-level-group]')?.textContent).toContain('open-a');
    expect(color.querySelector('.oc-drawer:not([data-oc-level-group])')?.textContent).not.toContain('open-a');
    expect(color.innerHTML).toContain('tags=1400-1500');
    const hidden = draw('hidden');
    expect(hidden.textContent).toContain('done');
    expect(hidden.textContent).not.toContain('open-a');
  });
});
