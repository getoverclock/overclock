import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { REPO_DIR } from '../lab/paths';
import { filesToRunAgain } from './test-run';

describe('files to run again', () => {
  const file = (name: string, from: number, to: number) => ({ name, from, to, failures: [] });
  const holds = [{ from: 100, to: 200 }];

  it('are the failed ones when each ran wholly during a hold', () => {
    const report = { failed: [file('a', 100, 120), file('b', 150, 200)], errorsOutsideTests: 0 };
    expect(filesToRunAgain(report, holds)).toEqual(['a', 'b']);
  });

  it('are none when one failed at full speed, without a hold, or beside an error outside a test', () => {
    const held = file('a', 100, 120);
    expect(filesToRunAgain({ failed: [held, file('b', 201, 300)], errorsOutsideTests: 0 }, holds)).toEqual([]);
    // A part of the time at full speed is enough to count.
    expect(filesToRunAgain({ failed: [held, file('b', 99, 150)], errorsOutsideTests: 0 }, holds)).toEqual([]);
    expect(filesToRunAgain({ failed: [held, file('b', 150, 201)], errorsOutsideTests: 0 }, holds)).toEqual([]);
    expect(filesToRunAgain({ failed: [held], errorsOutsideTests: 0 }, [])).toEqual([]);
    expect(filesToRunAgain({ failed: [held], errorsOutsideTests: 1 }, holds)).toEqual([]);
  });
});

