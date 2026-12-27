import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { browserLimit } from '../lab/browser-limit';

let state = '';

/** The tests may themselves run in a heavy slot or in CI, where heavy starts its command without a slot. */
const alone = (): Record<string, string> => ({
  OC_AGENTS_DIR: state,
  OC_HEAVY_MIN_FREE: '0',
  OC_HEAVY_PID: '',
  OC_MEASURE_PID: '',
  CI: '',
});

function run(tool: string, args: string[], env: Record<string, string> = {}) {
  const result = spawnSync('bash', [join(import.meta.dirname, tool), ...args], {
    env: { ...process.env, ...alone(), ...env },
    encoding: 'utf8',
  });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

/** One request in the lab's browser pool, as tools/lab/browser-pool.ts writes it. */
function writeTicket(name: string, content: string): void {
  mkdirSync(join(state, 'locks/browsers/tickets'), { recursive: true });
  writeFileSync(join(state, 'locks/browsers/tickets', name), content);
}

beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'oc-agents-'));
});

afterEach(() => {
  rmSync(state, { recursive: true, force: true });
});

describe('agent helpers', () => {
  it('heavy runs the command, returns its exit code and frees its slot', () => {
    expect(run('heavy', ['bash', '-c', 'exit 3']).code).toBe(3);
    expect(existsSync(join(state, 'locks/heavy/slot1'))).toBe(false);
  });

  it('heavy takes over a slot whose process has ended', () => {
    mkdirSync(join(state, 'locks/heavy/slot1'), { recursive: true });
    writeFileSync(join(state, 'locks/heavy/slot1/pid'), '999999');
    expect(run('heavy', ['true'], { OC_HEAVY_SLOTS: '1' }).code).toBe(0);
    expect(existsSync(join(state, 'locks/heavy/slot1'))).toBe(false);
  }, 10_000);

  it('measure runs the command and releases its measuring slot', () => {
    expect(run('measure', ['bash', '-c', 'exit 4']).code).toBe(4);
    expect(existsSync(join(state, 'locks/measure1'))).toBe(false);
  }, 10_000);

  it('measure tells its command that it is measured and says what else was alive', () => {
    writeTicket(`000000001-${process.pid}-2-aaaaaaaa`, 'running\n');
    const result = run('measure', ['bash', '-c', 'echo "$OC_MEASURE_PID"'], { OC_MEASURE_WAIT: '2' });
    expect(result.out).toMatch(/^\d+\n$/);
    expect(result.err).toMatch(/^measure: other browsers 2, heavy jobs 0 at the start, after \d+ s$/m);
  }, 15_000);

  it('measure waits until the browsers of other commands have closed', () => {
    // Started through a shell that ends, because this process cannot reap its own child while it waits for `run`.
    const browser = spawnSync('bash', ['-c', 'sleep 3 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' });
    writeTicket(`000000001-${browser.stdout.trim()}-1-aaaaaaaa`, 'running\n');
    expect(run('measure', ['true'], { OC_MEASURE_WAIT: '30' }).err).toMatch(/^measure: other browsers 0,/m);
  }, 40_000);

  it('load prints one line with fixed keys and leaves out dead owners', () => {
    const slots = { OC_HEAVY_SLOTS: '5', OC_LAB_BROWSERS: '6' };
    expect(run('load', [], slots).out).toMatch(
      /^load=[\d.]+ heavy=0\/5 browsers=0\/6 waiting=0 measure=none requests=0 largest=0 oldest_waiting=0s oldest_running=0s limit_from=env measures_waiting=0 measure_reason=none heavy_waiting=0 heavy_reason=none waits=none measure_time=none oldest_holder=none\n$/,
    );
    writeTicket(`000000001-${process.pid}-4-aaaaaaaa`, 'running\n');
    writeTicket(`000000002-${process.pid}-1-bbbbbbbb`, 'measured\n');
    writeTicket(`000000003-${process.pid}-2-cccccccc`, '');
    writeTicket('000000004-999999-1-dddddddd', 'running\n');
    for (const lock of ['heavy/slot1', 'measure1']) {
      mkdirSync(join(state, 'locks', lock), { recursive: true });
      writeFileSync(join(state, 'locks', lock, 'pid'), `${process.pid}\n`);
    }
    writeTicket(`000000005-${process.pid}-1-eeeeeeee-n1`, '');
    const ago = Date.now() / 1000 - 200;
    utimesSync(join(state, `locks/browsers/tickets/000000005-${process.pid}-1-eeeeeeee-n1`), ago, ago);
    utimesSync(join(state, `locks/browsers/tickets/000000001-${process.pid}-4-aaaaaaaa`), ago - 100, ago - 100);
    const { out } = run('load', [], slots);
    expect(out).toMatch(
      /^load=[\d.]+ heavy=1\/5 browsers=5\/6 waiting=3 measure=\d+ requests=2 largest=2 oldest_waiting=2\d\ds oldest_running=3\d\ds limit_from=env measures_waiting=0 measure_reason=none heavy_waiting=0 heavy_reason=none waits=none measure_time=none oldest_holder=\S+:\d+:4\n$/,
    );
    expect(out).toContain(`measure=${process.pid} `);
  });

  it.each([
    [2, [2, 2, 2, 2, 2, 2], 2],
    [12, [10, 10, 8, 8, 6, 6], 5],
  ])(
    'load and the pool agree on the limit on a machine with %i cores',
    (cores, byHeavyJobs, atHighLoad) => {
      const locks = join(state, 'locks');
      mkdirSync(join(state, 'bin'));
      writeFileSync(join(state, 'bin/getconf'), `#!/bin/sh\necho ${cores}\n`, { mode: 0o755 });
      const setLoad = (load: number): void => {
        const line = `echo ' 5:44 up 38 days, 5 users, load averages: ${load.toFixed(2)} 14.55 22.07'`;
        writeFileSync(join(state, 'bin/uptime'), `#!/bin/sh\n${line}\n`, { mode: 0o755 });
      };
      setLoad(0);
      const machine = { OC_LAB_BROWSERS: '', PATH: `${join(state, 'bin')}:${process.env.PATH ?? ''}` };
      const agree = (from: string, old = false, load = 0): number => {
        const limit = browserLimit(locks, undefined, old, cores, load);
        expect(run('load', [], machine).out).toMatch(new RegExp(` browsers=\\d+/${limit} .* limit_from=${from} `));
        return limit;
      };
      const limits = [agree('heavy')];
      for (const slot of [1, 2, 3, 4, 5]) {
        mkdirSync(join(locks, `heavy/slot${slot}`), { recursive: true });
        writeFileSync(join(locks, `heavy/slot${slot}/pid`), `${process.pid}\n`);
        limits.push(agree('heavy'));
      }
      expect(limits).toEqual(byHeavyJobs);
      const high = 4 * cores + 0.5;
      setLoad(high);
      expect(agree('load', false, high)).toBe(atHighLoad);
      writeFileSync(join(state, 'limits'), '# for tonight\nbrowsers=4\nbrowsers=9\nbrowsers=x\n');
      expect(agree('file')).toBe(9);
      writeTicket(`000001001-${process.pid}-1-aaaaaaaa-n1-3`, '');
      expect(agree('file')).toBe(9);
      writeTicket(`000001002-${process.pid}-1-bbbbbbbb-n1`, '');
      expect(agree('old', true)).toBe(6);
    },
    20_000,
  );

  it('stale reports an agent with an old heartbeat until it sends DONE', () => {
    run('beat', ['docs', 'writing the guide']);
    expect(readFileSync(join(state, 'beats/docs'), 'utf8')).toMatch(/\twriting the guide\n$/);
    const tenMinutesAgo = Date.now() / 1000 - 600;
    utimesSync(join(state, 'beats/docs'), tenMinutesAgo, tenMinutesAgo);
    const stale = run('stale', ['300']);
    expect(stale.code).toBe(0);
    expect(stale.out).toMatch(/^STALE docs \d+s: writing/);
    expect(run('watch', []).out).toMatch(/^STALE/);

    run('beat', ['docs', 'DONE guide written']);
    utimesSync(join(state, 'beats/docs'), tenMinutesAgo, tenMinutesAgo);
    expect(run('stale', ['300']).code).toBe(1);
    expect(run('watch', []).out).toMatch(/^done /);
  });
});

