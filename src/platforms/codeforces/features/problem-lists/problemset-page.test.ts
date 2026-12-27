import { syncDuplicateTagsWithLook, tagCountText } from './problemset-page';

describe('tagCountText', () => {
  it('counts tags in the singular and the plural', () => {
    expect(tagCountText(1)).toBe('1 tag');
    expect(tagCountText(3)).toBe('3 tags');
  });
});

describe('syncDuplicateTagsWithLook', () => {
  const nativeRow = (): HTMLTableElement => {
    const table = document.createElement('table');
    table.innerHTML =
      '<tr><td><div style="float: right"><a href="/t/math">math</a>, <a href="/t/dp">dp</a>, <a href="/t/math">math</a></div></td></tr>';
    return table;
  };

  it('leaves a repeated tag in Classic', () => {
    const table = nativeRow();
    const native = table.innerHTML;
    syncDuplicateTagsWithLook(table, false);
    expect(table.innerHTML).toBe(native);
  });

  it('keeps the first of each tag in a palette look and restores the native cell after a switch back', () => {
    const table = nativeRow();
    const cell = table.querySelector('div');
    syncDuplicateTagsWithLook(table, true);
    expect(cell?.textContent).toBe('math, dp');
    syncDuplicateTagsWithLook(table, false);
    expect(cell?.textContent).toBe('math, dp, math');
  });
});
