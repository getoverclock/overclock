// Writes public/ranks/ and the table of artwork boxes in rank-emblem.ts. See README.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { artworkBox } from './artwork-boxes';
import { rankFiles, RANKS, SIZES } from './finished-files';

const REPOSITORY = join(import.meta.dirname, '../..');
const EMBLEM = join(REPOSITORY, 'src/platforms/codeforces/ui/rank-emblem.ts');

const files = rankFiles();
let bytes = 0;
for (const [name, svg] of files) {
  writeFileSync(join(REPOSITORY, 'public/ranks', name), svg);
  bytes += svg.length;
}

const rows = RANKS.map((rank) => {
  const cells = Object.keys(SIZES).map((form) => {
    const drawing = (tone: string): string => files.get(`${rank}-${form}-${tone}.svg`) ?? '';
    return `${form}: [${artworkBox(drawing('dark'), drawing('light'), form).join(', ')}]`;
  });
  return `  ${rank.includes('-') ? `'${rank}'` : rank}: { ${cells.join(', ')} },`;
});
const code = readFileSync(EMBLEM, 'utf8');
const table = /(const ARTWORK_BOXES = \{\n)[\s\S]*?(\n\} as const)/;
if (!table.test(code)) throw new Error('rank-emblem.ts has no ARTWORK_BOXES table');
writeFileSync(
  EMBLEM,
  code.replace(table, (_, start: string, end: string) => start + rows.join('\n') + end),
);

console.log(`${String(files.size)} files, ${String(Math.round(bytes / 1024))} KB`);
