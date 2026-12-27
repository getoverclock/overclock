import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { PackId } from '../../src/platforms/codeforces/pictures/picture-packs.ts';
import type { PlacePictureFile } from '../../src/platforms/codeforces/ratings/place-picture-data.ts';
import type { BuiltPack } from '../build/picture-packs.ts';

const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');

/** The first bytes of the two kinds of picture a pack may hold. */
const SIGNATURES: Readonly<Record<string, (bytes: Buffer) => boolean>> = {
  avif: (bytes) => /^ftyp(?:avif|avis)$/u.test(bytes.toString('latin1', 4, 12)),
  webp: (bytes) => bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP',
};

/**
 * Every answer may be kept for good, because a changed file has another address. Pages adds
 * `Access-Control-Allow-Origin: *` itself, and `pnpm pictures:pack --check` looks for it. `nosniff` and the policy keep a
 * browser from reading a file of ours as a page or a script.
 */
const HEADERS = `/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'none'
  X-Robots-Tag: noindex
`;

/** The credits of the files of a pack. A licence asks for them wherever the pictures are handed out, so here too. */
function creditsOf(pack: PackId, names: ReadonlySet<string>): string {
  const json = (path: string): unknown => JSON.parse(readFileSync(join(PUBLIC_DIR, path), 'utf8'));
  const credits =
    pack === 'places'
      ? (json('places/places.json') as PlacePictureFile).pictures.filter(({ key }) => names.has(`${key}.avif`))
      : (json('institutions/logo-attribution.json') as { file: string }[]).filter(({ file }) => names.has(file));
  const credited = new Set(credits.map((credit) => ('file' in credit ? credit.file : `${credit.key}.avif`)));
  const missing = [...names].filter((name) => !credited.has(name));
  if (missing.length > 0) throw new Error(`no credit for ${missing.join(', ')}`);
  return JSON.stringify(credits, null, 1);
}

/** Every file of the server by its path. */
export function serverFiles(packs: readonly BuiltPack[]): Map<string, Buffer> {
  const files = new Map<string, Buffer>([['_headers', Buffer.from(HEADERS)]]);
  for (const { facts, manifest, manifestText, parts } of packs) {
    const names = new Set<string>();
    for (const part of manifest.parts) {
      let at = 0;
      for (const { name, bytes } of part.files) {
        const picture = parts.get(part.path)?.subarray(at, (at += bytes));
        const kind = name.slice(name.lastIndexOf('.') + 1);
        if (!picture || !SIGNATURES[kind]?.(picture)) throw new Error(`${name} is no ${kind} picture`);
        names.add(name);
      }
    }
    const folder = `${manifest.pack}/${facts.version}`;
    files.set(`${folder}/manifest.json`, Buffer.from(manifestText));
    files.set(`${folder}/credits.json`, Buffer.from(creditsOf(manifest.pack, names)));
    for (const [path, contents] of parts) files.set(`${manifest.pack}/${path}`, contents);
  }
  return files;
}
