import { onPageEvent } from './page-events';
import { followColumnMoves } from './table-column-moves';
import { COLUMN_ATTRIBUTE, columnCell, nameRowColumns, nameTableColumns, restoreColumns } from './table-columns';

const PROBLEM_HEAD =
  '<tr><th>#</th><th>Name</th><th>&nbsp;</th><th><a href="/problemset?order=BY_RATING_DESC">=</a></th><th>x</th></tr>';
const problemRow = (id: string): string =>
  `<tr><td class="id">${id}</td><td>Name ${id}</td><td class="act"></td><td>800</td><td>x5</td></tr>`;

function page(className: string, rows: string): HTMLTableElement {
  document.body.innerHTML = `<div class="datatable"><div><table class="${className}"><tbody>${rows}</tbody></table></div></div>`;
  return document.querySelector('table')!;
}

const names = (row: Element | undefined): (string | null)[] =>
  [...(row?.children ?? [])].map((cell) => cell.getAttribute(COLUMN_ATTRIBUTE));

/** What the script of Codeforces does with a drop. */
function moveColumn(table: HTMLTableElement, from: number, to: number): void {
  for (const row of table.rows) {
    const [cell, target] = [row.children[from]!, row.children[to]!];
    if (from < to) target.after(cell);
    else target.before(cell);
  }
}

function hideColumn(table: HTMLTableElement, at: number, display: string): void {
  for (const row of table.rows) (row.children[at] as HTMLElement).style.display = display;
}

const nextFrame = (): Promise<unknown> => new Promise((done) => requestAnimationFrame(done));

describe('the names of the columns', () => {
  it('come from the order of the server and stay on their cells after a move', () => {
    const table = page('problems', PROBLEM_HEAD + problemRow('1A') + problemRow('1B'));
    nameTableColumns(table);
    expect(names(table.rows[0])).toEqual(['id', 'name', 'act', 'rating', 'count']);
    expect(names(table.rows[2])).toEqual(['id', 'name', 'act', 'rating', 'count']);
    moveColumn(table, 4, 1);
    nameTableColumns(table);
    expect(names(table.rows[1])).toEqual(['id', 'count', 'name', 'act', 'rating']);
    expect(columnCell(table.rows[1], 'count')?.textContent).toBe('x5');
  });

  it('know a problem list without ratings and the columns of a standings table', () => {
    const favourites = page('problems', '<tr><th>#</th><th>Name</th><th></th><th>x</th></tr>');
    nameTableColumns(favourites);
    expect(names(favourites.rows[0])).toEqual(['id', 'name', 'act', 'count']);
    const standings = page(
      'standings',
      '<tr><th>#</th><th>Who</th><th>=</th><th>*</th><th><a href="/contest/1/problem/A">A</a></th></tr><tr><td>1</td><td>a</td><td>2</td><td></td><td problemid="1">+</td></tr>',
    );
    nameTableColumns(standings);
    expect(names(standings.rows[0])).toEqual(['rank', 'who', 'total', 'hacks', 'problem']);
    // Thousands of score cells carry the mark of Codeforces and get none of ours.
    expect(names(standings.rows[1])).toEqual(['rank', 'who', 'total', 'hacks', null]);
  });

  it('go to a row that the parser adds in two pieces', () => {
    const table = page('problems', PROBLEM_HEAD);
    const row = table.insertRow();
    row.innerHTML = '<td class="id">1A</td><td>Name</td>';
    nameRowColumns(row);
    expect(names(row)).toEqual(['id', 'name']);
    for (let cell = 0; cell < 3; cell++) row.insertCell();
    nameRowColumns(row);
    expect(names(row)).toEqual(['id', 'name', 'act', 'rating', 'count']);
  });

  it('skip a row with a cell over several columns and the cells Overclock adds', () => {
    const table = page('problems', `${PROBLEM_HEAD}<tr><td colspan="5">Nothing here</td></tr>${problemRow('1A')}`);
    nameTableColumns(table);
    expect(names(table.rows[1])).toEqual([null]);
    const own = document.createElement('td');
    columnCell(table.rows[2], 'name')?.after(own);
    nameRowColumns(table.rows[2]!);
    expect(own.hasAttribute(COLUMN_ATTRIBUTE)).toBe(false);
    expect(columnCell(table.rows[2], 'count')?.textContent).toBe('x5');
  });
});

