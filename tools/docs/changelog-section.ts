/**
 * Prints the entry of one version from CHANGELOG.md, for the text of its GitHub release:
 * `tsx tools/docs/changelog-section.ts 1.0.0`. Exits 1 when there is none or when it is not dated yet.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The text under `## <version> (<date>)`, without the heading. Throws when the version has no dated entry. */
export function changelogSection(changelog: string, version: string): string {
  const [, ...entries] = changelog.split(/^## /m);
  const entry = entries.find((text) => text.split(/\s/, 1)[0] === version);
  if (entry === undefined) throw new Error(`CHANGELOG.md has no entry for ${version}.`);
  const [heading = '', ...body] = entry.split('\n');
  if (!/\(\d{4}-\d{2}-\d{2}\)$/.test(heading.trim()))
    throw new Error(`The entry "${heading.trim()}" of CHANGELOG.md has no date. Write "## ${version} (YYYY-MM-DD)".`);
  return body.join('\n').trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const changelog = readFileSync(join(import.meta.dirname, '..', '..', 'CHANGELOG.md'), 'utf8');
    console.log(changelogSection(changelog, process.argv[2] ?? ''));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
