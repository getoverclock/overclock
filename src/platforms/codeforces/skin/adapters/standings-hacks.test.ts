import { standingsHacks } from './standings-hacks';

const row = (id: number, hacks: string): string =>
  `<tr participantid="${String(id)}"><td>${String(id)}</td><td class="contestant-cell">name</td>
    <td><span title="Score">900</span></td><td>${hacks}</td><td problemid="1">500</td></tr>`;
const BOTH =
  '<span class="successfulChallengeCount">+2</span>&nbsp;:&nbsp;<span class="unsuccessfulChallengeCount">-1</span>';

function draw(...hacks: readonly string[]): HTMLTableElement {
  document.body.innerHTML = `<div class="datatable"><div><table class="standings"><tbody>
    <tr><th>#</th><th>Who</th><th>=</th><th title="Hacks">*</th><th><a href="/contest/1/problem/A">A</a></th></tr>
    ${hacks.map((text, index) => row(index + 1, text)).join('')}</tbody></table></div></div>`;
  for (const cell of document.querySelectorAll<HTMLElement>(standingsHacks.selector)) standingsHacks.adapt(cell);
  return document.querySelector('table')!;
}
const lines = (): (string | null)[] =>
  [...document.querySelectorAll('tr[participantid]')].map(
    (one) => one.querySelector('[data-oc-col="total"] > .oc-hacks')?.textContent ?? null,
  );
const nextTask = (): Promise<unknown> => new Promise((done) => setTimeout(done));

describe('the hacks under the score', () => {
  it('stand in the cell of the score, with the full words for the tooltip and a screen reader', () => {
    draw(BOTH, '&nbsp; &nbsp;', '+1', '-3');
    expect(lines()).toEqual(['+2 \u22121', null, '+1', '\u22123']);
    const words = [...document.querySelectorAll('.oc-hacks')].map((line) => [
      line.getAttribute('title'),
      line.getAttribute('aria-label'),
    ]);
    expect(words).toEqual(
      ['2 successful hacks, 1 unsuccessful', '1 successful hack', '3 unsuccessful hacks'].map((text) => [text, text]),
    );
  });

  it('leave the cell of Codeforces in its place and as it was', () => {
    const cell = draw(BOTH).rows[1]!.children[3]!;
    expect(cell.innerHTML).toBe(BOTH);
    expect(cell.getAttribute('data-oc-col')).toBe('hacks');
  });

  it('follow a script that writes the cell, and change no other row', async () => {
    const table = draw('', BOTH, BOTH);
    const other = table.rows[3]!.querySelector('.oc-hacks');
    table.rows[1]!.children[3]!.innerHTML = '<span>+1</span>';
    table.rows[2]!.children[3]!.querySelector('span')!.firstChild!.nodeValue = '+5';
    await nextTask();
    expect(lines()).toEqual(['+1', '+5 \u22121', '+2 \u22121']);
    expect(table.rows[3]!.querySelector('.oc-hacks')).toBe(other);
    table.rows[2]!.children[3]!.textContent = '';
    await nextTask();
    expect(lines()).toEqual(['+1', null, '+2 \u22121']);
  });

  it('leave nothing in Classic, also when a script writes the cell there', async () => {
    const table = draw(BOTH);
    for (const cell of document.querySelectorAll<HTMLElement>(standingsHacks.selector)) standingsHacks.revert?.(cell);
    table.rows[1]!.children[3]!.innerHTML = '+4';
    await nextTask();
    expect(document.querySelector('.oc-hacks')).toBeNull();
    expect(table.rows[1]!.children[2]!.innerHTML).toBe('<span title="Score">900</span>');
  });
});
