import { onProblemIdFormChanged, splitProblemId } from '@/platforms/codeforces/problem-id';

import { problemIdTiles } from './problem-id-tiles';
import { startSkinAdapters } from './scheduler';

const root = document.documentElement;
const ROW = (id: string, state = ''): string =>
  `<tr class="${state}"><td class="id">\n  <a href="/p/${id}">\n  ${id}\n  </a>\n</td><td><a>Name</a></td></tr>`;

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

let stop: () => void = () => undefined;

function draw(...rows: string[]): HTMLTableElement {
  document.body.innerHTML = `<table class="problems"><tbody><tr><th>#</th><th>Name</th></tr>${rows.join('')}</tbody></table>`;
  stop = startSkinAdapters([problemIdTiles]);
  return document.querySelector('table')!;
}

const links = (table: Element): HTMLElement[] => [...table.querySelectorAll<HTMLElement>('td.id > a')];
const states = (table: Element): (string | undefined)[] =>
  [...table.querySelectorAll<HTMLElement>('.oc-problem-tile')].map((tile) => tile.dataset.state);

beforeEach(() => {
  root.dataset.ocDs = 'overclock';
  root.dataset.ocProblemId = 'tile';
});

afterEach(async () => {
  stop();
  document.body.replaceChildren();
  delete root.dataset.ocProblemId;
  delete root.dataset.ocDs;
  await flush();
});

describe('the parts of a problem ID', () => {
  it.each([
    ['2294A', '2294', 'A'],
    ['4B', '4', 'B'],
    ['1999G2', '1999', 'G2'],
    ['C1', '', 'C1'],
    ['106905AB', '106905', 'AB'],
  ])('%s', (id, number, index) => {
    expect(splitProblemId(id)).toEqual({ number, index });
  });

  it.each(['100', '', '2294 A', '2294a'])('are not known in "%s"', (id) => {
    expect(splitProblemId(id)).toBeNull();
  });
});

describe('problem ID tiles', () => {
  it('put the letter in a tile with the solve state, and keep the text and its order', () => {
    const table = draw(ROW('2294A'), ROW('1999G2', 'rejected-problem'), ROW('2031D1', 'accepted-problem'), ROW('C1'));
    expect(links(table).map((link) => link.textContent)).toEqual(['2294A', '1999G2', '2031D1', 'C1']);
    expect([...table.querySelectorAll('.oc-problem-tile')].map((tile) => tile.textContent)).toEqual([
      'A',
      'G2',
      'D1',
      'C1',
    ]);
    expect(states(table)).toEqual(['untried', 'tried', 'solved', 'untried']);
    expect(links(table).map((link) => link.getAttribute('aria-label'))).toEqual([
      '2294A',
      '1999G2, tried, not solved',
      '2031D1, solved',
      'C1',
    ]);
    expect(links(table)[3]?.childElementCount).toBe(1);
  });

  it('mark the list of one contest from its first row on, as its ID column is placed otherwise', () => {
    expect(draw(ROW('A')).hasAttribute('data-oc-letter-ids')).toBe(true);
    stop();
    expect(draw(ROW('2294A')).hasAttribute('data-oc-letter-ids')).toBe(false);
  });

  it('draw a row that the parser adds later', async () => {
    const table = draw(ROW('2294A'));
    const later = document.createElement('table');
    later.innerHTML = ROW('4B', 'accepted-problem');
    const [row, cells] = [later.querySelector('tr')!, [...later.querySelectorAll('td')]];
    row.replaceChildren();
    table.tBodies[0]?.append(row);
    for (const cell of cells) row.append(cell);
    await flush();
    expect(states(table)).toEqual(['untried', 'solved']);
  });

  it('give the cell back as Codeforces wrote it in Plain, and draw again in Tile', async () => {
    const native = `<table>${ROW('2294A')}${ROW('4B', 'accepted-problem')}</table>`;
    const table = draw(ROW('2294A'), ROW('4B', 'accepted-problem'));
    const holder = document.createElement('div');
    holder.innerHTML = native;
    const cells = (node: Element): string[] => [...node.querySelectorAll('td.id')].map((cell) => cell.outerHTML);
    delete root.dataset.ocProblemId;
    await flush();
    expect(cells(table)).toEqual(cells(holder));
    root.dataset.ocProblemId = 'tile';
    await flush();
    expect(states(table)).toEqual(['untried', 'solved']);
  });

  it('leave nothing behind in Classic', async () => {
    const table = draw(ROW('2294A', 'accepted-problem'), ROW('100'));
    delete root.dataset.ocDs;
    delete root.dataset.ocProblemId;
    await flush();
    expect(table.outerHTML).not.toMatch(/oc-|aria-label/);
  });

  it('keep a whole table plain that holds an ID without a letter, whichever row it is in', () => {
    for (const rows of [
      [ROW('100'), ROW('101A')],
      [ROW('101A'), ROW('102B', 'accepted-problem'), ROW('100')],
    ]) {
      const table = draw(...rows);
      expect(states(table)).toEqual([]);
      expect(table.querySelector('[aria-label]')).toBeNull();
      expect(table.hasAttribute('data-oc-plain-ids')).toBe(true);
      stop();
    }
  });

  it('tell a view of a change once, until it stops', async () => {
    const redraw = vi.fn();
    const stopFollowing = onProblemIdFormChanged(redraw);
    delete root.dataset.ocProblemId;
    await flush();
    expect(redraw).toHaveBeenCalledTimes(1);
    stopFollowing();
    root.dataset.ocProblemId = 'tile';
    await flush();
    expect(redraw).toHaveBeenCalledTimes(1);
  });
});
