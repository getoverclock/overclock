import { flagSlot } from './flag-slot';

const FLAG = '<img class="standings-flag" src="in.png">';
const handle = (name: string): string => `<a href="/profile/${name}" class="rated-user">${name}</a>`;

function standings(...cells: string[]): HTMLTableElement {
  const rows = cells.map((cell) => `<tr><td>1</td><td class="contestant-cell"> ${cell}</td></tr>`).join('');
  document.body.innerHTML = `<table class="standings"><tbody>${rows}</tbody></table>`;
  return document.querySelector('table')!;
}

const whoCells = (table: HTMLTableElement): HTMLElement[] => [
  ...table.querySelectorAll<HTMLElement>('td.contestant-cell'),
];

function adapt(table: HTMLTableElement): HTMLElement {
  const flag = table.querySelector<HTMLElement>('img.standings-flag')!;
  flagSlot.adapt(flag);
  return flag;
}

describe('flagSlot', () => {
  it('marks the handle cells of a column with flags that have none', () => {
    const table = standings(`${FLAG} ${handle('a')}`, handle('b'));
    const flag = adapt(table);
    const marks = whoCells(table).map((cell) => cell.querySelector('[data-oc-no-country]'));
    expect(marks.map((mark) => mark?.getAttribute('aria-label'))).toEqual([undefined, 'No country set']);
    expect(marks[1]?.nextElementSibling?.textContent).toBe('b');
    flagSlot.revert?.(flag);
    expect(table.querySelector('[data-oc-no-country]')).toBeNull();
  });

  it('gives a bare star before a handle the element Codeforces uses in other rows, and takes it back', () => {
    const table = standings(`${FLAG} *${handle('a')}`, `${FLAG} <small>*</small>${handle('b')}`);
    const text = table.textContent;
    const flag = adapt(table);
    expect(whoCells(table).map((cell) => cell.querySelector('a')?.previousElementSibling?.localName)).toEqual([
      'small',
      'small',
    ]);
    flagSlot.revert?.(flag);
    expect(table.querySelectorAll('small')).toHaveLength(1);
    expect(table.textContent.replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
  });
});
