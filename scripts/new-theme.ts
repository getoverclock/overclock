/**
 * `pnpm theme:new <id> [--light]` writes src/themes/library/<id>.tokens.json, starting from Overclock Dark (or
 * Overclock Light) so the file is valid at once. Edit its colors and attribution, then run `pnpm generate:themes`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { parseThemeFile } from '../src/themes/theme-file';
import { LIBRARY_DIR, writeThemeFile } from './theme-files';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { light: { type: 'boolean' } } });
const id = positionals[0];
if (!id) throw new Error('usage: pnpm theme:new <id> [--light]');
if (existsSync(join(LIBRARY_DIR, `${id}.tokens.json`))) throw new Error(`src/themes/library/${id}.tokens.json exists`);

const templateFile = values.light ? 'overclock-light.tokens.json' : 'overclock-dark.tokens.json';
const template = parseThemeFile(JSON.parse(readFileSync(join(LIBRARY_DIR, templateFile), 'utf8')), templateFile);
const name = id.replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
console.log(
  await writeThemeFile({
    ...template,
    id,
    name,
    author: 'Your name',
    source: 'https://example.com/where-the-palette-comes-from',
    license: 'MIT',
  }),
);
