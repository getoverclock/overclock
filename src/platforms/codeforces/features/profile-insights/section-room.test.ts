import { contestNamesOnPage, isWithoutSubmissionsOnPage, roomStyle } from './section-room';

const graphPage = (rows: string): string =>
  `<div class="roundbox"><div id="usersRatingGraphPlaceholder"></div></div><script>data.push(${rows});</script>`;

describe('contestNamesOnPage', () => {
  it('reads the rated contests of the graph and leaves out the rows of the unrated ones', () => {
    document.body.innerHTML = graphPage(
      '[[1, 1500, 10, "Round 1 (Div. 2)", "", 5, 7], [2, 1500, 11, "Round 2 (Div. 2)", "", 0, -1]]',
    );
    expect(contestNamesOnPage()).toEqual(['Round 1 (Div. 2)']);
  });

  it('names no contest on a page without the graph, and does not guess when the data cannot be read', () => {
    document.body.innerHTML = '';
    expect(contestNamesOnPage()).toEqual([]);
    document.body.innerHTML = graphPage('[[broken]]');
    expect(contestNamesOnPage()).toBeNull();
  });
});

describe('isWithoutSubmissionsOnPage', () => {
  const calendar = (items: string): string =>
    `<div class="_UserActivityFrame_frame"></div><script>calendar({ data: {${items}} })</script>`;

  it('is true only where the calendar is there and has no day, for a person without a rated contest', () => {
    document.body.innerHTML = calendar('');
    expect(isWithoutSubmissionsOnPage([])).toBe(true);
    expect(isWithoutSubmissionsOnPage(['Round 1'])).toBe(false);
    document.body.innerHTML = calendar('"2026-12-19": { items: [2, 3] }');
    expect(isWithoutSubmissionsOnPage([])).toBe(false);
    document.body.innerHTML = '';
    expect(isWithoutSubmissionsOnPage([])).toBe(false);
  });
});

describe('roomStyle', () => {
  const base = { handle: 'someone', viewingSelf: false, contests: null, isPaired: false, isEmpty: false };
  const height = (style: Record<string, string>): number => Number.parseInt(style['--h'] ?? '');

  it('gives the tracker a row per contest up to five, and the most where the contests are not known', () => {
    const rooms = [0, 1, 5, 6, 300].map((count) =>
      height(roomStyle('contests', { ...base, contests: Array<string>(count).fill('Round (Div. 2)') })),
    );
    expect(rooms[1]).toBeGreaterThan(rooms[0] ?? 0);
    expect(rooms[2]).toBe((rooms[1] ?? 0) + 160);
    expect(rooms[3]).toBeGreaterThan(rooms[2] ?? 0);
    expect(rooms[4]).toBe(rooms[3]);
    expect(height(roomStyle('contests', base))).toBe(rooms[4]);
  });

  it('gives a person who never submitted low sections at every width', () => {
    for (const id of ['contests', 'upsolve', 'solved'] as const) {
      const rooms = Object.values(roomStyle(id, { ...base, contests: [], isPaired: true, isEmpty: true }));
      expect(rooms).toHaveLength(4);
      for (const room of rooms) expect(Number.parseInt(room)).toBeLessThan(120);
    }
    const own = { ...base, viewingSelf: true, contests: [], isEmpty: true };
    expect(height(roomStyle('upsolve', own))).toBeLessThan(height(roomStyle('contests', own)));
  });

  it('gives the strengths the room of their charts only from the contests they need', () => {
    const room = (count: number): number =>
      height(roomStyle('strengths', { ...base, contests: Array<string>(count).fill('Round (Div. 2)') }));
    expect(room(4)).toBe(room(0));
    expect(room(5)).toBeGreaterThan(room(4));
    expect(height(roomStyle('strengths', base))).toBeGreaterThanOrEqual(room(300));
  });
});
