import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { addressWithoutRatingHints, syncNativeRatingLevels } from '.';

const chips = (): string[] =>
  [...document.querySelectorAll('.oc-rating-level')].map((chip) => chip.getAttribute('title') ?? '');
const sync = (settings: Partial<Settings>): void => {
  syncNativeRatingLevels({ ...DEFAULT_SETTINGS, ...settings });
};

describe('native problem ratings in the color mode', () => {
  beforeEach(() => {
    document.body.innerHTML = `<table class="problems">
      <tr><td><span class="ProblemRating">2600</span></td></tr>
      <tr class="accepted-problem"><td><span class="ProblemRating">800</span></td></tr>
      <tr><td></td></tr></table>
      <div id="sidebar"><div class="roundbox"><span class="tag-box" title="Difficulty" data-oc-rating-tag="">
        *1700
      </span></div></div>`;
  });

  it('puts one chip after each rating, leaves unrated rows empty and shows solved ratings in full', () => {
    sync({ ratingDisplay: 'color' });
    sync({ ratingDisplay: 'color' });
    expect(chips()).toEqual(['Grandmaster level', 'Expert level']);
    sync({ ratingDisplay: 'color', revealAfterSolve: false });
    expect(chips()).toEqual(['Grandmaster level', 'Newbie level', 'Expert level']);
  });

  it('leaves the page as Codeforces drew it while ratings are shown', () => {
    const native = document.body.innerHTML;
    sync({ ratingDisplay: 'color' });
    sync({ ratingDisplay: 'hidden' });
    sync({ ratingDisplay: 'shown' });
    expect(document.body.innerHTML).toBe(native);
  });

  it('marks each hidden rating of a list, so its cell does not read as "not rated"', () => {
    sync({ ratingDisplay: 'color' });
    sync({ ratingDisplay: 'hidden' });
    expect(chips()).toEqual([]);
    const marks = [...document.querySelectorAll('.oc-rating-hidden')];
    expect(marks.map((mark) => mark.closest('tr')?.rowIndex)).toEqual([0]);
  });
});

describe('addressWithoutRatingHints', () => {
  const address = (search: string, ratingDisplay: Settings['ratingDisplay']): string | null =>
    addressWithoutRatingHints('/problemset', search, { ratingDisplay });

  it('drops an order by rating, and only that, while ratings are hidden', () => {
    expect(address('?order=BY_RATING_ASC&tags=dp', 'hidden')).toBe('/problemset?tags=dp');
    expect(address('?order=BY_RATING_DESC', 'hidden')).toBe('/problemset');
    expect(address('?order=BY_SOLVED_DESC', 'hidden')).toBeNull();
    expect(address('', 'hidden')).toBeNull();
    expect(address('?order=BY_RATING_ASC', 'color')).toBeNull();
  });

  it('widens a typed range to whole levels once, unless numbers show', () => {
    expect(address('?tags=dp,1300-1600', 'color')).toBe('/problemset?tags=dp%2C1200-1800');
    expect(address('?tags=1500-1500', 'hidden')).toBe('/problemset?tags=1400-1500');
    expect(address('?tags=1950-', 'color')).toBe('/problemset?tags=1900-');
    expect(address('?tags=-1500', 'hidden')).toBeNull();
    expect(address('?tags=-1450,dp', 'hidden')).toBe('/problemset?tags=-1500%2Cdp');
    expect(address('?tags=dp,1200-1800', 'color')).toBeNull();
    expect(address('?tags=dp', 'color')).toBeNull();
    expect(address('?tags=1300-1600', 'shown')).toBeNull();
  });
});
