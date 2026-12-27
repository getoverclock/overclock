// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import {
  emptyTable,
  parseTable,
  parseTabSeparated,
  pastedCells,
  tableMarkdown,
  withCells,
  withColumnAfter,
  withoutColumn,
  withoutRow,
  withRowAfter,
} from './table-text';

const clipboard = (entries: Record<string, string>) => ({ getData: (type: string) => entries[type] ?? '' });
const plain = (rows: string[][]) => ({ rows, align: rows[0]?.map(() => '' as const) ?? [] });

describe('table Markdown', () => {
  it('writes the pipes under each other', () => {
    expect(
      tableMarkdown(
        plain([
          ['Topic', 'n'],
          ['dp', '2000'],
        ]),
      ),
    ).toBe('| Topic | n    |\n| ----- | ---- |\n| dp    | 2000 |');
  });

  it('keeps a cell with a pipe, backslashes, a line break or Markdown', () => {
    const cells = ['a|b', String.raw`x\|y`, String.raw`end\\`, 'two\nlines', '`a|b`', '**b**', '', String.raw`\\|`];
    const table = plain([cells, cells.toReversed()]);
    const text = tableMarkdown(table);
    expect(parseTable(text)).toEqual(table);
    expect(tableMarkdown(parseTable(text) ?? emptyTable(1, 1))).toBe(text);
    expect(text.split('\n')).toHaveLength(3);
  });

  it('keeps the alignment of a table written by hand, and fills short rows', () => {
    const table = parseTable('a | b | c\n:-- | :-: | --:\n1 | 2');
    expect(table).toEqual({
      rows: [
        ['a', 'b', 'c'],
        ['1', '2', ''],
      ],
      align: ['left', 'center', 'right'],
    });
    expect(tableMarkdown(table ?? emptyTable(1, 1))).toBe(
      '| a   | b   | c   |\n| :-- | :-: | --: |\n| 1   | 2   |     |',
    );
  });

  it('refuses text that is no table, and a table too big to draw', () => {
    expect(parseTable('a | b')).toBeNull();
    expect(parseTable(`| a |\n| - |\n${'| b |\n'.repeat(3000)}`)).toBeNull();
  });
});

describe('table changes', () => {
  const table = plain([
    ['a', 'b'],
    ['c', 'd'],
  ]);

  it('adds and removes rows and columns', () => {
    expect(withRowAfter(table, 0).rows).toEqual([
      ['a', 'b'],
      ['', ''],
      ['c', 'd'],
    ]);
    expect(withColumnAfter(table, 0).rows).toEqual([
      ['a', '', 'b'],
      ['c', '', 'd'],
    ]);
    expect(withoutRow(table, 0).rows).toEqual([['c', 'd']]);
    expect(withoutColumn(table, 1)).toEqual({ rows: [['a'], ['c']], align: [''] });
  });

  it('grows to hold pasted cells', () => {
    expect(
      withCells(table, 1, 1, [
        ['x', 'y'],
        ['z', 'w'],
      ]).rows,
    ).toEqual([
      ['a', 'b', ''],
      ['c', 'x', 'y'],
      ['', 'z', 'w'],
    ]);
  });
});

describe('pasted cells', () => {
  it('reads tab separated cells with quotes and line breaks', () => {
    expect(parseTabSeparated('a\t"b ""x"""\r\n"two\nlines"\td\r\n')).toEqual([
      ['a', 'b "x"'],
      ['two\nlines', 'd'],
    ]);
  });

  it('reads the table a spreadsheet copies, as text only', () => {
    const html =
      '<meta charset="utf-8"><style>td{color:red}</style><table onclick="x()"><tr><td colspan="2">Rated <b>1400</b></td></tr>' +
      '<tr><td>one<br>two</td><td><img src="x" onerror="x()"><script>x()</script>ok</td></tr></table>';
    expect(pastedCells(clipboard({ 'text/html': html, 'text/plain': 'Rated 1400' }))).toEqual([
      ['Rated 1400', ''],
      ['one\ntwo', 'ok'],
    ]);
  });

  it('leaves prose, one cell and indented code alone', () => {
    expect(
      pastedCells(clipboard({ 'text/html': '<p>before</p><table><tr><td>a</td><td>b</td></tr></table>' })),
    ).toBeNull();
    expect(pastedCells(clipboard({ 'text/html': '<table><tr><td>a</td></tr></table>' }))).toBeNull();
    expect(pastedCells(clipboard({ 'text/plain': 'int main() {\n\treturn 0;\n}' }))).toBeNull();
    expect(pastedCells(clipboard({ 'text/plain': '\ta;\n\tb;' }))).toBeNull();
    expect(pastedCells(clipboard({ 'text/plain': 'one line\twith a tab' }))).toBeNull();
  });
});
