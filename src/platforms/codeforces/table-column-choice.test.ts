import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';

import { buildBackup, importBackup } from './backup';
import { emitPageEvent } from './page-events';
import { contestRows } from './skin/adapters/contest-rows';
import { chosenColumns } from './skin/adapters/table-columns';
import {
  applyColumnChoice,
  isColumnChoiceEmpty,
  listedColumns,
  mergeOrders,
  moveListedColumn,
  resetColumns,
  showListedColumn,
  startColumnChoiceController,
  takeBackColumnChoice,
} from './table-column-choice';
import { headsInNormalOrder } from './table-column-moves';
import { nameRowColumns } from './table-columns';

const HEAD = '<tr><th>#</th><th>Name</th><th></th><th>x</th></tr>';
const row = (id: string): string =>
  `<tr><td class="id">${id}</td><td>Name ${id}</td><td class="act">+</td><td>x5</td></tr>`;

function problems(rows = HEAD + row('1A') + row('1B')): HTMLTableElement {
  document.body.innerHTML = `<div class="datatable"><div><table class="problems"><tbody>${rows}</tbody></table></div></div>`;
  return document.querySelector('table')!;
}

const shownRoles = (table: HTMLTableElement, at = 0): string[] =>
  [...(table.rows[at]?.children ?? [])]
    .filter((cell) => (cell as HTMLElement).style.display !== 'none')
    .map((cell) => (cell as HTMLElement).dataset.ocCol ?? '');

/** Saves what waits, as a page that is left does. */
const settle = (): Promise<unknown> => {
  window.dispatchEvent(new Event('pagehide'));
  return new Promise((done) => setTimeout(done, 20));
};

beforeEach(async () => {
  localStorage.clear();
  document.documentElement.setAttribute('data-oc-ds', 'overclock');
  await saveSettings({ tableColumns: DEFAULT_SETTINGS.tableColumns });
  startColumnChoiceController();
  await settle();
});

