import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NOTICES_FILE } from '../../src/platforms/codeforces/notices-file';

const ROOT = join(import.meta.dirname, '..', '..');

/** `THIRD_PARTY_NOTICES.md` as the text that ships: a link into the repository leads nowhere from the package. */
export function noticesText(): string {
  return readFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8').replaceAll(/\[([^\]]+)\]\(\.\.\/[^)]*\)/g, '$1');
}

/** The licences of Overclock itself, by their name in the package: MIT alone would read as if it covered the artwork. */
const OWN_LICENCES = {
  'LICENSE.txt': 'LICENSE',
  'LICENSE-ARTWORK.txt': 'LICENSE-ARTWORK',
  'TRADEMARK.txt': 'TRADEMARK.md',
} as const;

/** The notices, the licence file of Lava, which lies beside its theme file, and the licences of Overclock itself. */
export const noticeFiles = (): { relativeDest: string; contents: string }[] => [
  { relativeDest: NOTICES_FILE, contents: noticesText() },
  {
    relativeDest: 'LICENSE-lava.txt',
    contents: readFileSync(join(ROOT, 'src', 'themes', 'library', 'LICENSE-lava.txt'), 'utf8'),
  },
  ...Object.entries(OWN_LICENCES).map(([relativeDest, file]) => ({
    relativeDest,
    contents: readFileSync(join(ROOT, file), 'utf8'),
  })),
];
