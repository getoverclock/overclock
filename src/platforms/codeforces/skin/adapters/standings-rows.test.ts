import { standingsHead, standingsRows } from './standings-rows';

function table(hacks: readonly string[]): HTMLTableElement {
  const rows = hacks.map(
    (hack, index) =>
      `<tr participantid="${index}"><td>${index + 1}</td><td>name</td><td>900</td><td>${hack}</td><td>900</td></tr>`,
  );
  document.body.innerHTML = `<div id="holder"><table class="standings">
    <tr><th>#</th><th>Who</th><th>=</th><th>*</th><th><a href="/contest/1/problem/A">A</a><br><span class="small">500</span></th></tr>
    ${rows.join('')}
    <tr class="standingsStatisticsRow"><td></td><td>Accepted</td><td></td><td>&nbsp;</td><td>2</td></tr>
  </table></div>`;
  return document.querySelector('table')!;
}

const extras = (): string | undefined =>
  document.querySelector<HTMLElement>('#holder')?.style.getPropertyValue('--oc-standings-extras');

describe('the extra columns of a standings table', () => {
  it.each([
    ['no value in any row', ['&nbsp;', '']],
    ['a hack in the last row', ['', '+1']],
  ])('keep the size that the head gave them, with %s', (_case, hacks) => {
    const standings = table(hacks);
    standingsHead.adapt(standings.rows[1]!);
    const before = document.body.innerHTML;
    standingsRows.adapt(standings);
    expect(extras()).toBe('0');
    expect(document.body.innerHTML).toBe(before);
  });
});

describe('standingsHead', () => {
  it('sizes the columns from the head row alone, as soon as the next row starts', () => {
    document.body.innerHTML =
      '<div id="holder"><table class="standings"><tr><th>#</th><th style="width:70%">Who</th><th>=</th><th>*</th><th><a href="/contest/1/problem/A">A</a></th></tr><tr></tr></table></div>';
    const row = document.querySelector<HTMLElement>(standingsHead.selector)!;
    standingsHead.adapt(row);
    const kinds = [...document.querySelectorAll('th')].map((cell) => cell.getAttribute('data-oc-col'));
    expect(kinds).toEqual(['rank', 'who', 'total', 'hacks', 'problem']);
    expect(document.querySelectorAll('th')[1]!.style.width).toBe('');
    const holder = document.querySelector<HTMLElement>('#holder')!;
    expect(holder.style.getPropertyValue('--oc-problems')).toBe('1');
    expect(holder.style.getPropertyValue('--oc-standings-extras')).toBe('0');
  });
});
