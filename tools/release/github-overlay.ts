/**
 * Adds the files that only the GitHub package holds to a checkout of the public source (docs/release/releasing.md):
 * `pnpm release:overlay <folder of the private checkout>`. `github-overlay.json` names each of them. It copies nothing
 * when a file is missing, is not the listed one, or when the other checkout has a logo that no list names.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { SHARE_LOGO_DIR } from '../../src/platforms/codeforces/features/share-card/share-logos';
import { STORE_SHARE_LOGO_FILES } from '../build/share-logos';

const ROOT = join(import.meta.dirname, '..', '..');

export interface OverlayFile {
  readonly path: string;
  readonly sha256: string;
  readonly reason: string;
}

export const readOverlay = (): readonly OverlayFile[] =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'github-overlay.json'), 'utf8')) as OverlayFile[];

/** Every reason not to take the files of the overlay from the checkout `from`. */
export function overlayProblems(from: string, overlay: readonly OverlayFile[]): string[] {
  const listed = new Set([
    ...overlay.map(({ path }) => path),
    ...[...STORE_SHARE_LOGO_FILES].map((file) => `public/${file}`),
  ]);
  const logoFolder = join(from, 'public', SHARE_LOGO_DIR);
  const logos = existsSync(logoFolder) ? readdirSync(logoFolder).map((name) => `public/${SHARE_LOGO_DIR}${name}`) : [];
  return [
    ...overlay.flatMap(({ path, sha256 }) => {
      const file = join(from, path);
      if (!existsSync(file)) return [`${path} is missing.`];
      const found = createHash('sha256').update(readFileSync(file)).digest('hex');
      return found === sha256 ? [] : [`${path} is not the listed file. Its SHA-256 is ${found}.`];
    }),
    ...logos.filter((path) => !listed.has(path)).map((path) => `${path} is on no list.`),
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const from = process.argv[2];
  if (!from) throw new Error('Name the folder of the private checkout: pnpm release:overlay <folder>');
  const overlay = readOverlay();
  const problems = overlayProblems(from, overlay);
  if (problems.length > 0) {
    console.error(`Nothing was copied:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
    process.exit(1);
  }
  for (const { path } of overlay) {
    // The public source has no folder for files that it does not hold.
    mkdirSync(join(ROOT, dirname(path)), { recursive: true });
    copyFileSync(join(from, path), join(ROOT, path));
  }
  console.log(JSON.stringify({ copied: overlay.length }));
}
