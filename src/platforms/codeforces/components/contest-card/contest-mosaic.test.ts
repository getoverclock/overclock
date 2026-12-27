import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { parseContestName } from '@/platforms/codeforces/contest-name';

import type { ContestFacts } from './contest-facts';
import { type ContestMosaic, contestMosaic, inBoardOrder, type TileShape, tileShapes } from './contest-mosaic';

const NOW = Date.UTC(2026, 11, 19, 16);
const HOUR = 3_600_000;

/** Columns of 24, and rows, as contest-mosaic.css gives them to a wide list. */
const SIZES: Readonly<Record<TileShape, readonly [width: number, rows: number]>> = {
  alone: [24, 1],
  lead: [13, 2],
  tall: [11, 2],
  side: [11, 1],
  half: [12, 1],
  third: [8, 1],
};

/** Lays the cards out as the grid does and gives the cells that stay empty or are filled twice. */
function badCells(shapes: readonly TileShape[]): number {
  const cells = new Map<string, number>();
  let row = 0;
  let column = 0;
  const isFree = (atRow: number, from: number, width: number): boolean =>
    Array.from({ length: width }, (_, at) => cells.has(`${String(atRow)}:${String(from + at)}`)).every((used) => !used);
  for (const shape of shapes) {
    const [width, rows] = SIZES[shape];
    while (column + width > 24 || !isFree(row, column, width)) {
      column++;
      if (column + width > 24) {
        column = 0;
        row++;
      }
    }
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < width; x++) {
        const cell = `${String(row + y)}:${String(column + x)}`;
        cells.set(cell, (cells.get(cell) ?? 0) + 1);
      }
    column += width;
  }
  const height = Math.max(...[...cells.keys()].map((cell) => Number(cell.split(':')[0]))) + 1;
  return height * 24 - cells.size + [...cells.values()].filter((times) => times > 1).length;
}

const link = (handle: string): HTMLAnchorElement =>
  Object.assign(document.createElement('a'), { href: `/profile/${handle}`, textContent: handle });

const contest = (change: Partial<ContestFacts> & { readonly raw?: string } = {}): ContestFacts => {
  const { raw = 'Codeforces Round 1142 (Div. 2)', ...rest } = change;
  return {
    id: 1,
    name: parseContestName(raw),
    phase: 'open',
    registered: false,
    day: 'Tue, Dec 22',
    clock: '20:05',
    length: '2h',
    people: '841',
    peopleHref: '/contestRegistrants/1',
    writers: [],
    registerHref: '/contestRegistration/1',
    ownAction: [],
    startsAt: NOW + 5 * HOUR,
    endsAt: NOW + 7 * HOUR,
    opensAt: null,
    closesAt: NOW + 4 * HOUR,
    stateWords: '',
    stateEndsAt: null,
    standings: null,
    virtualHref: null,
    extraRegistration: null,
    ...rest,
  };
};

describe('the shapes of the cards of Board', () => {
  it.each(Array.from({ length: 16 }, (_, at) => at + 1))('fill the rectangle for %d contests', (count) => {
    const shapes = tileShapes(count);
    expect(shapes).toHaveLength(count);
    expect(badCells(shapes)).toBe(0);
  });

  it('are none for no contest', () => {
    expect(tileShapes(0)).toEqual([]);
  });

  it('never give a later row wider cards than a nearer one', () => {
    for (let count = 4; count <= 12; count++) {
      const widths = tileShapes(count)
        .filter((shape) => shape === 'half' || shape === 'third')
        .map((shape) => SIZES[shape][0]);
      expect(widths).toEqual(widths.toSorted((a, b) => b - a));
    }
  });
});

describe('the order of the cards', () => {
  it('has the lead first and then the time of the start, with a running one that has no time before all', () => {
    const at = (id: number, startsAt: number | null, phase: ContestFacts['phase'] = 'open'): ContestFacts =>
      contest({ id, startsAt, phase, endsAt: null });
    const lead = at(4, NOW + 4 * HOUR);
    const list = [at(3, NOW + 3 * HOUR), lead, at(9, null), at(1, null, 'running'), at(2, NOW - HOUR)];
    expect(inBoardOrder(list, lead, NOW).map(({ id }) => id)).toEqual([4, 1, 2, 3, 9]);
  });
});

