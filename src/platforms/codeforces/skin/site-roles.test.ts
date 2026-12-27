import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = join(import.meta.dirname, '../../..');
const files = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(?:css|ts)$/.test(file));
const read = (file: string): string => readFileSync(join(SOURCE, file), 'utf8');

describe('the color roles of the skin', () => {
  it('are all declared, because a role that is not leaves a text in the color around it', () => {
    const declared = new Set(
      files.flatMap((file) => [...read(file).matchAll(/(--site-[\w-]+)['"]?\s*[:,]/g)]).map((role) => role[1]),
    );
    const missing = files
      .filter((file) => file.startsWith('platforms/codeforces/skin/') && file.endsWith('.css'))
      .flatMap((file) =>
        [...read(file).matchAll(/var\((--site-[\w-]+)\)/g)]
          .filter(([, role]) => !declared.has(role))
          .map(([, role]) => `${file}: ${String(role)}`),
      );
    expect(missing).toEqual([]);
  });
});
