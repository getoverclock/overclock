import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { parseCLI } from 'vitest/node';

import { agentsDir } from '../lab/browser-pool';
import { REPO_DIR } from '../lab/paths';

/**
 * `pnpm test`: Vitest, with one difference. A measurement (tools/agents/measure) holds every heavy job on the slow
 * cores, where several jobs together are about 30 times slower, so a sound test goes over its time limit. When each
 * failed file ran wholly during such a hold, those files run again once the hold is over, and that run decides. A test
 * that hangs or is wrong fails there too. The first failures stay in the output and go into the list of flaky tests.
 * With OC_TEST_ONCE=1, for a release run, every failure counts at once.
 */

export interface Span {
  readonly from: number;
  readonly to: number;
}

/** What tools/agents/test-run-report.ts writes at the end of a run. */
export interface RunReport {
  readonly failed: readonly (Span & { readonly name: string; readonly failures: readonly string[] })[];
  readonly errorsOutsideTests: number;
}

const LOOK_EVERY_MS = 500;

/** The failed files when every one of them ran wholly during a hold, else none: one failure at full speed decides the run. */
export function filesToRunAgain({ failed, errorsOutsideTests }: RunReport, holds: readonly Span[]): string[] {
  if (errorsOutsideTests) return [];
  const ranHeld = (file: Span): boolean => holds.some(({ from, to }) => from <= file.from && to >= file.to);
  return failed.every(ranHeld) ? failed.map(({ name }) => name) : [];
}

/** Whether a running measurement holds this process, and with it the tests that it starts, on the slow cores. */
function isHeld(locks: string): boolean {
  try {
    return readdirSync(locks)
      .filter((name) => /^measure\d+$/.test(name))
      .some((name) => {
        process.kill(Number(readFileSync(join(locks, name, 'pid'), 'utf8')), 0);
        return readFileSync(join(locks, name, 'held'), 'utf8')
          .split('\n')
          .some((line) => line.split(' ', 1)[0] === String(process.pid));
      });
  } catch {
    // No measurement runs, or it ended during the look.
    return false;
  }
}

async function runVitest(args: readonly string[], report: string, locks: string) {
  const vitest = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');
  const child = spawn(
    process.execPath,
    [vitest, 'run', '--reporter=default', `--reporter=${join(import.meta.dirname, 'test-run-report.ts')}`, ...args],
    { stdio: 'inherit', env: { ...process.env, OC_TEST_RUN_REPORT: report } },
  );
  const holds: { from: number; to: number }[] = [];
  let wasHeld = false;
  const look = (): void => {
    const held = isHeld(locks);
    const now = Date.now();
    // From the first look that saw the hold to the last one, so a span is never longer than the hold.
    const last = holds.at(-1);
    if (held && wasHeld && last) last.to = now;
    else if (held) holds.push({ from: now, to: now });
    wasHeld = held;
  };
  look();
  const timer = setInterval(look, LOOK_EVERY_MS);
  const code = await new Promise<number>((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (status) => {
      resolve(status ?? 1);
    });
  });
  look();
  clearInterval(timer);
  return { code, holds };
}

const TO_EXPLAIN = 'OPEN: explain it before RC1, and look whether the test hides a race.';

/** Prints `text` and adds it to the list of flaky tests, so that a failure stays known when the next run is green. */
function note(text: string): void {
  console.error(`test: ${text}`);
  const folder = join(dirname(agentsDir()), 'reviews', 'launch-unseen');
  mkdirSync(folder, { recursive: true });
  appendFileSync(
    join(folder, 'flaky.md'),
    `- ${new Date().toISOString()}, pnpm test in ${basename(REPO_DIR)}: ${text}\n`,
  );
}

async function main(args: readonly string[]): Promise<number> {
  const locks = join(agentsDir(), 'locks');
  const folder = mkdtempSync(join(tmpdir(), 'oc-test-run-'));
  const run = async (runArgs: readonly string[]) => {
    const path = join(folder, 'report.json');
    rmSync(path, { force: true });
    const { code, holds } = await runVitest(runArgs, path, locks);
    // Without a report Vitest itself broke off.
    const report = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as RunReport) : null;
    return { code, report, heldFiles: code !== 0 && report ? filesToRunAgain(report, holds) : [] };
  };
  try {
    const first = await run(args);
    if (!first.heldFiles.length || process.env.OC_TEST_ONCE === '1') return first.code;
    for (const { name, failures } of first.report?.failed ?? [])
      for (const failure of failures)
        note(`RED while a measurement held it: ${relative(REPO_DIR, name)}, ${failure}. ${TO_EXPLAIN}`);
    console.error('test: these files run again at full speed, and that run decides.');
    while (isHeld(locks)) await sleep(LOOK_EVERY_MS);
    const { filter } = parseCLI(['vitest', 'run', ...args]);
    const second = await run([...args.filter((arg) => !filter.includes(arg)), ...first.heldFiles]);
    note(
      `second run of these files: ${second.code === 0 ? 'green' : second.heldFiles.length ? 'red, held twice' : 'red'}`,
    );
    return second.code;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exit(await main(process.argv.slice(2)));
