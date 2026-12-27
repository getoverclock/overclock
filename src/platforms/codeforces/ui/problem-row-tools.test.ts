import { afterEach, describe, expect, it } from 'vitest';

import { placeRowToolsForLook, problemRowTools } from './problem-row-tools';

function contestRow(): HTMLTableElement {
  const table = document.createElement('table');
  table.innerHTML = `<tr><td class="id">A</td><td><div style="position: relative;">
    <div style="float: left;"><a href="/contest/1/problem/A">Name</a></div>
    <div class="notice" style="position:absolute;right:0"><div> standard   input/output </div> 1 s, 256 MB </div>
  </div></td></tr>`;
  return table;
}

const nameCellOf = (table: HTMLTableElement): Element => table.rows[0]?.cells[1] ?? table;

afterEach(() => {
  document.documentElement.removeAttribute('data-oc-ds');
});

describe('problemRowTools', () => {
  it('stands after the name block in Classic and reserves the widest line of the native limits', () => {
    const table = contestRow();
    const tools = problemRowTools(nameCellOf(table));
    expect(tools.previousElementSibling?.getAttribute('style')).toBe('float: left;');
    expect(tools.nextElementSibling?.className).toBe('notice');
    expect(tools.getAttribute('data-oc-native-limits')).toBe('standard input/output');
    expect(problemRowTools(nameCellOf(table))).toBe(tools);
    expect(table.querySelectorAll('.oc-row-tools')).toHaveLength(1);
  });

  it('follows the link in a palette look, and changes place with the look', () => {
    const table = contestRow();
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
    const tools = problemRowTools(nameCellOf(table));
    expect(tools.previousElementSibling?.localName).toBe('a');
    document.documentElement.removeAttribute('data-oc-ds');
    placeRowToolsForLook(table);
    expect(tools.hasAttribute('data-oc-native-limits')).toBe(true);
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
    placeRowToolsForLook(table);
    expect(tools.previousElementSibling?.localName).toBe('a');
    expect(tools.hasAttribute('data-oc-native-limits')).toBe(false);
  });

  it('follows the link in a list without a limits block', () => {
    const cell = document.createElement('td');
    cell.innerHTML = '<div style="float: left;"><a href="/problemset/problem/4/A">Name</a></div>';
    expect(problemRowTools(cell).previousElementSibling?.localName).toBe('a');
  });
});
