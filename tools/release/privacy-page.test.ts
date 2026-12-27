import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');

/** The keys of the page's own storage that the source names, `oc-x`, or `oc-x:` for one key per contest or panel. */
function pageStorageKeys(): string[] {
  const keys = new Set<string>();
  for (const file of readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts') || /\.(?:test|generated)\.ts$/.test(file)) continue;
    const source = readFileSync(join(ROOT, 'src', file), 'utf8');
    for (const pattern of [
      /const \w*KEY\w* = '(oc-[\w-]+:?)'/g,
      /const \w*PREFIX\w* = '(oc-[\w-]+:)'/g,
      /=> `(oc-[\w-]+:)\$\{/g,
      /return `(oc-[\w-]+:)\$\{/g,
    ])
      for (const [, key = ''] of source.matchAll(pattern)) keys.add(key);
  }
  return [...keys].sort();
}

describe('docs/privacy.md', () => {
  it('names every key that Overclock keeps in the storage of codeforces.com', () => {
    const page = readFileSync(join(ROOT, 'docs', 'privacy.md'), 'utf8');
    const keys = pageStorageKeys();
    expect(keys).toContain('oc-virtual-run-ends-at');
    expect(keys.filter((key) => !page.includes(`\`${key}\``))).toEqual([]);
  });
});
