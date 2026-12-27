/**
 * Makes the folder of the picture server and says what is in it. It deploys nothing.
 *
 *   pnpm pictures:pack [--out <folder>] [--full]   adds the packs of this checkout to the folder
 *   pnpm pictures:pack --check <address>           asks a server for these packs and compares every byte
 *
 * It only adds files: an extension that a person has not updated still asks for the pack of its own version. The packs
 * are the ones of the store build. `--full` makes the ones of the GitHub build, with logos that have no free license.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { type BuiltPack, PACK_IDS, packOfCheckout } from '../build/picture-packs';
import { serverFiles } from './server-files';

const ROOT = join(import.meta.dirname, '..', '..');
/** Of the free plan of Cloudflare Pages. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 20_000;

const { values: options } = parseArgs({
  options: {
    out: { type: 'string', default: join(ROOT, '.output', 'pictures') },
    full: { type: 'boolean', default: false },
    check: { type: 'string' },
  },
});

const packs: BuiltPack[] = PACK_IDS.map((pack) => packOfCheckout(pack, !options.full));
const files = serverFiles(packs);
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

async function checkServer(address: string): Promise<void> {
  const faults: string[] = [];
  for (const [path, contents] of files) {
    // Pages reads this file and does not serve it.
    if (path === '_headers') continue;
    const answer = await fetch(`${address.replace(/\/$/u, '')}/${path}`, { redirect: 'error' });
    const bytes = new Uint8Array(await answer.arrayBuffer());
    if (!answer.ok) faults.push(`${path}: status ${String(answer.status)}`);
    else if (sha256(bytes) !== sha256(contents)) faults.push(`${path}: other bytes than this checkout makes`);
    else if (answer.headers.get('access-control-allow-origin') !== '*')
      faults.push(`${path}: no Access-Control-Allow-Origin: *`);
  }
  if (faults.length > 0) {
    console.error(`Do not release a build that asks ${address}:\n${faults.map((fault) => `- ${fault}`).join('\n')}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, address, files: files.size - 1 }));
}

function writeFolder(out: string): void {
  let added = 0;
  for (const [path, contents] of files) {
    const target = join(out, path);
    if (existsSync(target) && readFileSync(target).equals(contents)) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
    added++;
  }
  const all = readdirSync(out, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  const sizes = all.map((entry) => statSync(join(entry.parentPath, entry.name)).size);
  if (all.length > MAX_FILES || Math.max(...sizes) > MAX_FILE_BYTES)
    throw new Error(`${out} is over a limit of Cloudflare Pages: ${String(all.length)} files`);
  console.log(
    JSON.stringify({
      out,
      added,
      files: all.length,
      bytes: sizes.reduce((sum, size) => sum + size, 0),
      packs: packs.map(({ facts, manifest }) => ({ pack: manifest.pack, parts: manifest.parts.length, ...facts })),
      deploy: `pnpm dlx wrangler pages deploy ${out} --project-name overclock-pictures --branch main`,
    }),
  );
}

if (options.check === undefined) writeFolder(options.out);
else await checkServer(options.check);