describe('the cards of Board', () => {
  let mosaic: ContestMosaic;
  const onDrawn = vi.fn();
  const cards = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.oc-contest-tile')];
  const ids = (): (string | undefined)[] => cards().map((card) => card.dataset.contest);
  const words = (selector: string, card = cards()[0]): string | undefined =>
    card?.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();
  const buttons = (card = cards()[0]): (string | null)[][] =>
    [...(card?.querySelectorAll('.oc-button') ?? [])].map((button) => [
      button.textContent,
      button.getAttribute('href'),
    ]);
  const four = [1, 2, 3, 4].map((id) => contest({ id, startsAt: NOW + id * HOUR, endsAt: NOW + (id + 2) * HOUR }));

  beforeEach(() => {
    localStorage.clear();
    onDrawn.mockClear();
    vi.useFakeTimers({ now: NOW });
    document.body.innerHTML = '<div id="rows"></div>';
    mosaic = contestMosaic(document.querySelector('#rows')!, onDrawn);
  });
  afterEach(() => {
    mosaic.remove();
    vi.useRealTimers();
  });

  it('stand before the rows, each contest once, and leave nothing behind', () => {
    mosaic.show(four);
    expect(document.querySelector('.oc-contest-mosaic')?.nextElementSibling?.id).toBe('rows');
    expect(ids()).toEqual(['1', '2', '3', '4']);
    expect(cards().map((card) => card.dataset.shape)).toEqual(tileShapes(4));
    mosaic.remove();
    expect(document.querySelector('.oc-contest-mosaic')).toBeNull();
    expect(document.querySelector('.oc-contest-tile')).toBeNull();
  });

  it('lead with the contest the person is registered for', () => {
    mosaic.show([...four.slice(0, 2), contest({ ...four[2], id: 3, phase: 'registered', registered: true }), four[3]!]);
    expect(ids()).toEqual(['3', '1', '2', '4']);
    expect(words('.oc-contest-registered')).toBe('Registered');
    expect(buttons()).toEqual([]);
  });

  it('keep the lead and the nodes when more contests come, and choose again when the search leaves it out', () => {
    mosaic.show(four.slice(0, 3));
    const [lead, second] = cards();
    mosaic.show(four);
    expect(cards()[0]).toBe(lead);
    expect(cards()[1]).toBe(second);
    mosaic.show(four.slice(2));
    expect(ids()).toEqual(['3', '4']);
    expect(document.querySelectorAll('[data-lead]')).toHaveLength(1);
    mosaic.show([]);
    expect(document.querySelector<HTMLElement>('.oc-contest-mosaic')?.hidden).toBe(true);
    mosaic.show(four);
    expect(ids()).toEqual(['1', '2', '3', '4']);
  });

  it('say of a round that runs how long it lasts, with Enter as the main button', () => {
    mosaic.show([
      contest({ phase: 'running', registered: true, startsAt: NOW - HOUR, endsAt: NOW + HOUR, registerHref: '' }),
    ]);
    expect(words('.oc-contest-tile__state')).toBe('Running now');
    expect(words('.oc-contest-tile__time')).toBe('1hleft');
    expect(buttons()).toEqual([
      ['Enter', '/contest/1'],
      ['Standings', '/contest/1/standings'],
    ]);
    expect(words('.oc-contest-tile__say')).toBe('You are registered');
  });

  it('say of a round in system testing what the page says, and lead to its results', () => {
    const tested = contest({
      id: 7,
      phase: 'testing',
      stateWords: 'System testing: 38%',
      startsAt: NOW - 3 * HOUR,
      endsAt: NOW - HOUR,
      standings: { words: 'Preliminary results', href: '/contest/7/standings' },
    });
    mosaic.show([...four, tested]);
    const card = cards().find((each) => each.dataset.contest === '7');
    expect(words('.oc-contest-tile__time', card)).toBe('System testing');
    expect(words('.oc-contest-tile__say', card)).toBe('38% judged');
    expect(buttons(card)).toEqual([['Preliminary results', '/contest/7/standings']]);
  });

  it('say on the last line when registration opens, and closed in the words of the page', () => {
    mosaic.show([
      ...four.slice(0, 2),
      contest({ id: 8, phase: 'waiting', startsAt: NOW + 9 * HOUR, opensAt: NOW + 2 * HOUR, closesAt: null }),
      contest({
        id: 9,
        phase: 'closed',
        startsAt: NOW + 9 * HOUR,
        closesAt: null,
        ownAction: [document.createTextNode('Registration closed')],
      }),
    ]);
    expect(words('.oc-contest-tile__foot .oc-contest-deadline', cards()[2])).toBe('Registration opens in 2h');
    expect(words('.oc-contest-tile__foot', cards()[3])).toBe('Registration closed');
    expect(buttons(cards()[2])).toEqual([]);
  });

  it('name every writer with the link of the page, and none when the page names none', () => {
    mosaic.show([contest({ writers: ['ann', 'bob', 'cat', 'dan'].map(link) }), contest({ id: 2 })]);
    expect([...cards()[0]!.querySelectorAll('.oc-contest-handles > a')].map((each) => each.textContent)).toEqual([
      'ann',
      'bob',
      'cat',
      'dan',
    ]);
    expect(cards()[1]?.querySelector('.oc-contest-writers')).toBeNull();
  });

  it('have the star of a friend beside a writer, as the row has', async () => {
    vi.useRealTimers();
    await friendStore.start('me', ['ann']);
    mosaic.show([contest({ writers: [Object.assign(link('ann'), { className: 'rated-user' })] })]);
    expect(document.querySelector('.oc-contest-handles > a')?.nextElementSibling?.localName).toBe('oc-friend-mark');
  });

  it('say on a small card when registration closes in the short words of the rows', () => {
    mosaic.show(four);
    expect(words('.oc-contest-tile__say', cards()[1])).toBe('Closes in 4h');
  });

  it('tell the photos about new cards only', () => {
    mosaic.show(four);
    mosaic.show(four.toReversed());
    expect(onDrawn).toHaveBeenCalledTimes(1);
  });

  it('turn a contest into a running one when its clock reaches the start', () => {
    mosaic.show(four);
    vi.advanceTimersByTime(HOUR + 2000);
    expect(words('.oc-contest-tile__state')).toBe('Running now');
    expect(cards()[0]?.dataset.shape).toBe('lead');
  });
});