describe('turns of measurements', () => {
  const now = (): number => Math.floor(Date.now() / 1000);
  const queue = (pid: number, line: string): void => {
    mkdirSync(join(state, 'locks/measure-queue'), { recursive: true });
    writeFileSync(join(state, 'locks/measure-queue', String(pid)), `${line}\n`);
  };
  /** Waits by the clock of `measure`: how long it took until its command ran. */
  const secondsToStart = (env: Record<string, string> = {}): number => {
    const from = Date.now();
    const result = run('measure', ['bash', '-c', 'date +%s'], { OC_MEASURE_WAIT: '0', ...env });
    expect(result.code).toBe(0);
    return Number(result.out) - from / 1000;
  };
  const oldRequest = (): void => {
    const name = `000001001-${process.pid}-1-aaaaaaaa-n1-3`;
    writeTicket(name, '');
    utimesSync(join(state, 'locks/browsers/tickets', name), now() - 200, now() - 200);
  };

  it('waits while a browser request is older than the limit, but not longer than its patience', () => {
    oldRequest();
    expect(secondsToStart({ OC_MEASURE_PATIENCE: '12' })).toBeGreaterThan(11);
    expect(
      secondsToStart({ OC_MEASURE_PATIENCE: '12', OC_MEASURE_REQUEST_AGE: '300', OC_MEASURE_REST: '0' }),
    ).toBeLessThan(10);
  }, 45_000);

  it('leaves browsers as much time as the last measurement took, even with its patience over', () => {
    expect(run('measure', ['sleep', '5'], { OC_MEASURE_WAIT: '0' }).code).toBe(0);
    expect(secondsToStart({ OC_MEASURE_PATIENCE: '0' })).toBeGreaterThan(4);
  }, 40_000);

  it('counts the time without browsers from the first of the measurements that overlap', () => {
    queue(process.pid, `running ${now() - 100}`);
    run('measure', ['true'], { OC_MEASURE_WAIT: '0' });
    const until = Number(readFileSync(join(state, 'locks/measure-rest'), 'utf8'));
    expect(until - now()).toBeGreaterThan(95);
    expect(until - now()).toBeLessThan(110);
  }, 15_000);

  it('lets the measurement that waited longest go first, and forgets one that is gone', async () => {
    queue(999_999, `waiting ${now() - 50} requests`);
    expect(secondsToStart()).toBeLessThan(5);
    queue(process.pid, `waiting ${now() - 50} requests`);
    writeFileSync(join(state, 'limits'), 'measure_rest=0\n');
    rmSync(join(state, 'locks/measure-rest'), { force: true });
    const waiting = spawn('bash', [join(import.meta.dirname, 'measure'), 'true'], {
      env: { ...process.env, ...alone(), OC_MEASURE_WAIT: '0' },
      stdio: 'ignore',
    });
    await sleep(3000);
    const { out } = run('load', []);
    waiting.kill('SIGKILL');
    expect(out).toMatch(/ measures_waiting=2 measure_reason=requests /);
  }, 20_000);

  it('runs alone, in the order of the requests, and load says who waits for whom', async () => {
    writeFileSync(join(state, 'limits'), 'measure_rest=0\nmeasure_slots=5\n');
    const log = join(state, 'log');
    const measured = (name: string, seconds: number) =>
      start('measure', ['bash', '-c', `echo ${name} >> ${log}; sleep ${String(seconds)}; echo end >> ${log}`], {
        OC_MEASURE_WAIT: '0',
      });
    const first = measured('first', 6);
    await until(() => existsSync(log));
    const second = measured('second', 1);
    await sleep(1500);
    const third = measured('third', 1);
    await sleep(1500);
    mkdirSync(join(state, 'locks/browsers/held'), { recursive: true });
    writeFileSync(join(state, `locks/browsers/held/000000000-${String(process.pid)}-1-aaaaaaaa-n1-3`), '');
    const { out } = run('load', []);
    const runs = `measure:${String(first.helper.pid)}`;
    for (const waiter of [
      `browser:${String(process.pid)}`,
      ...[second, third].map((m) => `measure:${String(m.helper.pid)}`),
    ])
      expect(out).toContain(`${waiter}->${runs}`);
    await Promise.all([first.ended, second.ended, third.ended]);
    expect(readFileSync(log, 'utf8').split('\n').join(' ')).toBe('first end second end third end ');
  }, 45_000);

  it('waits for a measurement of an older worktree in the second slot, and not for a process with a reused id', () => {
    const lock = join(state, 'locks/measure2');
    mkdirSync(lock, { recursive: true });
    writeFileSync(join(lock, 'pid'), `${String(process.pid)}\n`);
    const blocked = spawnSync('bash', [join(import.meta.dirname, 'measure'), 'true'], {
      env: { ...process.env, ...alone(), OC_MEASURE_WAIT: '0' },
      timeout: 5000,
    });
    expect(blocked.signal).toBe('SIGTERM');
    utimesSync(join(lock, 'pid'), now() - 86_400, now() - 86_400);
    expect(secondsToStart()).toBeLessThan(5);
  }, 30_000);

  it('waits while a priority command waits for browsers or is held back, also after its patience', () => {
    const blocked = (): string => {
      const { signal } = spawnSync('bash', [join(import.meta.dirname, 'measure'), 'true'], {
        env: { ...process.env, ...alone(), OC_MEASURE_WAIT: '0', OC_MEASURE_PATIENCE: '0' },
        timeout: 5000,
      });
      return String(signal);
    };
    const name = `000001001-${String(process.pid)}-1-aaaaaaaa-p1-3`;
    writeTicket(name, '');
    expect(blocked()).toBe('SIGTERM');
    rmSync(join(state, 'locks/browsers/tickets', name));
    mkdirSync(join(state, 'locks/browsers/held'), { recursive: true });
    writeFileSync(join(state, 'locks/browsers/held', name), '');
    expect(blocked()).toBe('SIGTERM');
    rmSync(join(state, 'locks/browsers/held', name));
    expect(secondsToStart()).toBeLessThan(5);
  }, 30_000);

  it('keeps a lock in the form that helpers of older worktrees read and remove', async () => {
    const lock = join(state, 'locks/measure1');
    const { helper, seen, ended } = start('measure', FAMILY, { OC_MEASURE_WAIT: '0' });
    await until(() => familyIn(seen.text).length === 2 && existsSync(join(lock, 'child')));
    expect(readFileSync(join(lock, 'pid'), 'utf8')).toBe(`${String(helper.pid)}\n`);
    expect(readdirSync(lock).sort()).toEqual(['child', 'held', 'pid']);
    helper.kill('SIGTERM');
    await ended;
  }, 30_000);

  it('starts at once inside another measurement', () => {
    const inner = join(import.meta.dirname, 'measure');
    expect(run('measure', ['bash', inner, 'echo', 'inside'], { OC_MEASURE_WAIT: '0' }).out).toBe('inside\n');
  }, 15_000);

  it('follows the shared file while it waits', async () => {
    oldRequest();
    const waiting = spawn('bash', [join(import.meta.dirname, 'measure'), 'true'], {
      env: { ...process.env, ...alone(), OC_MEASURE_WAIT: '0' },
      stdio: 'ignore',
    });
    const ended = once(waiting, 'exit');
    await sleep(3000);
    expect(run('load', []).out).toMatch(/ measures_waiting=1 measure_reason=requests /);
    writeFileSync(join(state, 'limits'), 'measure_request_age=900\n');
    expect(await ended).toEqual([0, null]);
  }, 20_000);
});

