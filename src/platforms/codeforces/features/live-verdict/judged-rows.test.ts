import { problemIdTiles } from '@/platforms/codeforces/skin/adapters/problem-id-tiles';

import { markJudgedRow } from './judged-rows';

const root = document.documentElement;
const row = (key: string): HTMLElement | null | undefined =>
  document.querySelector(`a[href="/contest/2294/problem/${key}"]`)?.closest('tr');

beforeEach(() => {
  root.dataset.ocDs = 'overclock';
  root.dataset.ocProblemId = 'tile';
  document.body.innerHTML = `<table class="problems" data-oc-no-row-status><tbody>${['A', 'B']
    .map((key) => `<tr><td class="id"><a href="/contest/2294/problem/${key}">${key}</a></td><td>Name</td></tr>`)
    .join('')}</tbody></table>`;
  for (const cell of document.querySelectorAll<HTMLElement>('td.id + td')) problemIdTiles.adapt(cell);
});
afterEach(() => {
  delete root.dataset.ocDs;
  delete root.dataset.ocProblemId;
  document.body.replaceChildren();
});

describe('the row of a problem that was judged in another tab', () => {
  it('becomes tried and then solved, with its tile, and other rows stay', () => {
    markJudgedRow({ key: '2294A', verdict: 'WRONG_ANSWER' });
    expect(row('A')?.className).toBe('rejected-problem');
    expect(row('A')?.querySelector('a')?.getAttribute('aria-label')).toBe('A, tried, not solved');
    markJudgedRow({ key: '2294A', verdict: 'OK' });
    expect(row('A')?.className).toBe('accepted-problem');
    expect(row('A')?.querySelector<HTMLElement>('.oc-problem-tile')?.dataset.state).toBe('solved');
    expect(row('A')?.querySelector('a')?.textContent).toBe('A');
    expect(row('B')?.className).toBe('');
    expect(document.querySelector('table')?.hasAttribute('data-oc-no-row-status')).toBe(false);
  });

  it('stays solved after a later wrong answer, and has no state after a compilation error', () => {
    markJudgedRow({ key: '2294A', verdict: 'OK' });
    markJudgedRow({ key: '2294A', verdict: 'TIME_LIMIT_EXCEEDED' });
    expect(row('A')?.className).toBe('accepted-problem');
    markJudgedRow({ key: '2294B', verdict: 'COMPILATION_ERROR' });
    expect(row('B')?.className).toBe('');
  });

  it('is left as Codeforces sent it in Classic', () => {
    delete root.dataset.ocDs;
    markJudgedRow({ key: '2294A', verdict: 'OK' });
    expect(row('A')?.className).toBe('');
  });
});
