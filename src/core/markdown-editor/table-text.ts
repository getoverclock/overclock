/** A Markdown table: the first row is the header. Every row has the same number of cells. */
export interface TableText {
  readonly rows: readonly (readonly string[])[];
  /** The delimiter cell of each column, such as `---` or `:-:`, kept as the alignment. */
  readonly align: readonly ColumnAlign[];
}
export type ColumnAlign = '' | 'left' | 'center' | 'right';

/** A bigger table stays text: drawing it would hold the page for a moment at every change. */
export const MAX_TABLE_CELLS = 2000;
/** One very long cell must not pad every other row to its length. */
const WIDEST_PADDED_CELL = 40;

/** The cells of one row. Only `|` is escaped in a cell, with the backslashes before it doubled. */
function splitRow(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  let cell = '';
  for (let at = text.startsWith('|') ? 1 : 0; at < text.length; at++) {
    const char = text.charAt(at);
    if (char === '|') {
      cells.push(cell);
      cell = '';
      continue;
    }
    if (char === '\\') {
      const run = /^\\+/.exec(text.slice(at))?.[0].length ?? 1;
      const beforePipe = text[at + run] === '|';
      cell += '\\'.repeat(beforePipe ? Math.floor(run / 2) : run);
      at += run - 1;
      if (beforePipe && run % 2 === 1) {
        cell += '|';
        at++;
      }
      continue;
    }
    cell += char;
  }
  if (cell.trim() || !cells.length) cells.push(cell);
  return cells.map((value) => value.replace(/ *<br *\/?> */gi, '\n').trim());
}

/** Reads the text of a Markdown table; null when it is not one, or too big to draw. */
export function parseTable(markdown: string): TableText | null {
  const [head = '', delimiter = '', ...body] = markdown.split('\n');
  if (!/^[\s|:-]+$/.test(delimiter) || !delimiter.includes('-')) return null;
  const align = splitRow(delimiter).map((cell): ColumnAlign => {
    const left = cell.startsWith(':');
    if (cell.endsWith(':')) return left ? 'center' : 'right';
    return left ? 'left' : '';
  });
  const columns = align.length;
  if (columns * (body.length + 1) > MAX_TABLE_CELLS) return null;
  const rows = [head, ...body].map((line) => {
    const cells = splitRow(line);
    return Array.from({ length: columns }, (_, column) => cells[column] ?? '');
  });
  return { rows, align };
}

