import { getProblemset, type ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import {
  PROBLEM_COLUMN_ATTRIBUTE,
  PROBLEM_COLUMNS_TABLE_ATTRIBUTE,
  unratedContestHintKey,
} from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { ratingParts, startContestPage } from './contest-page';

vi.mock('@/platforms/codeforces/api/queries', async (load) => ({ ...(await load<object>()), getProblemset: vi.fn() }));
vi.mock('./contest-solve-counts', () => ({ showContestSolveCounts: vi.fn() }));

const ability = { m: 1500, v: 3600, tl: Date.now() / 1000 };
const draw = (settings: Partial<Settings>, solved = false) =>
  ratingParts({ settings: { ...DEFAULT_SETTINGS, solveChance: true, ...settings } }, 1700, ability, solved);

describe('rating of a contest problem', () => {
  it('shows the number with the chance, only the level, or the hidden mark', () => {
    const shown = draw({});
    expect(shown.badge.textContent).toBe('1700');
    expect(shown.chance.textContent).toMatch(/^\d+%$/);
    const color = draw({ ratingDisplay: 'color' });
    expect(color.badge.hidden).toBe(false);
    expect(color.badge.querySelector('.oc-rating-level')?.getAttribute('title')).toBe('Expert level');
    expect(color.badge.outerHTML + color.chance.outerHTML).not.toMatch(/1700|%/);
    const hidden = draw({ ratingDisplay: 'hidden' });
    expect(hidden.badge.querySelector('.oc-rating-hidden')?.getAttribute('role')).toBe('img');
    expect(hidden.badge.outerHTML + hidden.chance.outerHTML).not.toMatch(/1700|%|level/);
  });

  it('follows a change of the setting', () => {
    const context = { settings: { ...DEFAULT_SETTINGS } };
    const parts = ratingParts(context, 1700, ability, false);
    context.settings = { ...DEFAULT_SETTINGS, ratingDisplay: 'color' };
    parts.draw();
    expect(parts.badge.textContent).toBe('');
    context.settings = { ...DEFAULT_SETTINGS };
    parts.draw();
    expect(parts.badge.textContent).toBe('1700');
  });
});

describe('the rating column of a contest', () => {
  const RATING = `[${PROBLEM_COLUMN_ATTRIBUTE}='rating']`;
  const open = async (): Promise<HTMLTableElement> => {
    history.replaceState(null, '', '/contest/2294');
    document.body.innerHTML = `<table class="problems" ${PROBLEM_COLUMNS_TABLE_ATTRIBUTE}="limits">
      <tr><th data-oc-col="id">#</th><th data-oc-col="name">Name</th></tr>
      <tr><td class="id" data-oc-col="id"><a>A</a></td><td data-oc-col="name">Domino</td></tr></table>`;
    await startContestPage({ settings: { ...DEFAULT_SETTINGS } }, { kind: 'contest', contestId: 2294 });
    return document.querySelector('table')!;
  };

  afterEach(() => {
    localStorage.clear();
  });

  it('comes in the visit in which Codeforces has published the ratings, not one visit later', async () => {
    localStorage.setItem(unratedContestHintKey(2294), '1');
    const problem = { contestId: 2294, index: 'A', rating: 800 } as ProblemsetProblem;
    vi.mocked(getProblemset).mockResolvedValue({ value: [problem], at: Date.now(), stale: false });
    expect((await open()).querySelector(`td${RATING}`)?.textContent).toBe('800');
  });

  it('is not taken from the next visit because the problems did not load', async () => {
    vi.mocked(getProblemset).mockRejectedValue(new Error('no answer'));
    await open();
    expect(localStorage.getItem(unratedContestHintKey(2294))).toBeNull();
  });
});