/** Starts a helper in the background, as an agent does, and leaves its output to the test. */
function start(tool: string, args: string[], env: Record<string, string> = {}) {
  const helper = spawn('bash', [join(import.meta.dirname, tool), ...args], {
    env: { ...process.env, ...alone(), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const seen = { text: '' };
  for (const stream of [helper.stdout, helper.stderr])
    stream.on('data', (data: Buffer) => (seen.text += data.toString()));
  return { helper, seen, ended: once(helper, 'exit') };
}

const isRunning = (pid: number): boolean => spawnSync('kill', ['-0', String(pid)]).status === 0;

async function until(what: () => boolean, limitMs = 15_000): Promise<void> {
  const from = Date.now();
  while (!what()) {
    if (Date.now() - from > limitMs) throw new Error(`still not true after ${String(limitMs)} ms: ${what.toString()}`);
    await sleep(100);
  }
}

/** A command with a child of its own; it prints both process ids. */
const FAMILY = ['bash', '-c', 'sleep 300 & echo "pids $$ $!"; wait'];
const familyIn = (text: string): number[] => /pids (\d+) (\d+)/.exec(text)?.slice(1).map(Number) ?? [];

describe('heavy jobs and the state of the machine', () => {
  const holdSlots = (count: number): void => {
    for (let slot = 1; slot <= count; slot++) {
      mkdirSync(join(state, `locks/heavy/slot${String(slot)}`), { recursive: true });
      writeFileSync(join(state, `locks/heavy/slot${String(slot)}/pid`), `${String(process.pid)}\n`);
    }
  };
  const seconds = (env: Record<string, string>): number => {
    const from = Date.now();
    expect(run('heavy', ['true'], { OC_HEAVY_SLOTS: '8', ...env }).code).toBe(0);
    return (Date.now() - from) / 1000;
  };

  it('starts the first jobs at once, and a later one without idle cores only after its patience', () => {
    holdSlots(2);
    expect(seconds({ OC_HEAVY_MIN_IDLE: '101' })).toBeLessThan(3);
    holdSlots(3);
    expect(seconds({ OC_HEAVY_MIN_IDLE: '101', OC_HEAVY_PATIENCE: '6' })).toBeGreaterThan(5);
  }, 60_000);

  it('goes past five jobs while cores are idle', async () => {
    holdSlots(6);
    await sleep(4500);
    expect(seconds({ OC_HEAVY_MIN_IDLE: '0' })).toBeLessThan(6);
  }, 30_000);

  it('says why it waits, on stderr and in load', async () => {
    holdSlots(2);
    const { helper, seen } = start('heavy', ['true'], { OC_HEAVY_SLOTS: '2' });
    await until(() => seen.text.includes('heavy: waiting'), 30_000);
    expect(seen.text).toMatch(/heavy: waiting for \d+ s \(slots\), 2 heavy jobs run/);
    expect(run('load', []).out).toMatch(
      / heavy_waiting=1 heavy_reason=slots waits=none measure_time=none oldest_holder=none\n$/,
    );
    helper.kill();
  }, 45_000);

  it('needs no second slot inside a heavy job', () => {
    const nested = ['bash', join(import.meta.dirname, 'heavy'), 'bash', '-c', 'exit 6'];
    expect(run('heavy', nested, { OC_HEAVY_SLOTS: '1' }).code).toBe(6);
  }, 15_000);
});

describe('what a helper starts ends with it', () => {
  it.each(['heavy', 'measure'])(
    '%s ends its command and frees its slot when it is told to end',
    async (tool) => {
      const { helper, seen, ended } = start(tool, FAMILY, { OC_MEASURE_WAIT: '0' });
      await until(() => familyIn(seen.text).length === 2);
      helper.kill('SIGTERM');
      expect((await ended)[0]).toBe(143);
      expect(familyIn(seen.text).filter(isRunning)).toEqual([]);
      expect(existsSync(join(state, 'locks/heavy/slot1'))).toBe(false);
      expect(existsSync(join(state, 'locks/measure1'))).toBe(false);
    },
    30_000,
  );

  it('the next heavy job ends what a killed one left', async () => {
    const { helper, seen, ended } = start('heavy', FAMILY);
    await until(() => familyIn(seen.text).length === 2 && existsSync(join(state, 'locks/heavy/slot1/child')));
    await sleep(300);
    helper.kill('SIGKILL');
    await ended;
    expect(familyIn(seen.text).filter(isRunning)).toHaveLength(2);
    expect(run('heavy', ['true']).code).toBe(0);
    expect(familyIn(seen.text).filter(isRunning)).toEqual([]);
  }, 30_000);
});

describe('the hold of a measurement that was killed', () => {
  /** A `taskpolicy` that only writes down its arguments, so the test runs on every system and slows nothing. */
  function fakeTaskpolicy() {
    const log = join(state, 'taskpolicy.log');
    const folder = join(state, 'bin');
    mkdirSync(folder);
    writeFileSync(join(folder, 'taskpolicy'), `#!/bin/sh\necho "$*" >> '${log}'\n`, { mode: 0o755 });
    return {
      env: { PATH: `${folder}:${process.env.PATH ?? ''}`, OC_MEASURE_WAIT: '0' },
      calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []),
    };
  }

  it('ends at once, without a next measurement', async () => {
    const { env, calls } = fakeTaskpolicy();
    const job = start('heavy', FAMILY);
    await until(() => familyIn(job.seen.text).length === 2);
    const held = familyIn(job.seen.text);
    const { helper, ended } = start('measure', ['sleep', '300'], env);
    await until(() => held.every((pid) => calls().includes(`-b -p ${String(pid)}`)));
    helper.kill('SIGKILL');
    await ended;
    await until(() => held.every((pid) => calls().includes(`-B -p ${String(pid)}`)));
    job.helper.kill('SIGTERM');
    await job.ended;
  }, 60_000);

  it('is ended by the next measurement, also for a child that no look saw, but not for a process with a reused id', async () => {
    const { env, calls } = fakeTaskpolicy();
    const [command = '', ...args] = FAMILY;
    const job = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    job.stdout.on('data', (data: Buffer) => (text += data.toString()));
    await until(() => familyIn(text).length === 2);
    const [parent = 0, child = 0] = familyIn(text);
    const startOf = spawnSync(
      'bash',
      ['-c', `. '${join(import.meta.dirname, 'lib.sh')}'; started_at ${String(parent)}`],
      {
        env: { ...process.env, ...alone() },
        encoding: 'utf8',
      },
    ).stdout.trim();
    const lock = join(state, 'locks/measure1');
    mkdirSync(lock, { recursive: true });
    writeFileSync(join(lock, 'pid'), '999999\n');
    writeFileSync(join(lock, 'held'), `${String(parent)} ${startOf}\n${process.pid} ${startOf} of another\n`);
    expect(run('measure', ['true'], env).code).toBe(0);
    process.kill(child);
    job.kill();
    expect(calls()).toEqual([`-B -p ${String(parent)}`, `-B -p ${String(child)}`]);
  }, 30_000);
});

describe('the limit of a measurement', () => {
  it('ends the command and what it started, keeps what was printed, and has its own exit code', () => {
    // The process in the background loses its parent, so only its process group still names it.
    const command = 'echo result one; (sleep 30 & echo "pids $$ $!"); sleep 30; echo result two';
    const from = Date.now();
    const { code, out, err } = run('measure', ['bash', '-c', command], { OC_MEASURE_WAIT: '0', OC_MEASURE_LIMIT: '3' });
    expect(code).toBe(76);
    expect(Date.now() - from).toBeLessThan(15_000);
    expect(out).toMatch(/^result one\npids \d+ \d+\n$/);
    expect(familyIn(out).filter(isRunning)).toEqual([]);
    const lines = err.trimEnd().split('\n');
    expect(lines[0]).toMatch(/^measure: ends after 3 s, with exit code 76 /);
    expect(lines.at(-1)).toMatch(/^measure: ended after its limit of 3 s, .* Split the job into parts\.$/);
    expect(existsSync(join(state, 'locks/measure1'))).toBe(false);
  }, 30_000);

  it('forces a command that does not listen', () => {
    const command = `trap '' TERM; echo "pids $$ $$"; for i in {1..30}; do sleep 1; done`;
    const { code, out } = run('measure', ['bash', '-c', command], { OC_MEASURE_WAIT: '0', OC_MEASURE_LIMIT: '2' });
    expect(code).toBe(76);
    expect(familyIn(out).filter(isRunning)).toEqual([]);
  }, 30_000);

  it.each([
    ['', 600],
    ['0', 600],
    ['900', 900],
    ['5000', 1200],
  ])('with OC_MEASURE_LIMIT=%s is %i s, and a shorter command keeps its exit code', (value, limit) => {
    const { code, err } = run('measure', ['bash', '-c', 'exit 4'], { OC_MEASURE_WAIT: '0', OC_MEASURE_LIMIT: value });
    expect(code).toBe(4);
    expect(err).toContain(`measure: ends after ${String(limit)} s,`);
  });

  it('is in load with the time that the measurement has run', async () => {
    const { helper, seen, ended } = start('measure', FAMILY, { OC_MEASURE_WAIT: '0', OC_MEASURE_LIMIT: '100' });
    await until(() => familyIn(seen.text).length === 2);
    expect(run('load', []).out).toMatch(/ measure_time=\d+s\/100s /);
    helper.kill('SIGTERM');
    await ended;
  }, 30_000);

  it('ends the command of a measurement that was killed', async () => {
    const { helper, seen, ended } = start('measure', FAMILY, { OC_MEASURE_WAIT: '0' });
    await until(() => familyIn(seen.text).length === 2 && existsSync(join(state, 'locks/measure1/child')));
    helper.kill('SIGKILL');
    await ended;
    await until(() => familyIn(seen.text).filter(isRunning).length === 0);
  }, 30_000);

  it('ends the command also when the lock folder is gone', async () => {
    const { seen, ended } = start('measure', FAMILY, { OC_MEASURE_WAIT: '0', OC_MEASURE_LIMIT: '4' });
    await until(() => familyIn(seen.text).length === 2 && existsSync(join(state, 'locks/measure1/child')));
    rmSync(join(state, 'locks'), { recursive: true });
    expect((await ended)[0]).toBe(76);
    expect(familyIn(seen.text).filter(isRunning)).toEqual([]);
  }, 30_000);
});

describe('serve and clean', () => {
  async function freePort(): Promise<string> {
    const server = createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    server.close();
    return String(typeof address === 'object' && address ? address.port : 0);
  }
  const web = (port: string): string[] => [
    port,
    process.execPath,
    '-e',
    `require('http').createServer((_, answer) => answer.end('ok')).listen(${port}, '127.0.0.1', () => console.log('up ' + process.pid))`,
  ];
  const serverIn = (text: string): number => Number(/up (\d+)/.exec(text)?.[1]);

  it('ends a server at its time, and with --stop', async () => {
    const port = await freePort();
    const first = start('serve', web(port));
    await until(() => serverIn(first.seen.text) > 0);
    expect(run('serve', web(port)).err).toContain(`port ${port} is in use by process`);
    expect(run('serve', ['--stop', port]).code).toBe(0);
    expect(isRunning(serverIn(first.seen.text))).toBe(false);

    const second = start('serve', web(port));
    await until(() => serverIn(second.seen.text) > 0);
    expect(run('serve', ['--minutes', '0', port]).code).toBe(0);
    expect((await second.ended)[0]).toBe(0);
    expect(second.seen.text).toContain('its time is over');
    expect(isRunning(serverIn(second.seen.text))).toBe(false);
  }, 60_000);

  it('clean asks once for the folders of all processes, however many there are', () => {
    const tools = join(state, 'bin');
    const asked = join(state, 'asked');
    mkdirSync(tools);
    const rows = Array.from({ length: 400 }, (_, i) => `${String(process.pid)} 1 /opt/some-tool --number ${String(i)}`);
    writeFileSync(join(tools, 'ps'), `#!/bin/sh\necho ps >> '${asked}'\ncat <<'END'\n${rows.join('\n')}\nEND\n`, {
      mode: 0o755,
    });
    writeFileSync(join(tools, 'lsof'), `#!/bin/sh\necho lsof >> '${asked}'\n`, { mode: 0o755 });
    const env = { PATH: `${tools}:${process.env.PATH ?? ''}` };
    expect(run('clean', [state], env).out).toContain('left running: nothing');
    expect(readFileSync(asked, 'utf8').trim().split('\n').length).toBeLessThan(6);
  }, 60_000);

  it('clean shows a server whose serve was killed, and ends it only with --end', async () => {
    const root = join(state, 'worktree');
    mkdirSync(join(root, '.local/lab/profiles/mine-999999-0a1b2c3d'), { recursive: true });
    mkdirSync(join(root, `.local/lab/profiles/mine-${String(process.pid)}-0a1b2c3d`), { recursive: true });
    const { helper, seen, ended } = start('serve', [...web(await freePort()), join(root, 'site')]);
    await until(() => serverIn(seen.text) > 0);
    await sleep(500);
    helper.kill('SIGKILL');
    await ended;
    const pid = serverIn(seen.text);
    const shown = run('clean', [root]).out;
    expect(shown).toContain(`LEFT server ${String(pid)} `);
    expect(shown).toMatch(/LEFT profile .* 1 in .*: mine-999999-0a1b2c3d\n/);
    expect(isRunning(pid)).toBe(true);
    expect(run('clean', ['--end', root]).out).toMatch(/left running: nothing\n$/);
    expect(isRunning(pid)).toBe(false);
    expect(existsSync(join(root, '.local/lab/profiles/mine-999999-0a1b2c3d'))).toBe(false);
    expect(existsSync(join(root, `.local/lab/profiles/mine-${String(process.pid)}-0a1b2c3d`))).toBe(true);
  }, 60_000);
});

describe('empty', () => {
  const inTmp = () => ({ TMPDIR: join(state, 'tmp') });

  function filled(...parts: string[]): string {
    const folder = join(state, ...parts);
    mkdirSync(join(folder, 'deep'), { recursive: true });
    writeFileSync(join(folder, '.hidden'), '');
    writeFileSync(join(folder, 'deep/file'), '');
    return folder;
  }

  it('deletes what is inside a run folder, keeps the folder and follows no link out of it', () => {
    const kept = filled('kept');
    const folders = [
      filled('tmp/run'),
      filled('scratchpad/run'),
      filled('tree/.output/lab'),
      filled('tree/.local/tmp/a'),
    ];
    symlinkSync(kept, join(state, 'tmp/run/link'));
    expect(run('empty', [...folders, join(state, 'tmp/never-made')], inTmp()).code).toBe(0);
    for (const folder of folders) expect(readdirSync(folder)).toEqual([]);
    expect(existsSync(join(kept, 'deep/file'))).toBe(true);
  });

  it('refuses every other place, and then empties none of its folders', () => {
    const good = filled('tmp/run');
    const other = filled('other');
    const repository = filled('tmp/repository');
    mkdirSync(join(repository, '.git'));
    symlinkSync(good, join(state, 'tmp/link'));
    const bad = [
      other,
      repository,
      join(state, 'tmp'),
      `${state}/tmp/../other`,
      join(state, 'tmp/link'),
      'tmp/run',
      '',
    ];
    for (const folder of bad) {
      const result = run('empty', [good, folder], inTmp());
      expect([folder, result.code]).toEqual([folder, 2]);
    }
    for (const folder of [good, other, repository]) expect(existsSync(join(folder, 'deep/file'))).toBe(true);
  });
});

describe.runIf(process.platform === 'darwin')('scrollbars', () => {
  const app = `test.overclock.scrollbars.${process.pid}`;
  const key = 'AppleShowScrollBars';
  const value = () => spawnSync('defaults', ['read', app, key], { encoding: 'utf8' }).stdout.trim();
  const env = { OC_SCROLLBARS_APP: app };
  const holder = () => spawn('sleep', ['60'], { stdio: 'ignore' });

  afterEach(() => {
    spawnSync('defaults', ['delete', app], { stdio: 'ignore' });
  });

  it.each(['', 'WhenScrolling'])(
    'brings the value "%s" back after the last holder was killed',
    async (before) => {
      if (before) spawnSync('defaults', ['write', app, key, '-string', before]);
      const [first, second] = [holder(), holder()];
      run('scrollbars', ['hold', String(first.pid)], env);
      run('scrollbars', ['hold', String(second.pid)], env);
      first.kill('SIGKILL');
      await sleep(2500);
      expect(value()).toBe('Always');
      second.kill('SIGKILL');
      await expect.poll(value, { timeout: 10_000 }).toBe(before);
    },
    30_000,
  );
});
