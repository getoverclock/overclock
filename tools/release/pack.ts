/**
 * Makes the package of a release (docs/release/releasing.md): `pnpm release:pack`. Builds the store zip, verifies it,
 * and puts it with its SHA-256 and the source maps of the same commit in `.local/releases/v<version>/`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { storeBuildEnvWithoutLabVariables } from '../build/store-cli';
import { launchAddressProblem } from './launch-addresses';
import { readZip } from './read-zip';
import { releaseFactsOfCheckout, storeZipPath, storeZipProblems, zipSummary } from './verify-store-zip';

const ROOT = join(import.meta.dirname, '..', '..');
const MAPS_OUT_DIR = join('.output', 'release-maps');

const SOURCE_MAP_COMMENT = /\n?\/\/# sourceMappingURL=\S+\s*$/;

/** The hash in the name of a chunk that a script imports. It always has eight characters, so no column in a map moves. */
const IMPORTED_CHUNK_HASH = /(?<=["'`]\.\/[\w.-]+-)[\w-]{8}(?=\.js["'`])/g;

const codeOf = (contents: Buffer): string =>
  contents.toString('utf8').replace(SOURCE_MAP_COMMENT, '').trimEnd().replace(IMPORTED_CHUNK_HASH, '');

/**
 * The source map of each script in the zip, by the script's path, and the scripts that have none. `built` holds the
 * files of a build with source maps. A script is found there by its code, because the source map comment changes the
 * hash in the name of a chunk, and with it the name in every script that imports the chunk.
 */
export function sourceMapsOfScripts(
  shipped: ReadonlyMap<string, Buffer>,
  built: ReadonlyMap<string, Buffer>,
): { maps: Map<string, Buffer>; unmapped: string[] } {
  const mapsByCode = new Map<string, Buffer>();
  for (const [name, contents] of built) {
    const map = built.get(`${name}.map`);
    if (map) mapsByCode.set(codeOf(contents), map);
  }
  const maps = new Map<string, Buffer>();
  const unmapped: string[] = [];
  for (const [name, contents] of shipped) {
    if (!name.endsWith('.js')) continue;
    const map = mapsByCode.get(codeOf(contents));
    if (map) maps.set(name, map);
    else unmapped.push(name);
  }
  return { maps, unmapped };
}

function filesIn(dir: string): Map<string, Buffer> {
  return new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        return [path.slice(dir.length + 1).replaceAll('\\', '/'), readFileSync(path)];
      }),
  );
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function pack(): void {
  const missingAddresses = launchAddressProblem();
  if (missingAddresses !== null) stop(missingAddresses);
  const git = (...args: string[]): string => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();
  const run = (args: string[], env: NodeJS.ProcessEnv): void => {
    execFileSync('pnpm', args, { cwd: ROOT, env, stdio: 'inherit', shell: process.platform === 'win32' });
  };
  const stopOnChangedFiles = (when: string): void => {
    const changed = git('status', '--porcelain');
    if (changed) stop(`${when}, so the package would match no commit. Commit or remove these files:\n${changed}`);
  };
  stopOnChangedFiles('Files changed since the last commit');

  const facts = releaseFactsOfCheckout();
  const zipPath = storeZipPath(facts.packageVersion);
  run(['zip:store'], process.env);
  const zip = readFileSync(zipPath);
  const problems = storeZipProblems(zip, facts);
  if (problems.length > 0) stop(`Do not upload ${zipPath}:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);

  const mapsDir = join(ROOT, MAPS_OUT_DIR);
  run(['exec', 'wxt', 'build'], {
    ...storeBuildEnvWithoutLabVariables(process.env),
    OC_LAB_SOURCEMAP: '1',
    OC_OUT_DIR: MAPS_OUT_DIR,
  });
  const { maps, unmapped } = sourceMapsOfScripts(readZip(zip), filesIn(join(mapsDir, 'chrome-mv3')));
  if (unmapped.length > 0) {
    stop(
      `No source map fits ${unmapped.join(', ')}: the build with source maps made other code. Compare .output/store and ${MAPS_OUT_DIR} to find what depends on source maps.`,
    );
  }
  stopOnChangedFiles('The build changed files');

  const summary = { ...zipSummary(zip, facts), commit: git('rev-parse', 'HEAD') };
  const releaseDir = join(ROOT, '.local', 'releases', `v${facts.packageVersion}`);
  const zipName = basename(zipPath);
  rmSync(releaseDir, { recursive: true, force: true });
  mkdirSync(releaseDir, { recursive: true });
  writeFileSync(join(releaseDir, zipName), zip);
  writeFileSync(join(releaseDir, `${zipName}.sha256`), `${summary.sha256}  ${zipName}\n`);
  writeFileSync(join(releaseDir, 'release.json'), `${JSON.stringify(summary, null, 2)}\n`);
  for (const [name, contents] of maps) {
    const target = join(releaseDir, 'maps', `${name}.map`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }
  rmSync(mapsDir, { recursive: true, force: true });
  console.log(JSON.stringify({ ...summary, folder: releaseDir }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) pack();
