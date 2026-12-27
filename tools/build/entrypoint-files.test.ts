import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ENTRYPOINTS = join(import.meta.dirname, '../../src/entrypoints');

describe('src/entrypoints', () => {
  it('holds at its top level only files WXT builds as entrypoints, so no test or helper becomes one', () => {
    const files = readdirSync(ENTRYPOINTS, { withFileTypes: true }).filter((entry) => entry.isFile());
    const notEntrypoints = files
      .filter(
        (file) =>
          /\.(test|spec)\.[cm]?[jt]s$/.test(file.name) ||
          !/^export default define(ContentScript|Background|UnlistedScript)\(/m.test(
            readFileSync(join(ENTRYPOINTS, file.name), 'utf8'),
          ),
      )
      .map((file) => file.name);
    expect(notEntrypoints).toEqual([]);
  });
});
