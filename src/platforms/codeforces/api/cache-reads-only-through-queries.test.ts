import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dirname, '../../..');
const ALLOWED = ['platforms/codeforces/api/', 'core/storage/'];
const RAW_CACHE_ACCESS = /\b(?:peekCache|cacheStorageKey)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('API cache entries', () => {
  it('are read and dropped only through api/queries.ts, which builds every cache key', () => {
    const hits = sourceFiles(SRC)
      .filter((file) => !ALLOWED.some((path) => relative(SRC, file).startsWith(path)))
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, i) => (RAW_CACHE_ACCESS.test(line) ? [`src/${relative(SRC, file)}:${i + 1}`] : [])),
      );
    expect(hits).toEqual([]);
  });
});