describe('a row that arrives after a move', () => {
  it('takes the present order and the hidden columns', () => {
    const table = page('problems', PROBLEM_HEAD + problemRow('1A'));
    nameTableColumns(table);
    moveColumn(table, 4, 1);
    hideColumn(table, 3, 'none');
    const late = table.insertRow();
    late.innerHTML = '<td class="id">1B</td><td>Name</td><td class="act"></td><td>900</td><td>x1</td>';
    nameRowColumns(late);
    expect(names(late)).toEqual(names(table.rows[1]));
    expect([...late.children].map((cell) => (cell as HTMLElement).style.display)).toEqual(['', '', '', 'none', '']);
  });

  it('goes back with all others to the order of the server', () => {
    const table = page('problems', PROBLEM_HEAD + problemRow('1A'));
    nameTableColumns(table);
    const before = table.innerHTML;
    moveColumn(table, 0, 3);
    moveColumn(table, 4, 1);
    hideColumn(table, 2, 'none');
    restoreColumns(table);
    expect(table.innerHTML.replaceAll(' style=""', '')).toBe(before);
  });
});

describe('a drag of a head', () => {
  const send = (head: Element, type: string, init: MouseEventInit = {}): void => {
    head.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  };

  it('shows the dragged head and the edge where the column will stand, and leaves no mark', async () => {
    followColumnMoves();
    const table = page('problems', PROBLEM_HEAD + problemRow('1A'));
    const heads = [...table.rows[0]!.children];
    send(heads[3]!, 'dragstart');
    await nextFrame();
    expect(heads[3]!.hasAttribute('data-oc-col-dragged')).toBe(true);
    // The browser names the text under the pointer as the target.
    heads[1]!.firstChild!.dispatchEvent(new MouseEvent('dragover', { bubbles: true }));
    expect(heads[1]!.getAttribute('data-oc-col-landing')).toBe('before');
    send(heads[4]!, 'dragover');
    expect(heads[1]!.hasAttribute('data-oc-col-landing')).toBe(false);
    expect(heads[4]!.getAttribute('data-oc-col-landing')).toBe('after');
    send(heads[3]!, 'dragend');
    expect(table.querySelector('[data-oc-col-landing], [data-oc-col-dragged]')).toBeNull();
  });

  it('marks the changed table and its edges, tells the page, and takes the marks back with the order', async () => {
    followColumnMoves();
    const table = page('problems', PROBLEM_HEAD + problemRow('1A'));
    const frame = document.querySelector('.datatable')!;
    const changed = vi.fn();
    const stop = onPageEvent('oc-columns-changed', changed);
    const drop = async (from: number, to: number): Promise<void> => {
      const target = table.rows[0]!.children[to]!;
      send(target, 'drop');
      moveColumn(table, from, to);
      await nextFrame();
    };
    await drop(4, 0);
    expect(changed).toHaveBeenCalledWith({ table }, expect.anything());
    expect(frame.hasAttribute('data-oc-cols-changed')).toBe(true);
    expect(columnCell(table.rows[1], 'count')?.getAttribute('data-oc-col-edge')).toBe('start');
    expect(columnCell(table.rows[1], 'rating')?.getAttribute('data-oc-col-edge')).toBe('end');
    await drop(0, 4);
    expect(frame.hasAttribute('data-oc-cols-changed')).toBe(false);
    expect(table.querySelector('[data-oc-col-edge]')).toBeNull();

    send(table.rows[0]!.children[0]!, 'click', { ctrlKey: true, altKey: true });
    hideColumn(table, 0, 'none');
    await nextFrame();
    expect(frame.getAttribute('data-oc-hidden-cols')).toBe('id');
    expect(columnCell(table.rows[1], 'name')?.getAttribute('data-oc-col-edge')).toBe('start');
    stop();
  });
});
