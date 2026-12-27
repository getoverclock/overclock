import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { homeMarksDrawnIn, logoLeaks, STORE_DEFAULT_HOME_MARK } from './store-logo';

const STORE_DIR = join('.output', 'store');

/** The store build's environment: the caller's without `OC_LAB*`, which would put the lab host in the manifest. */
export function storeBuildEnvWithoutLabVariables(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('OC_LAB'))),
    OC_STORE: '1',
    OC_OUT_DIR: STORE_DIR,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const command = process.argv[2];
  if (command !== 'build' && command !== 'zip') {
    console.error('usage: tsx tools/build/store-cli.ts build|zip');
    process.exit(2);
  }
  const result = spawnSync('pnpm', ['exec', 'wxt', command], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: storeBuildEnvWithoutLabVariables(process.env),
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  const leaks = logoLeaks(join(STORE_DIR, 'chrome-mv3'));
  if (leaks.length > 0) {
    console.error(`the store build holds parts of the redrawn Codeforces logo:\n${leaks.join('\n')}`);
    process.exit(1);
  }
  const script = readFileSync(join(STORE_DIR, 'chrome-mv3', 'content-scripts', 'codeforces.js'), 'utf8');
  const drawn = homeMarksDrawnIn(script);
  if (drawn.join() !== STORE_DEFAULT_HOME_MARK) {
    console.error(
      `the content script draws ${drawn.join(', ') || 'no home mark'}, not ${STORE_DEFAULT_HOME_MARK} alone`,
    );
    process.exit(1);
  }
  console.log('store build: no part of the redrawn Codeforces logo, and one home mark in the content script');
}
