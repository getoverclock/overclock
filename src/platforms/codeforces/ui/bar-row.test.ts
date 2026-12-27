import { rowRoom, type RowSizes, tabsThatMoveIntoMore } from './bar-row';

const tab = (priority: string, width = 60): { priority: string; width: number } => ({ priority, width });
// Home, Top, Contests, Gym, Problemset, Edu, Calendar: 7 tabs of 60 px with 2 px gaps take 432 px.
const ROW = [tab('1b'), tab('2'), tab('1'), tab('2'), tab('1'), tab('3'), tab('3')];

describe('tabsThatMoveIntoMore', () => {
  it('moves nothing while the row fits, and allows half a pixel of rounding', () => {
    expect(tabsThatMoveIntoMore(ROW, 432, 2, 70, false)).toEqual(new Set());
    expect(tabsThatMoveIntoMore(ROW, 431.5, 2, 70, false)).toEqual(new Set());
  });

  it('counts More once a tab moves, so a row 1 px too wide gives up two tabs of the lowest priority', () => {
    // Without Calendar the row is 370 px, plus 2 + 70 px for More: 442 px. Without Edu too: 380 px.
    expect(tabsThatMoveIntoMore(ROW, 431, 2, 70, false)).toEqual(new Set([6, 5]));
  });

  it('moves the rightmost tab of a priority first, then the next priority', () => {
    // Lowest first: Calendar, Edu (3), then Gym before Top (2), then Home (1b), then Problemset before Contests (1).
    expect(tabsThatMoveIntoMore(ROW, 320, 2, 70, false)).toEqual(new Set([6, 5, 3]));
    expect(tabsThatMoveIntoMore(ROW, 300, 2, 70, false)).toEqual(new Set([6, 5, 3, 1]));
    expect(tabsThatMoveIntoMore(ROW, 240, 2, 70, false)).toEqual(new Set([6, 5, 3, 1, 0]));
    expect(tabsThatMoveIntoMore(ROW, 140, 2, 70, false)).toEqual(new Set([6, 5, 3, 1, 0, 4]));
  });

  it('counts More from the start when the user keeps tabs in it', () => {
    expect(tabsThatMoveIntoMore(ROW, 442, 2, 70, true)).toEqual(new Set([6]));
    expect(tabsThatMoveIntoMore(ROW, 504, 2, 70, true)).toEqual(new Set());
  });

  it('moves every tab when not even the last one fits', () => {
    expect(tabsThatMoveIntoMore(ROW, 0, 2, 70, false).size).toBe(ROW.length);
  });
});

describe('rowRoom', () => {
  const sizes: RowSizes = {
    navToTools: 700,
    barInner: 1000,
    widest: 1300,
    home: 100,
    tools: 200,
    gap: 12,
    navPadding: 8,
  };

  it('gives a row at the start everything up to the tools', () => {
    expect(rowRoom('start', sizes)).toBe(700 - 12 - 8);
  });

  it('keeps a centred row clear of the wider side on both sides', () => {
    expect(rowRoom('center', sizes)).toBe(1000 - 2 * 200 - 2 * 12 - 8);
    expect(rowRoom('center', { ...sizes, home: 260 })).toBe(1000 - 2 * 260 - 2 * 12 - 8);
  });

  it('measures a bar as wide as its content by the window, not by the bar, so its tabs come back', () => {
    expect(rowRoom('hug', sizes)).toBe(1300 - 100 - 200 - 2 * 12 - 8);
    expect(rowRoom('hug', { ...sizes, home: 0 })).toBe(1300 - 200 - 12 - 8);
    expect(rowRoom('hug', { ...sizes, barInner: 300, navToTools: 100 })).toBe(rowRoom('hug', sizes));
  });
});