/** Runs a real Vitest on one test file in a folder of its own, with a measurement that holds it from the start or not. */
describe('a test run', () => {
  let root = '';
  let locks = '';

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'oc-test-run-guard-')));
    locks = join(root, 'agents/locks');
    mkdirSync(join(locks, 'measure1'), { recursive: true });
    symlinkSync(join(REPO_DIR, 'node_modules'), join(root, 'node_modules'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  interface Scene {
    /** The file `one.test.mjs`. `held()` in it tells whether the hold lasts. */
    readonly file: string;
    readonly isHeld?: boolean;
    /** Holds the second run too. Else the hold ends when the first run has ended. */
    readonly isHeldAgain?: boolean;
    readonly args?: readonly string[];
    readonly env?: Record<string, string>;
  }

  /** A sound test starts late on a crowded Mac: it took 515 ms at a load over 100. */
  const LIMIT_MS = 5000;
  const START = 'Fri Dec 25 23:07:00 2026';

  async function run({ file, isHeld = true, isHeldAgain = false, args = [], env = {} }: Scene) {
    const held = join(locks, 'measure1/held');
    const helpers = (name: string): string => `
      import { appendFileSync, existsSync } from 'node:fs';
      import { beforeAll, describe, expect, it } from 'vitest';
      const held = () => existsSync(${JSON.stringify(held)});
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      appendFileSync(${JSON.stringify(join(root, 'runs'))}, '${name} ');`;
    // A second hold must begin before the second run does. The runner looks twice a second, so it has seen it then.
    const waitForHold = `import { existsSync } from 'node:fs';
      while (!existsSync(${JSON.stringify(held)})) await new Promise((done) => setTimeout(done, 100));
      await new Promise((done) => setTimeout(done, 1500));`;
    writeFileSync(
      join(root, 'vitest.config.mjs'),
      `${isHeldAgain ? waitForHold : ''}\nexport default { test: { testTimeout: ${String(LIMIT_MS)} } };`,
    );
    writeFileSync(join(root, 'one.test.mjs'), `${helpers('one')}\n${file}`);
    writeFileSync(join(root, 'sound.test.mjs'), `${helpers('sound')}\nit('is sound', () => {});`);
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', join(import.meta.dirname, 'test-run.ts'), '--root', root, ...args],
      { cwd: REPO_DIR, env: { ...process.env, OC_AGENTS_DIR: join(root, 'agents'), OC_TEST_ONCE: '', ...env } },
    );
    if (isHeld) {
      writeFileSync(join(locks, 'measure1/pid'), String(process.pid));
      writeFileSync(held, `1 ${START}\n${String(child.pid)} ${START}\n`);
    }
    let text = '';
    let hasEnded = false;
    const read = (part: Buffer): void => {
      text += part.toString();
      if (hasEnded || !text.includes('run again at full speed')) return;
      hasEnded = true;
      rmSync(held, { force: true });
      // The runner looks twice a second, so it sees the end before the next hold.
      if (isHeldAgain)
        setTimeout(() => {
          writeFileSync(held, `${String(child.pid)} ${START}\n`);
        }, 600);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    const [code] = (await once(child, 'close')) as [number];
    const files = readFileSync(join(root, 'runs'), 'utf8').trim().split(' ');
    const list = join(root, 'reviews/launch-unseen/flaky.md');
    return {
      code,
      runs: files.filter((name) => name === 'one').length,
      runsOfSoundFile: files.filter((name) => name === 'sound').length,
      text,
      list: existsSync(list) ? readFileSync(list, 'utf8') : '',
    };
  }

  const OVER_THE_LIMIT_WHILE_HELD = `it('one', async () => { await wait(1); if (held()) await wait(${String(10 * LIMIT_MS)}); });`;
  const HANGS = `it('one', async () => { await wait(1); await new Promise(() => {}); });`;
  const HOOK_FAILS_WHILE_HELD = `describe('group', () => {
    beforeAll(() => { if (held()) throw new Error('the hook broke'); });
    it('one', () => {});
  });`;

  it('is green when a sound test went over its limit only because a measurement held it', async () => {
    const { code, runs, runsOfSoundFile, text, list } = await run({ file: OVER_THE_LIMIT_WHILE_HELD });
    expect({ code, runs, runsOfSoundFile }, text).toEqual({ code: 0, runs: 2, runsOfSoundFile: 1 });
    const first = /RED while a measurement held it: .*one\.test\.mjs, "one": Test timed out in 5000ms.*OPEN: explain/;
    expect(text).toMatch(first);
    expect(list).toMatch(first);
    expect(list).toContain('second run of these files: green');
  }, 180_000);

  it('repeats only the failed file also when files are named', async () => {
    const args = ['one.test.mjs', 'sound.test.mjs'];
    const { code, runs, runsOfSoundFile, text } = await run({ file: OVER_THE_LIMIT_WHILE_HELD, args });
    expect({ code, runs, runsOfSoundFile }, text).toEqual({ code: 0, runs: 2, runsOfSoundFile: 1 });
  }, 180_000);

  it('writes down a failure in a hook of a suite, where the tests are only skipped', async () => {
    const { code, runs, text, list } = await run({ file: HOOK_FAILS_WHILE_HELD });
    expect({ code, runs }, text).toEqual({ code: 0, runs: 2 });
    expect(list).toMatch(/RED while a measurement held it: .*one\.test\.mjs, suite "group": the hook broke/);
  }, 180_000);

  it('is red when a test hangs, also when a measurement held the first run', async () => {
    const { code, runs, text, list } = await run({ file: HANGS });
    expect({ code, runs }, text).toEqual({ code: 1, runs: 2 });
    expect(list).toMatch(/second run of these files: red$/m);
  }, 180_000);

  it('is red with its reason and without a third run when a measurement held the second run too', async () => {
    const { code, runs, text, list } = await run({ file: HANGS, isHeldAgain: true });
    expect({ code, runs }, text).toEqual({ code: 1, runs: 2 });
    expect(list).toContain('second run of these files: red, held twice');
  }, 180_000);

  it('is red after one run in a release run, with OC_TEST_ONCE=1, whatever held it', async () => {
    const { code, runs, text } = await run({ file: OVER_THE_LIMIT_WHILE_HELD, env: { OC_TEST_ONCE: '1' } });
    expect({ code, runs }, text).toEqual({ code: 1, runs: 1 });
  }, 180_000);

  it('is red after one run when no measurement held it', async () => {
    const { code, runs, text } = await run({ file: HANGS, isHeld: false });
    expect({ code, runs }, text).toEqual({ code: 1, runs: 1 });
  }, 180_000);

  it('is what `pnpm test` starts, in a heavy slot', () => {
    const { scripts } = JSON.parse(readFileSync(join(REPO_DIR, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(scripts.test).toBe('bash tools/agents/heavy tsx tools/agents/test-run.ts');
    expect(scripts['check:all']).toContain('pnpm test');
  });
});
