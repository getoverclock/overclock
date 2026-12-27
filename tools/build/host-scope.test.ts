import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { otherHosts, otherHostsInSource } from './host-scope';

const ROOT = join(import.meta.dirname, '../..');

describe('host scope', () => {
  it('names codeforces.com and no other host in every match list of the source', () => {
    const files = readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => join('src', file));
    const found = ['wxt.config.ts', ...files].flatMap((file) =>
      otherHostsInSource(readFileSync(join(ROOT, file), 'utf8')).map((pattern) => `${file}: ${pattern}`),
    );
    expect(files.length).toBeGreaterThan(100);
    expect(found).toEqual([]);
  });

  it('names codeforces.com and no other host in the reviewed manifest', () => {
    const snapshot = JSON.parse(readFileSync(join(ROOT, 'tools/release/manifest-snapshot.json'), 'utf8')) as {
      host_permissions: string[];
      content_script_matches: Record<string, string[]>;
    };
    const content = Object.values(snapshot.content_script_matches).map((matches) => ({ matches }));
    expect(content).toHaveLength(3);
    expect(otherHosts({ ...snapshot, content_scripts: content })).toEqual([]);
  });

  it.each([
    [{ host_permissions: ['https://*.codeforces.com/*'] }, 'https://*.codeforces.com/*'],
    [{ optional_host_permissions: ['https://codeforces.org/*'] }, 'https://codeforces.org/*'],
    [{ content_scripts: [{ matches: ['http://codeforces.com/*'] }] }, 'http://codeforces.com/*'],
    [{ web_accessible_resources: [{ matches: ['<all_urls>'] }] }, '<all_urls>'],
    [
      { externally_connectable: { matches: ['https://codeforces.com.evil.org/*'] } },
      'https://codeforces.com.evil.org/*',
    ],
  ])('finds another host in %j', (manifest, pattern) => {
    expect(otherHosts(manifest)).toEqual([pattern]);
  });

  it('finds match patterns in source text and leaves other text alone', () => {
    expect(
      otherHostsInSource("matches: ['https://codeforces.com/*', 'https://*.codeforces.com/*', '<all_urls>']"),
    ).toEqual(['https://*.codeforces.com/*', '<all_urls>']);
    expect(otherHostsInSource("fetch('https://example.org/a.json'); '*://*/*'")).toEqual(['*://*/*']);
  });
});
