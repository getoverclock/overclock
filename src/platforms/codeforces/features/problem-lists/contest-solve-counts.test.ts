import { type CacheResult } from '@/core/storage/cache';
import * as queries from '@/platforms/codeforces/api/queries';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import {
  placeSolveCountsForLook,
  showContestSolveCounts,
  solveShareText,
  syncSolverCountsWithLook,
  widestSolveCount,
} from './contest-solve-counts';

describe('syncSolverCountsWithLook', () => {
  const nativeTable = (): HTMLTableElement => {
    const table = document.createElement('table');
    table.className = 'problems';
    table.innerHTML =
      '<tr><td>A</td><td><a title="Participants solved the problem" href="/status"><img alt="">&nbsp;x13276</a></td></tr>';
    return table;
  };

  it('writes the native count with thousands separators and keeps the icon in a palette look', () => {
    const table = nativeTable();
    syncSolverCountsWithLook(table, true);
    const link = table.querySelector('a');
    expect(link?.textContent).toBe('\u00a013,276 solved');
    expect(link?.querySelector('img')).not.toBeNull();
    expect(link?.classList.contains('oc-solvers')).toBe(true);
  });

  it('marks the cell of the count, for its own line in a narrow list, only in a palette look', () => {
    const table = document.createElement('table');
    table.className = 'problems';
    table.innerHTML = '<tr><td class="id">A</td><td>Name</td><td class="dark">x5</td></tr>';
    const cell = table.rows[0]?.cells[2];
    syncSolverCountsWithLook(table, true);
    expect(cell?.className).toBe('dark oc-solvers-cell');
    syncSolverCountsWithLook(table, false);
    expect(cell?.className).toBe('dark');
  });

  it('leaves the native count untouched in Classic and restores it after a switch back', () => {
    const table = nativeTable();
    const native = table.innerHTML;
    syncSolverCountsWithLook(table, false);
    expect(table.innerHTML).toBe(native);
    syncSolverCountsWithLook(table, true);
    syncSolverCountsWithLook(table, false);
    expect(table.querySelector('a')?.textContent).toBe('\u00a0x13276');
    expect(table.querySelector('a')?.classList.contains('oc-solvers')).toBe(false);
  });
});

describe('placeSolveCountsForLook', () => {
  it('keeps the count out of the native cell in Classic and puts it back there in a palette look', () => {
    const table = document.createElement('table');
    table.className = 'problems';
    table.innerHTML =
      '<tr><td>A</td><td><div><a href="/contest/1/problem/A">Name</a></div></td><td>x5<div class="oc oc-incontest"></div></td></tr>';
    const nativeCell = table.rows[0]?.cells[2];
    placeSolveCountsForLook(table, false);
    expect(nativeCell?.innerHTML).toBe('x5');
    expect(table.querySelector('a + .oc-row-tools > .oc-incontest')).not.toBeNull();
    placeSolveCountsForLook(table, true);
    expect(nativeCell?.querySelector('.oc-incontest')).not.toBeNull();
  });
});

describe('solveShareText', () => {
  it('rounds the share to whole percents', () => {
    expect(solveShareText(250, 1000)).toBe('25');
    expect(solveShareText(0, 1000)).toBe('0');
  });

  it('shows <1 for a share above zero but below 1%', () => {
    expect(solveShareText(3, 1000)).toBe('<1');
  });
});

describe('the room of an in-contest count', () => {
  const contestTable = (): HTMLTableElement => {
    const table = document.createElement('table');
    table.className = 'problems';
    table.innerHTML = ['A', 'B']
      .map(
        (index) =>
          `<tr><td class="id"><a>${index}</a></td><td></td><td><a title="Participants solved the problem">x13276</a></td></tr>`,
      )
      .join('');
    return table;
  };
  const answer = <T>(value: T): Promise<CacheResult<T>> => Promise.resolve({ value } as CacheResult<T>);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is that of the native count, which no in-contest count passes, in every look', () => {
    const table = contestTable();
    const row = table.rows[0];
    if (!row) throw new Error('no row');
    expect(widestSolveCount(row)).toBe('13,276 in contest \u00b7 100%');
    syncSolverCountsWithLook(table, true);
    expect(widestSolveCount(row)).toBe('13,276 in contest \u00b7 100%');
    expect(widestSolveCount(document.createElement('tr'))).toBe('0 in contest \u00b7 100%');
  });

  it('is held before the totals come, and stays when they do or when a problem has none', async () => {
    vi.spyOn(queries, 'getContestInfo').mockRejectedValue(new Error('offline'));
    vi.spyOn(queries, 'getOfficialTotals').mockReturnValue(answer({ _n: 100, A: [50, 60] }));
    const table = contestTable();
    const done = showContestSolveCounts(DEFAULT_SETTINGS, table, { kind: 'contest', contestId: 1 });
    const rooms = (): (string | undefined)[] =>
      [...table.querySelectorAll<HTMLElement>('.oc-incontest')].map((line) => line.dataset.ocRoom);
    const held = rooms();
    expect(held).toHaveLength(2);
    await done;
    expect(rooms()).toEqual(held);
    const [first, second] = table.querySelectorAll('.oc-incontest');
    expect(first?.textContent).toBe('50in contest\u00b750%');
    expect(second?.classList.contains('oc-incontest--none')).toBe(true);
  });

  it('adds no second count and asks for nothing while the contest runs', async () => {
    const totals = vi.spyOn(queries, 'getOfficialTotals');
    const table = contestTable();
    document.body.insertAdjacentHTML(
      'beforeend',
      `<div id="sidebar"><table class="rtable"><tbody><tr><td><span class="contest-state-phase">Contest is running</span></td></tr>
       <tr><td><span class="countdown before-contest-1-finish">01:18:56</span></td></tr></tbody></table></div>`,
    );
    await showContestSolveCounts(DEFAULT_SETTINGS, table, { kind: 'contest', contestId: 1 });
    document.querySelector('#sidebar')?.remove();
    expect(table.querySelector('.oc-incontest')).toBeNull();
    expect(totals).not.toHaveBeenCalled();
  });

  it('leaves the line out until the contest is finished, also when the page has no countdown', async () => {
    const totals = vi.spyOn(queries, 'getOfficialTotals');
    vi.spyOn(queries, 'getContestInfo').mockResolvedValue({
      value: { 1: [7200, 1, 'Round', 0] },
      at: 0,
      stale: false,
    } as unknown as Awaited<ReturnType<typeof queries.getContestInfo>>);
    const table = contestTable();
    await showContestSolveCounts(DEFAULT_SETTINGS, table, { kind: 'contest', contestId: 1 });
    expect(table.querySelectorAll('.oc-incontest:not(.oc-incontest--none)')).toHaveLength(0);
    expect(totals).not.toHaveBeenCalled();
  });
});