describe('the columns a person chose', () => {
  it('puts a new column after the one it normally follows', () => {
    expect(mergeOrders(['count', 'id', 'name'], ['id', 'name', 'rating', 'count'])).toEqual([
      'count',
      'id',
      'name',
      'rating',
    ]);
    expect(mergeOrders(['name'], ['id', 'name'])).toEqual(['id', 'name']);
  });

  it('are saved and shown on the next page before a script asks the settings', async () => {
    const table = problems();
    moveListedColumn(table, 'count', 1);
    showListedColumn(table, 'act', false);
    expect(shownRoles(table, 1)).toEqual(['id', 'count', 'name']);
    await settle();
    expect((await getSettings()).tableColumns.problemset).toEqual({
      order: ['id', 'count', 'name', 'act'],
      hidden: ['act'],
    });
    const next = problems();
    startColumnChoiceController();
    applyColumnChoice(next);
    expect(shownRoles(next)).toEqual(['id', 'count', 'name']);
    expect(shownRoles(next, 2)).toEqual(['id', 'count', 'name']);
  });

  it('move a row that is in the table but has no names yet', () => {
    showListedColumn(problems(), 'act', false);
    moveListedColumn(document.querySelector('table')!, 'count', 0);
    const next = problems();
    nameRowColumns(next.rows[0]!);
    nameRowColumns(next.rows[1]!);
    applyColumnChoice(next);
    nameRowColumns(next.rows[2]!);
    expect(shownRoles(next, 2)).toEqual(['count', 'id', 'name']);
    expect(next.rows[2]?.textContent).toBe('x51BName 1B+');
  });

  it('leave a drag alone that makes another cell the last one', () => {
    const table = problems();
    showListedColumn(table, 'act', false);
    chosenColumns.adapt(table.rows[1]!.lastElementChild as HTMLElement);
    for (const { children } of table.rows) children[0]!.parentElement!.append(children[0]!);
    chosenColumns.adapt(table.rows[1]!.lastElementChild as HTMLElement);
    expect(shownRoles(table, 1)).toEqual(['name', 'count', 'id']);
  });

  it('hold for a row that comes later', () => {
    const table = problems();
    moveListedColumn(table, 'count', 0);
    const late = document.createElement('tbody');
    late.innerHTML = row('1C');
    table.append(late);
    nameRowColumns(table.rows[3]!);
    expect(shownRoles(table, 3)).toEqual(['count', 'id', 'name', 'act']);
  });

  it('go back to the start with Reset', async () => {
    const table = problems();
    const start = table.innerHTML;
    applyColumnChoice(table);
    expect(isColumnChoiceEmpty('problemset')).toBe(true);
    listedColumns(table);
    const named = start === table.innerHTML ? start : table.innerHTML;
    moveListedColumn(table, 'count', 0);
    showListedColumn(table, 'id', false);
    expect(isColumnChoiceEmpty('problemset')).toBe(false);
    resetColumns(table);
    expect(isColumnChoiceEmpty('problemset')).toBe(true);
    expect(shownRoles(table)).toEqual(['id', 'name', 'act', 'count']);
    expect(table.textContent).toBe(
      new DOMParser().parseFromString(`<table>${named}</table>`, 'text/html').body.textContent,
    );
    await settle();
  });

  it('never hide the name and ignore columns that are gone', () => {
    const table = problems();
    showListedColumn(table, 'name', false);
    expect(shownRoles(table)).toContain('name');
    localStorage.setItem(
      'oc-table-columns',
      JSON.stringify({ problemset: { order: ['gone', 'count', 'id'], hidden: ['gone', 'name'] } }),
    );
    startColumnChoiceController();
    const next = problems();
    applyColumnChoice(next);
    expect(shownRoles(next)).toEqual(['count', 'id', 'name', 'act']);
  });

  it('hold when the page was left before it could save them', async () => {
    const problemset = { order: [], hidden: ['act'] };
    localStorage.setItem('oc-table-columns', JSON.stringify({ problemset }));
    localStorage.setItem('oc-table-columns-unsaved', '1');
    startColumnChoiceController();
    await settle();
    const next = problems();
    applyColumnChoice(next);
    expect(shownRoles(next)).toEqual(['id', 'name', 'count']);
    expect((await getSettings()).tableColumns.problemset).toEqual(problemset);
    expect(localStorage.getItem('oc-table-columns-unsaved')).toBeNull();
  });

  it('survive a broken copy in page storage', () => {
    localStorage.setItem('oc-table-columns', '{"problemset":{"order":5');
    expect(() => {
      startColumnChoiceController();
    }).not.toThrow();
  });

  it('stay out of Classic', () => {
    const table = problems();
    moveListedColumn(table, 'count', 0);
    takeBackColumnChoice(table);
    expect(shownRoles(table)).toEqual(['id', 'name', 'act', 'count']);
    document.documentElement.removeAttribute('data-oc-ds');
    applyColumnChoice(table);
    expect(shownRoles(table)).toEqual(['id', 'name', 'act', 'count']);
  });

  it('keep the problems of the standings in their places and tell Penalty from Hacks', () => {
    document.body.innerHTML = `<div class="datatable"><div><table class="standings"><tbody>
      <tr><th>#</th><th>Who</th><th>=</th><th>Penalty</th><th>*</th><th><a href="/contest/1/problem/A">A</a></th></tr>
      <tr><td>1</td><td>a</td><td>3</td><td>90</td><td>1</td><td>+</td></tr></tbody></table></div></div>`;
    const table = document.querySelector('table')!;
    expect(listedColumns(table).map(({ role }) => role)).toEqual(['rank', 'who', 'total', 'penalty', 'hacks']);
    moveListedColumn(table, 'hacks', 0);
    expect(table.rows[1]?.textContent.replace(/\s/g, '')).toBe('11a390+');
    showListedColumn(table, 'penalty', false);
    expect(shownRoles(table)).toEqual(['hacks', 'rank', 'who', 'total', 'problem']);
    expect(
      listedColumns(table)
        .filter(({ isMovable }) => !isMovable)
        .map(({ role }) => role),
    ).toEqual(['hacks']);
  });

  it('keep the people of a past contest after its length, as our looks show them', async () => {
    const draw = (): HTMLTableElement => {
      document.body.innerHTML = `<div class="contests-table"><div class="datatable"><div><table><tbody>
        <tr><th>Name</th><th>Writers</th><th>Start</th><th>Length</th><th></th><th></th></tr>
        <tr data-contestid="9"><td>Round</td><td>a</td><td>s</td><td>2</td><td>f</td><td>x</td></tr>
        </tbody></table></div></div></div>`;
      return document.querySelector('table')!;
    };
    const normal = ['name', 'start', 'length', 'writers', 'state', 'action'];
    const table = draw();
    contestRows.adapt(table.querySelector<HTMLElement>('tr[data-contestid]')!);
    showListedColumn(table, 'start', false);
    await settle();
    const later = draw();
    applyColumnChoice(later);
    const row = later.querySelector<HTMLElement>('tr[data-contestid]')!;
    contestRows.adapt(row);
    const shown = normal.filter((role) => role !== 'start');
    expect([shownRoles(later), shownRoles(later, 1)]).toEqual([shown, shown]);
    resetColumns(later);
    expect([shownRoles(later), shownRoles(later, 1)]).toEqual([normal, normal]);
    takeBackColumnChoice(later);
    contestRows.revert?.(row);
    const native = ['name', 'writers', 'start', 'length', 'state', 'action'];
    expect([shownRoles(later), shownRoles(later, 1)]).toEqual([native, native]);
  });

  it('stay on the table as the person dragged them, also between the problems of the standings', () => {
    document.body.innerHTML = `<div class="datatable"><div><table class="standings"><tbody>
      <tr><th>#</th><th>Who</th><th>=</th><th><a href="/contest/1/problem/A">A</a></th><th><a href="/contest/1/problem/B">B</a></th></tr>
      <tr><td>1</td><td>w</td><td>2</td><td>a</td><td>b</td></tr></tbody></table></div></div>`;
    const table = document.querySelector('table')!;
    // The page does this before every drag.
    headsInNormalOrder(table);
    const words = (): string => [...table.rows[1]!.cells].map((cell) => cell.textContent).join('');
    const toEnd = (at: number): void => {
      for (const row of table.rows) row.append(row.children[at]!);
      emitPageEvent('oc-columns-changed', { table });
    };
    toEnd(3);
    expect(words()).toBe('1w2ba');
    toEnd(0);
    expect(words()).toBe('w2ba1');
    moveListedColumn(table, 'total', 0);
    expect(words()).toBe('2wba1');
    resetColumns(table);
    expect(words()).toBe('1w2ab');
  });

  it('go through Export and Import', async () => {
    const tableColumns = { ...DEFAULT_SETTINGS.tableColumns, status: { order: [], hidden: ['memory'] } };
    await saveSettings({ tableColumns });
    const text = JSON.stringify(buildBackup({}, await getSettings(), '1.0.0', new Date()));
    await saveSettings({ tableColumns: DEFAULT_SETTINGS.tableColumns });
    await importBackup(text, () => Promise.resolve(true));
    expect((await getSettings()).tableColumns.status.hidden).toEqual(['memory']);
  });
});
