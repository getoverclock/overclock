/**
 * Checks the pictures, the icon and the short description of the store page before an upload (docs/store/README.md):
 *
 *   pnpm exec tsx tools/store/check-pack.mts [folder in place of docs/store] [file in place of the icon]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PNG } from 'pngjs';

import { REPO_DIR } from '../lab/paths';
import { ICON_ARTWORK, ICON_FILE, ICON_SIZE, MAX_SUMMARY, PACK, STORE_DIR } from './pack';

const [folder = STORE_DIR, icon = ICON_FILE] = process.argv.slice(2);
const problems: string[] = [];

const PNG_START = '89504e470d0a1a0a';
/** The color types of a PNG with an alpha channel: gray with alpha, and RGB with alpha. */
const ALPHA_TYPES = [4, 6];

for (const { file, width, height } of PACK) {
  const path = join(folder, file);
  if (!existsSync(path)) {
    problems.push(`${file} is missing`);
    continue;
  }
  const png = readFileSync(path);
  if (png.toString('hex', 0, 8) !== PNG_START) {
    problems.push(`${file} is not a PNG`);
    continue;
  }
  const [isWide, isHigh] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  if (isWide !== width || isHigh !== height)
    problems.push(
      `${file} is ${String(isWide)}x${String(isHigh)}, and the store takes ${String(width)}x${String(height)}`,
    );
  if (ALPHA_TYPES.includes(png.readUInt8(25)) || png.includes('tRNS')) problems.push(`${file} has an alpha channel`);
}

const drawn = PNG.sync.read(readFileSync(icon));
const alphaAt = (x: number, y: number): number => drawn.data[(y * drawn.width + x) * 4 + 3] ?? 0;
if (drawn.width !== ICON_SIZE || drawn.height !== ICON_SIZE)
  problems.push(
    `The icon is ${String(drawn.width)}x${String(drawn.height)}, and the store takes ${String(ICON_SIZE)}x${String(ICON_SIZE)}`,
  );
const xs = Array.from({ length: drawn.width }, (_, x) => x);
const ys = Array.from({ length: drawn.height }, (_, y) => y);
const columns = xs.filter((x) => ys.some((y) => alphaAt(x, y) > 0));
const rows = ys.filter((y) => xs.some((x) => alphaAt(x, y) > 0));
const [artWide, artHigh] = [columns, rows].map((lines) => (lines.at(-1) ?? -1) - (lines[0] ?? 0) + 1);
const artwork = `${String(artWide)}x${String(artHigh)}`;
if (Math.max(artWide ?? 0, artHigh ?? 0) > ICON_ARTWORK)
  problems.push(
    `The artwork of the icon is ${artwork}, and the store takes ${String(ICON_ARTWORK)}x${String(ICON_ARTWORK)}`,
  );
if ([0, drawn.width - 1].some((x) => [0, drawn.height - 1].some((y) => alphaAt(x, y) > 0)))
  problems.push('A corner of the icon is not transparent');

const inManifest = /description:\s*'([^']+)'/.exec(readFileSync(join(REPO_DIR, 'wxt.config.ts'), 'utf8'))?.[1] ?? '';
const inListing =
  /\*\*Short description\*\*[^>]*> (.+)/.exec(readFileSync(join(folder, 'listing.md'), 'utf8'))?.[1] ?? '';
for (const [where, text] of [
  ['wxt.config.ts', inManifest],
  ['listing.md', inListing],
] as const) {
  if (text === '') problems.push(`${where} has no short description`);
  if (text.length > MAX_SUMMARY)
    problems.push(
      `The short description in ${where} has ${String(text.length)} characters, and the store takes ${String(MAX_SUMMARY)}`,
    );
}
if (inManifest !== inListing) problems.push('The short descriptions of listing.md and wxt.config.ts differ');

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(
    `The store pack is ready: ${String(PACK.length)} pictures, an icon with artwork of ${artwork}, a short description of ${String(inListing.length)} characters`,
  );
}
