import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { flaggedCountryCodes } from '../../src/platforms/codeforces/ratings/countries';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = join(root, 'node_modules', 'country-flag-icons', '3x2');
const target = join(root, 'public', 'flags');

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
const codes = flaggedCountryCodes();
for (const code of codes) copyFileSync(join(source, `${code}.svg`), join(target, `${code}.svg`));
copyFileSync(join(source, '..', 'LICENSE'), join(target, 'LICENSE.txt'));
console.log(`copied ${codes.length} flags, ${readdirSync(target).length} files in public/flags`);
