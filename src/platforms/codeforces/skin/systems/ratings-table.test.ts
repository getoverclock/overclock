import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SKIN = join(import.meta.dirname, '..');
const kit = readFileSync(join(SKIN, 'kit', 'table.css'), 'utf8');

describe('the styles of the ratings table', () => {
  it('put no combinator before a named selector that starts at the table', () => {
    // `td > :--name` with a name that expands to `.ratingsDatatable td > img` matches nothing, and no tool says so.
    const catalog = readFileSync(join(SKIN, 'catalog', 'table.css'), 'utf8');
    const names = [...catalog.matchAll(/@custom-selector\s+(:--oc-table-ratings-[\w-]+)\s+\.ratingsDatatable/gu)].map(
      ([, name]) => name ?? '',
    );
    expect(names.length).toBeGreaterThan(5);
    const kitFiles = readdirSync(join(SKIN, 'kit')).filter((file) => file.endsWith('.css'));
    const styles = kitFiles.map((file) => readFileSync(join(SKIN, 'kit', file), 'utf8')).join('\n');
    for (const name of names) expect(styles).not.toMatch(new RegExp(`[\\w\\])>+~] ${name}(?![\\w-])`, 'u'));
  });

  it('give every column but Name and Organization a set width, so values arrive without moving a column', () => {
    const columns = (name: string) =>
      new RegExp(`\\n${name} \\{[^}]*grid-template-columns:\\s*([^;]*);`, 'u').exec(kit)?.[1]?.replace(/\s+/gu, ' ');
    const tracks = (...names: string[]) =>
      `var( --oc-table-tracks, ${names.map((name) => `var(--oc-track-${name})`).join(' ')} )`;
    expect(columns(':--oc-table-ratings-row')).toBe(
      tracks('place', 'who', 'name', 'organization', 'contests', 'peak', 'rating'),
    );
    expect(columns(':--oc-table-ratings-row-of-organization')).toBe(
      tracks('place', 'who', 'name', 'since', 'contests', 'peak', 'rating'),
    );
    const list = /\n:--oc-table-ratings-list \{([^}]*)\}/u.exec(kit)?.[1] ?? '';
    const widths = [...list.matchAll(/--oc-track-([\w-]+): ([^;]+);/gu)].map(([, name, width]) => [name, width]);
    expect(widths).toEqual([
      ['place', 'var(--oc-list-place)'],
      ['who', 'var(--oc-list-who-width)'],
      ['name', 'minmax(0, 1fr)'],
      ['organization', 'minmax(0, 1.6fr)'],
      ['since', '40px'],
      ['contests', '56px'],
      ['peak', '48px'],
      ['rating', '48px'],
    ]);
  });

  it('write a rank title in the text color, larger than a row, so the colors stay with the people', () => {
    const name = /\n\.oc-rank-band__name \{([^}]*)\}/u.exec(kit)?.[1] ?? '';
    expect(name).toMatch(/\bcolor: var\(--site-text\);/u);
    expect(name).toMatch(/\bfont: 600 18px\/24px/u);
  });
});
