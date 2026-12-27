import { dayKey, lastYearRange, readActivityDays } from '@/platforms/codeforces/activity-days';

import { currentStreak, drawHeatmap, fitHeatmap, heatmapCellSize, heatmapWeeks } from './activity-heatmap';

const SCRIPT = `$('#userActivityGraph').empty().calendar_yearview_blocks({
  data: {
    "2026-12-19": {
      items: [
        4
      ]
    },
    "2026-12-18": { items: [ 1 ] },
    "2025-01-02": {items:[2]},
  },
  start_monday: false,
});`;

describe('readActivityDays', () => {
  it('reads each date and the level of its first item from the calendar script', () => {
    expect([...readActivityDays(SCRIPT)]).toEqual([
      ['2026-12-19', 4],
      ['2026-12-18', 1],
      ['2025-01-02', 2],
    ]);
  });

  it('reads no days from a script without data', () => {
    expect(readActivityDays('renderCalendar();').size).toBe(0);
  });
});

describe('heatmapWeeks', () => {
  const today = new Date(2026, 11, 20);

  it('shows 53 weeks in the default view, Sunday first, the last one holding today', () => {
    const weeks = heatmapWeeks(...lastYearRange(today));
    expect(weeks).toHaveLength(53);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0]?.[0]?.getDay()).toBe(0);
    expect(weeks.at(-1)?.some((day) => day && dayKey(day) === '2026-12-20')).toBe(true);
  });

  it('leaves the days after today empty in the last week', () => {
    const wednesday = new Date(2026, 11, 16);
    const last = heatmapWeeks(...lastYearRange(wednesday)).at(-1) ?? [];
    expect(last.map((day) => (day ? dayKey(day) : null))).toEqual([
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      null,
      null,
      null,
    ]);
  });

  it('runs a picked year from Jan 1 to Dec 31', () => {
    const weeks = heatmapWeeks(new Date(2024, 0, 1), new Date(2024, 11, 31));
    const days = weeks.flat().filter((day) => day !== null);
    expect(dayKey(days[0] ?? new Date(0))).toBe('2024-01-01');
    expect(dayKey(days.at(-1) ?? new Date(0))).toBe('2024-12-31');
    expect(days).toHaveLength(366);
    expect(weeks[0]?.[0]).toBeNull();
    expect(weeks.length).toBeGreaterThanOrEqual(53);
    expect(weeks.length).toBeLessThanOrEqual(54);
  });
});

describe('heatmapCellSize', () => {
  it.each([
    [1232 - 52, 53, 19],
    [1272 - 52, 53, 20],
  ])('fits whole cells with a 3 px gap in a %i px grid of %i weeks', (width, columns, cell) => {
    expect(heatmapCellSize(width, columns)).toEqual({ cell, gap: 3 });
  });

  it('never lets the columns and gaps exceed the width', () => {
    for (let width = 300; width <= 1400; width += 7) {
      for (const columns of [53, 54]) {
        const { cell, gap } = heatmapCellSize(width, columns);
        expect(Number.isInteger(cell)).toBe(true);
        expect(columns * cell + (columns - 1) * gap).toBeLessThanOrEqual(width);
      }
    }
  });

  it('switches to a 2 px gap when the cell would be under 12 px', () => {
    expect(heatmapCellSize(600, 53)).toEqual({ cell: 9, gap: 2 });
  });
});

describe('currentStreak', () => {
  const days = new Map([
    ['2026-12-17', 1],
    ['2026-12-18', 2],
    ['2026-12-19', 3],
  ]);

  it('counts the days in a row that end yesterday', () => {
    expect(currentStreak(days, new Date(2026, 11, 20))).toBe(3);
  });

  it('counts the days in a row that end today', () => {
    expect(currentStreak(days, new Date(2026, 11, 19))).toBe(3);
  });

  it('is zero when neither today nor yesterday has activity', () => {
    expect(currentStreak(days, new Date(2026, 11, 22))).toBe(0);
  });
});

describe('the grid of days on a phone', () => {
  const today = new Date(2026, 11, 23);
  let width = 0;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.className === 'oc-heat-scroll' ? width - 44 : width;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const draw = (from: Date, to: Date): { root: HTMLElement; scroller: HTMLElement } => {
    const root = document.createElement('div');
    drawHeatmap(root, { days: new Map(), from, to, today });
    fitHeatmap(root);
    const scroller = root.querySelector<HTMLElement>('.oc-heat-scroll');
    if (!scroller) throw new Error('the weeks have no box to scroll in');
    return { root, scroller };
  };

  it.each([308, 342, 579])('keeps a day of 8 px and scrolls the weeks at %i px', (px) => {
    width = px;
    const { root, scroller } = draw(...lastYearRange(today));
    expect(root.style.getPropertyValue('--oc-heat-cell')).toBe('8px');
    expect(root.style.getPropertyValue('--oc-heat-gap')).toBe('2px');
    expect(root.hasAttribute('data-oc-heat-scrolls')).toBe(true);
    expect([scroller.tabIndex, scroller.getAttribute('aria-label'), root.getAttribute('role')]).toEqual([
      0,
      'Weeks',
      'group',
    ]);
    // 53 weeks of 10 px without the last gap.
    expect(scroller.scrollLeft).toBe(528 - (px - 44));
    expect(scroller.querySelector('.oc-heat-months')).not.toBeNull();
    expect(scroller.querySelector('.oc-heat-days')).toBeNull();
  });

  it('fits every week and takes no focus from 580 px on', () => {
    width = 580;
    const { root, scroller } = draw(...lastYearRange(today));
    expect(root.style.getPropertyValue('--oc-heat-cell')).toBe('8px');
    expect(root.hasAttribute('data-oc-heat-scrolls')).toBe(false);
    expect(scroller.hasAttribute('tabindex')).toBe(false);
  });

  it('opens this year at the week of today, and an older year at its end', () => {
    width = 308;
    const autumn = new Date(2026, 8, 16);
    const root = document.createElement('div');
    drawHeatmap(root, { days: new Map(), from: new Date(2026, 0, 1), to: new Date(2026, 11, 31), today: autumn });
    fitHeatmap(root);
    // September 16 is in the 38th week, which ends at 378 px.
    expect(root.querySelector('.oc-heat-scroll')?.scrollLeft).toBe(378 - 264);
    expect(draw(new Date(2025, 0, 1), new Date(2025, 11, 31)).scroller.scrollLeft).toBe(528 - 264);
  });

  it('keeps the place of the reader when the width changes, and gives the box back when the weeks fit', () => {
    width = 308;
    const { root, scroller } = draw(...lastYearRange(today));
    scroller.scrollLeft = 50;
    width = 342;
    fitHeatmap(root);
    expect(scroller.scrollLeft).toBe(50);
    width = 900;
    fitHeatmap(root);
    expect(root.hasAttribute('data-oc-heat-scrolls')).toBe(false);
    expect([scroller.hasAttribute('tabindex'), root.getAttribute('role')]).toEqual([false, 'img']);
  });
});
