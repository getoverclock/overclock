/**
 * Writes the credits of the typefaces behind the home marks from the licence files of the faces:
 * `pnpm home-marks:licences <folder with <family>/OFL.txt>`. The package gets the notices with one copy of the licence
 * (`public/fonts/LICENSE-home-marks.txt`) and the list for the credits sheet (`public/fonts/home-mark-faces.json`).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { ROOT } from './theme-files';

const FACES = {
  'Abril Fatface': 'abrilfatface',
  'Alfa Slab One': 'alfaslabone',
  Archivo: 'archivo',
  'Copperplate CC': 'copperplatecc',
  'Dela Gothic One': 'delagothicone',
  'JetBrains Mono': 'jetbrainsmono',
  Mulish: 'mulish',
  'Russo One': 'russoone',
  'Space Mono': 'spacemono',
} as const;

const source = process.argv[2];
if (!source) throw new Error('usage: pnpm home-marks:licences <folder of the licence files>');
const out = join(ROOT, 'public/fonts');

const START_OF_LICENCE = 'This Font Software is licensed under the SIL Open Font License, Version 1.1.';
const texts = Object.entries(FACES).map(([face, family]) => {
  const text = readFileSync(join(resolve(source), family, 'OFL.txt'), 'utf8').replaceAll('\r', '');
  const at = text.indexOf(START_OF_LICENCE);
  if (at < 0) throw new Error(`${family}/OFL.txt is not the SIL Open Font License 1.1`);
  return { face, notice: text.slice(0, at).replaceAll(/\s+/g, ' ').trim(), licence: text.slice(at).trim() };
});
const licence = texts.find(({ face }) => face === 'Archivo')?.licence ?? '';
writeFileSync(
  join(out, 'LICENSE-home-marks.txt'),
  `Some home marks of Overclock are outlines of letters from these typefaces. No font file ships.\n\n${texts
    .map(({ face, notice }) => `${face}\n${notice}`)
    .join('\n\n')}\n\n${licence}\n`,
);
writeFileSync(
  join(out, 'home-mark-faces.json'),
  `${JSON.stringify(
    texts.map(({ face, notice }) => ({ face, notice })),
    null,
    2,
  )}\n`,
);
console.log(`wrote the credits of ${String(texts.length)} faces to ${out}`);