/** A cell's text as it is stored: no space at its ends or in runs. Line breaks stay. */
export function cellText(text: string): string {
  return text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

/**
 * The table as GitHub flavoured Markdown, one line per row, with the pipes of short cells under each other so the text
 * reads as a table too. A line break is written as `<br>`, the one form every Markdown reader keeps in a cell.
 */
export function tableMarkdown({ rows, align }: TableText): string {
  const written = rows.map((row) =>
    row.map((cell) =>
      cellText(cell)
        .replaceAll('\n', '<br>')
        .replace(/(\\*)\|/g, '$1$1\\|'),
    ),
  );
  const widths = align.map((_, column) =>
    Math.min(WIDEST_PADDED_CELL, Math.max(3, ...written.map((row) => row[column]?.length ?? 0))),
  );
  const writeRow = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  const lines = written.map((row) => writeRow(row.map((cell, column) => cell.padEnd(widths[column] ?? 0))));
  const delimiter = writeRow(
    align.map((side, column) => {
      const dashes = '-'.repeat(widths[column] ?? 3);
      const start = side === 'left' || side === 'center' ? ':' : '';
      const end = side === 'right' || side === 'center' ? ':' : '';
      return start + dashes.slice(start.length + end.length) + end;
    }),
  );
  return [lines[0], delimiter, ...lines.slice(1)].join('\n');
}

export function emptyTable(columns: number, rows: number): TableText {
  return {
    rows: Array.from({ length: rows }, () => Array.from({ length: columns }, () => '')),
    align: Array.from({ length: columns }, () => ''),
  };
}

export function withCell(table: TableText, row: number, column: number, text: string): TableText {
  return {
    ...table,
    rows: table.rows.map((cells, r) => (r === row ? cells.map((cell, c) => (c === column ? text : cell)) : cells)),
  };
}

export function withRowAfter(table: TableText, row: number): TableText {
  return {
    ...table,
    rows: table.rows.toSpliced(
      row + 1,
      0,
      table.align.map(() => ''),
    ),
  };
}

export function withColumnAfter(table: TableText, column: number): TableText {
  return {
    rows: table.rows.map((cells) => cells.toSpliced(column + 1, 0, '')),
    align: table.align.toSpliced(column + 1, 0, ''),
  };
}

/** The table without a row. The row under a removed header becomes the header. */
export function withoutRow(table: TableText, row: number): TableText {
  return { ...table, rows: table.rows.toSpliced(row, 1) };
}

export function withoutColumn(table: TableText, column: number): TableText {
  return {
    rows: table.rows.map((cells) => cells.toSpliced(column, 1)),
    align: table.align.toSpliced(column, 1),
  };
}

/** The table with pasted cells written from `row` and `column` on; it grows to hold them all. */
export function withCells(
  table: TableText,
  row: number,
  column: number,
  cells: readonly (readonly string[])[],
): TableText {
  const width = Math.max(table.align.length, column + Math.max(...cells.map((line) => line.length)));
  const height = Math.max(table.rows.length, row + cells.length);
  return {
    align: Array.from({ length: width }, (_, c) => table.align[c] ?? ''),
    rows: Array.from({ length: height }, (_, r) =>
      Array.from({ length: width }, (_, c) => cells[r - row]?.[c - column] ?? table.rows[r]?.[c] ?? ''),
    ),
  };
}

/** Tab separated cells as spreadsheets copy them: a cell with a line break or a quote stands in double quotes. */
export function parseTabSeparated(text: string): string[][] {
  const rows: string[][] = [[]];
  const source = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  let at = 0;
  while (at <= source.length) {
    let cell: string;
    const quoted = /"((?:[^"]|"")*)"(?=[\t\n]|$)/y;
    quoted.lastIndex = at;
    const match = quoted.exec(source);
    if (match) {
      cell = (match[1] ?? '').replaceAll('""', '"');
      at = quoted.lastIndex;
    } else {
      const end = /[\t\n]|$/g;
      end.lastIndex = at;
      const stop = end.exec(source)?.index ?? source.length;
      cell = source.slice(at, stop);
      at = stop;
    }
    rows.at(-1)?.push(cellText(cell));
    if (source[at] === '\n') rows.push([]);
    at++;
  }
  return rows;
}

/** Stands for `<br>` while the other line ends of the HTML, which mean nothing, become spaces. */
const LINE_BREAK = '\uE000';

/**
 * The cells of a copied sheet range or web table; null for any other clipboard. The HTML is parsed into a document
 * that never runs or loads anything, and only the text of its cells is read.
 */
export function pastedCells(data: Pick<DataTransfer, 'getData'>): string[][] | null {
  const text = data.getData('text/plain');
  const html = data.getData('text/html');
  let cells: string[][] | null = null;
  if (/<table[\s>]/i.test(html)) {
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    for (const hidden of body.querySelectorAll('style, script, meta, title')) hidden.remove();
    for (const lineBreak of body.querySelectorAll('td br, th br')) lineBreak.replaceWith(LINE_BREAK);
    const tables = body.querySelectorAll('table');
    const [table] = tables;
    // Text around the table, or several tables, is a copied piece of a page, which pastes as text.
    if (table && tables.length === 1 && body.textContent.trim() === table.textContent.trim())
      cells = [...table.rows].map((row) =>
        [...row.cells].flatMap((cell) => [
          cellText(cell.textContent.replace(/\s+/g, ' ').replaceAll(LINE_BREAK, '\n')),
          ...Array.from({ length: Math.min(cell.colSpan, 50) - 1 }, () => ''),
        ]),
      );
  } else if (!html && text.includes('\t')) {
    cells = parseTabSeparated(text);
    // Indented code has tabs too, but no line of it starts with a cell, or its lines differ in width.
    if (cells.length < 2 || cells.some((row) => row.length !== cells?.[0]?.length) || cells.every((row) => !row[0]))
      return null;
  }
  if (!cells?.length) return null;
  const width = Math.max(...cells.map((row) => row.length));
  if (width * cells.length < 2 || width * cells.length > MAX_TABLE_CELLS) return null;
  return cells.map((row) => Array.from({ length: width }, (_, column) => row[column] ?? ''));
}
