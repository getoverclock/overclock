import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/** The files that write HTML text, each with how many times and why no text from outside can be markup there. */
const HTML_WRITES: Record<string, { writes: number; why: string }> = {
  'src/entrypoints/popup/main.ts': { writes: 1, why: 'theme names and ids pass through escapeText' },
  'src/platforms/codeforces/settings-ui/data-section.ts': { writes: 2, why: 'fixed text' },
  'src/platforms/codeforces/settings-ui/settings-sections.ts': { writes: 6, why: 'fixed text and own icons' },
  'src/platforms/codeforces/skin/adapters/aside-filter-bar.ts': { writes: 1, why: 'one fixed icon' },
};
const HTML_WRITE =
  /\.(?:innerHTML|outerHTML)\s*\+?=(?!=)|\.(?:insertAdjacentHTML|setHTMLUnsafe|createContextualFragment)\(|document\.write(?:ln)?\(/g;

/**
 * The files that make a `blob:` address: the backup download, which runs in an extension page alone, and the download
 * of the share card. The card holds what the person is about to post and stands in the page as a canvas anyway, and its
 * address lives for one second after the press on Save.
 */
const OBJECT_URL_FILES = [
  'src/platforms/codeforces/features/share-card/save-picture.ts',
  'src/platforms/codeforces/settings-ui/data-section.ts',
];

const sources = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', 'src'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));

describe('HTML writes', () => {
  it('stay in the listed files: other code builds nodes with el() or inertCopy()', () => {
    const found = Object.fromEntries(
      sources.flatMap((file) => {
        const writes = readFileSync(file, 'utf8').match(HTML_WRITE)?.length ?? 0;
        return writes ? [[file, writes]] : [];
      }),
    );
    expect(found).toEqual(Object.fromEntries(Object.entries(HTML_WRITES).map(([file, { writes }]) => [file, writes])));
  });
});

describe('blob addresses', () => {
  it('are made only for the backup and the share card: one made on a Codeforces page can be read by its scripts', () => {
    expect(sources.filter((file) => readFileSync(file, 'utf8').includes('createObjectURL'))).toEqual(OBJECT_URL_FILES);
  });
});
