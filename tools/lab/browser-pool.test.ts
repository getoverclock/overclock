// @vitest-environment node
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { automaticLimit } from './browser-limit';
import { BrowserPool, elapsedSeconds, type PoolOptions } from './browser-pool';
import { REPO_DIR } from './paths';

const DEAD_PID = 999_999;
let state = '';
let locks = '';
let lines: string[] = [];
let children: ChildProcess[] = [];

const tickets = (): string[] => readdirSync(join(locks, 'browsers', 'tickets')).sort();
const held = (): string[] => readdirSync(join(locks, 'browsers', 'held'));

function pool(options: Partial<PoolOptions> = {}): BrowserPool {
  return new BrowserPool({
    locks,
    slots: 1,
    holdMs: 60_000,
    patienceMs: 60_000,
    load: 0,
    report: (line) => lines.push(line),
    ...options,
  });
}

function writeTicket(name: string, state = 'running\n'): void {
  mkdirSync(join(locks, 'browsers', 'tickets'), { recursive: true });
  writeFileSync(join(locks, 'browsers', 'tickets', name), state);
}

function startMeasurement(pid = process.pid): void {
  mkdirSync(join(locks, 'measure1'), { recursive: true });
  writeFileSync(join(locks, 'measure1', 'pid'), `${pid}\n`);
}

/** Runs `body` in another process, with `pool` ready. */
function startProcess(slots: number, body: string): ChildProcess {
  const script = `
    import { appendFileSync } from 'node:fs';
    import { setTimeout as sleep } from 'node:timers/promises';
    import { BrowserPool } from ${JSON.stringify(join(REPO_DIR, 'tools/lab/browser-pool.ts'))};
    const log = (line) => appendFileSync(${JSON.stringify(join(locks, 'log'))}, line + '\\n');
    const pool = new BrowserPool({
      locks: ${JSON.stringify(locks)}, slots: ${slots}, holdMs: 60000, patienceMs: 60000, report: () => {},
    });
    ${body}`;
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    cwd: REPO_DIR,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  children.push(child);
  return child;
}

/** Resolves to true when the promise is still open after `ms`. */
function isWaiting(promise: Promise<unknown>, ms = 600): Promise<boolean> {
  return Promise.race([promise.then(() => false), new Promise<boolean>((done) => setTimeout(done, ms, true))]);
}

beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'oc-pool-'));
  locks = join(state, 'locks');
  mkdirSync(locks);
  lines = [];
  children = [];
});

afterEach(() => {
  for (const child of children) child.kill('SIGKILL');
  rmSync(state, { recursive: true, force: true });
});

describe('browser pool', () => {
  it('gives a free slot at once, makes the next one wait and passes a returned slot on in order', async () => {
    const first = await pool().take();
    const second = pool().take();
    const third = pool().take();
    expect(await isWaiting(second)).toBe(true);
    first();
    first();
    const release = await second;
    expect(await isWaiting(third)).toBe(true);
    release();
    (await third)();
    expect(tickets()).toEqual([]);
    expect(lines).toEqual([]);
  });

  it('clears the ticket of a dead process', async () => {
    writeTicket(`000000001-${DEAD_PID}-1-aaaaaaaa`);
    writeTicket(`000000002-${DEAD_PID}-4-bbbbbbbb-p2`, '');
    (await pool().take())();
    expect(tickets()).toEqual([]);
  });

  it('clears a ticket whose process id belongs to a younger process now', async () => {
    const name = `000000001-${process.pid}-1-aaaaaaaa`;
    writeTicket(name);
    utimesSync(join(locks, 'browsers', 'tickets', name), 1000, 1000);
    (await pool({ patienceMs: 300 }).take())();
    expect(tickets()).toEqual([]);
    expect(lines).toEqual([]);
  });

  it('frees the slot of a process that was killed', async () => {
    const owner = startProcess(1, `await pool.take(); console.log('held'); await sleep(60000);`);
    if (!owner.stdout) throw new Error('no stdout');
    await once(owner.stdout, 'data');
    const next = pool().take();
    expect(await isWaiting(next)).toBe(true);
    owner.kill('SIGKILL');
    (await next)();
  }, 15_000);

  it('frees the slot of a process that exits without closing its browser', async () => {
    const owner = startProcess(1, `await pool.take(); process.exit(0);`);
    await once(owner, 'exit');
    expect(tickets()).toEqual([]);
  }, 15_000);

  it('never gives out more slots than it has when processes start together', async () => {
    const owners = Array.from({ length: 8 }, () =>
      startProcess(3, `const release = await pool.take(); log('+'); await sleep(200); log('-'); release();`),
    );
    await Promise.all(owners.map((owner) => once(owner, 'exit')));
    let open = 0;
    let most = 0;
    const steps = readFileSync(join(locks, 'log'), 'utf8').trim().split('\n');
    for (const step of steps) most = Math.max(most, (open += step === '+' ? 1 : -1));
    expect(steps).toHaveLength(16);
    expect(most).toBeLessThanOrEqual(3);
  }, 30_000);

  it('goes over the limit when no slot changes hands for the whole wait', async () => {
    writeTicket(`000000001-${process.pid}-1-aaaaaaaa`);
    const release = await pool({ patienceMs: 500 }).take();
    expect(lines).toEqual([expect.stringMatching(/^lab: no browser slot came free for \d+ s; starting over/)]);
    release();
  });

  it('takes the slots of a pair in one step, so commands with pairs cannot block each other', async () => {
    const pairs = Array.from({ length: 3 }, () => {
      const own = pool({ slots: 3 });
      return own.withReserved(2, 2, async () => {
        const a = await own.take();
        await new Promise((done) => setTimeout(done, 100));
        const b = await own.take();
        expect(tickets().filter((name) => readFileSync(join(locks, 'browsers/tickets', name), 'utf8'))).toHaveLength(1);
        a();
        b();
      });
    });
    await Promise.all(pairs);
    expect(tickets()).toEqual([]);
  });
});

describe('a request that does not fit', () => {
  const limit = { slots: 6 };
  const runThree = (): void => {
    for (const id of ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']) writeTicket(`000000009-${process.pid}-1-${id}`);
  };
  /** The rule of the first version: the tickets up to its own, running or not, fit. */
  const firstVersionStarts = (name: string): boolean => {
    const names = tickets();
    return names.slice(0, names.indexOf(name) + 1).reduce((sum, ticket) => sum + Number(ticket.split('-')[2]), 0) <= 6;
  };

  it('lets one-slot requests pass, in front of it for a first-version process too', async () => {
    runThree();
    const large = `000000035-${process.pid}-4-dddddddd`;
    writeTicket(large, '');
    expect(firstVersionStarts(large)).toBe(false);
    const releases = await Promise.all([1, 2, 3].map(() => pool(limit).take()));
    for (const id of ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']) {
      rmSync(join(locks, 'browsers/tickets', `000000009-${process.pid}-1-${id}`));
    }
    expect(firstVersionStarts(large)).toBe(false);
    releases[0]?.();
    expect(firstVersionStarts(large)).toBe(true);
    releases[1]?.();
    releases[2]?.();
  });

  it('leaves the slots to a first-version process that may start by its own rule', async () => {
    writeTicket(`000000035-${process.pid}-4-dddddddd`, '');
    const two = await Promise.all([pool(limit).take(), pool(limit).take()]);
    const third = pool(limit).take();
    expect(await isWaiting(third)).toBe(true);
    for (const release of two) release();
    (await third)();
  });

  it('starts pairs with the slots that are free instead of waiting for all', async () => {
    runThree();
    await pool(limit).withReserved(4, 2, (browsers) => {
      expect(browsers).toBe(2);
      return Promise.resolve();
    });
  });

  it('is passed only for a set time, then gets the slots that come free', async () => {
    const [first, second] = [await pool({ slots: 2 }).take(), await pool({ slots: 2 }).take()];
    let started = false;
    const pair = pool({ slots: 2, passMs: 1000 }).withReserved(2, 2, () => {
      started = true;
      return Promise.resolve();
    });
    expect(await isWaiting(pair, 300)).toBe(true);
    first();
    const passing = await pool({ slots: 2, passMs: 1000 }).take();
    passing();
    expect(await isWaiting(pair, 1000)).toBe(true);
    const late = pool({ slots: 2, passMs: 1000 }).take();
    expect(await isWaiting(late)).toBe(true);
    expect(started).toBe(false);
    second();
    await pair;
    (await late)();
  });

  it('leaves the last slot to requests without priority', async () => {
    const full = pool({ slots: 3, priority: true });
    const first = await full.take();
    await full.take();
    const third = full.take();
    expect(await isWaiting(third)).toBe(true);
    // It waits for its own lane, so a normal request passes it at once, however long it has waited.
    const normal = await pool({ slots: 3, passMs: 0 }).take();
    expect(await isWaiting(third)).toBe(true);
    first();
    (await third)();
    normal();
  });

  it('has no ticket in the line while its lane is full, because older commands would leave the slot to it', async () => {
    const full = pool({ slots: 2, priority: true });
    const first = await full.take();
    writeTicket(`000001500-${process.pid}-1-0ld0ld0l-n1-3`, '');
    const second = full.take();
    expect(await isWaiting(second)).toBe(true);
    const waiting = tickets().filter((name) => !readFileSync(join(locks, 'browsers', 'tickets', name), 'utf8'));
    expect(waiting).toEqual([`000001500-${process.pid}-1-0ld0ld0l-n1-3`]);
    first();
    (await second)();
  });

  it('gives the only slot to priority too', async () => {
    (await pool({ slots: 1, priority: true }).take())();
  });

  it('starts no priority request over the limit while its lane is full', async () => {
    const full = pool({ slots: 2, priority: true, patienceMs: 400 });
    const first = await full.take();
    const second = full.take();
    expect(await isWaiting(second, 1500)).toBe(true);
    first();
    (await second)();
  });

  it('goes first with priority, and nothing passes it', async () => {
    const [first, second] = [await pool({ slots: 2 }).take(), await pool({ slots: 2 }).take()];
    const order: string[] = [];
    const normal = pool({ slots: 2 })
      .take()
      .then((release) => {
        order.push('normal');
        release();
      });
    expect(await isWaiting(normal, 300)).toBe(true);
    const priority = pool({ slots: 2, priority: true }).withReserved(2, 2, () => {
      order.push('priority');
      return Promise.resolve();
    });
    expect(await isWaiting(priority, 300)).toBe(true);
    first();
    expect(await isWaiting(normal)).toBe(true);
    second();
    await Promise.all([normal, priority]);
    expect(order).toEqual(['priority', 'normal']);
  });
});

describe('the limit in force', () => {
  const limits = (text: string): void => {
    writeFileSync(join(state, 'limits'), text);
  };
  const fill = (count: number, end: string): void => {
    for (let i = 0; i < count; i++) writeTicket(`00000000${i + 1}-${process.pid}-1-aaaaaaaa${end}`);
  };

  it('falls with the heavy jobs that run, and stays within the cores', () => {
    expect([0, 1, 2, 3, 4, 5].map((jobs) => automaticLimit(jobs, 12, 0))).toEqual([10, 10, 8, 8, 6, 6]);
    expect(automaticLimit(0, 4, 0)).toBe(4);
  });

  it('falls with the load too, which also counts work outside the heavy slots', () => {
    expect([0, 23.9, 24, 47.9, 48, 117].map((load) => automaticLimit(0, 12, load))).toEqual([10, 10, 8, 8, 5, 5]);
    expect(automaticLimit(4, 12, 30)).toBe(6);
  });

  it('keeps a new browser waiting at a high load without any heavy job', async () => {
    fill(5, '-n1-3');
    expect(await isWaiting(pool({ slots: undefined, cores: 12, load: 117 }).take())).toBe(true);
    (await pool({ slots: undefined, cores: 12, load: 10 }).take())();
  });

  it('counts only heavy jobs whose process lives, at every look', async () => {
    const jobs = [1, 2, 3, 4].map((slot) => join(locks, 'heavy', `slot${slot}`));
    for (const job of jobs) {
      mkdirSync(job, { recursive: true });
      writeFileSync(join(job, 'pid'), `${process.pid}\n`);
    }
    fill(6, '-n1-3');
    const waiting = pool({ slots: undefined, cores: 12 }).take();
    expect(await isWaiting(waiting)).toBe(true);
    for (const job of jobs) writeFileSync(join(job, 'pid'), `${DEAD_PID}\n`);
    (await waiting)();
  });

  it('opens no more browsers than the machine has cores', async () => {
    fill(2, '-n1-3');
    const waiting = pool({ slots: undefined, cores: 2 }).take();
    expect(await isWaiting(waiting)).toBe(true);
    rmSync(join(locks, `browsers/tickets/000000001-${process.pid}-1-aaaaaaaa-n1-3`));
    (await waiting)();
  });

  it('follows the shared file while a request waits, before OC_LAB_BROWSERS', async () => {
    fill(2, '-n1-3');
    const waiting = pool({ slots: 2 }).take();
    expect(await isWaiting(waiting)).toBe(true);
    limits('browsers=3\n');
    (await waiting)();
    limits('browsers=2\n');
    const next = pool({ slots: 9 }).take();
    expect(await isWaiting(next)).toBe(true);
    limits('');
    (await next)();
  });

  it('starts a pair although the limit dropped to 1 while it waited', async () => {
    fill(1, '-n1-3');
    limits('browsers=2\n');
    const pair = pool().withReserved(2, 2, (browsers) => Promise.resolve(browsers));
    expect(await isWaiting(pair)).toBe(true);
    limits('browsers=1\n');
    rmSync(join(locks, `browsers/tickets/000000001-${process.pid}-1-aaaaaaaa-n1-3`));
    expect(await pair).toBe(2);
  });

  it('never hands a pair command an odd number of slots', async () => {
    limits('browsers=7\n');
    expect(await pool().withReserved(8, 2, (browsers) => Promise.resolve(browsers))).toBe(6);
  });

  it.each([
    ['first', ''],
    ['second', '-n1'],
  ])('is 6 while a command of the %s version waits, so newer ones do not pass it', async (_, end) => {
    limits('browsers=10\n');
    fill(6, '-n1-3');
    const old = `000001001-${process.pid}-1-dddddddd${end}`;
    writeTicket(old, '');
    const next = pool().take();
    expect(await isWaiting(next)).toBe(true);
    // A slot comes free: it belongs to the old command, which waits longer.
    rmSync(join(locks, `browsers/tickets/000000001-${process.pid}-1-aaaaaaaa-n1-3`));
    expect(await isWaiting(next)).toBe(true);
    rmSync(join(locks, 'browsers/tickets', old));
    (await next)();
  });

  it('is 6 while a measurement holds an old command back', async () => {
    limits('browsers=10\n');
    fill(6, '-n1-3');
    mkdirSync(join(locks, 'browsers/held'), { recursive: true });
    const old = join(locks, 'browsers/held', `0-${process.pid}-1-dddddddd`);
    writeFileSync(old, '');
    const next = pool().take();
    expect(await isWaiting(next)).toBe(true);
    rmSync(old);
    (await next)();
  });
});

describe('browser pool beside a measurement', () => {
  it('holds a new browser back until the measurement ends, and shows it as held', async () => {
    startMeasurement();
    const waiting = pool().take();
    expect(await isWaiting(waiting)).toBe(true);
    expect(tickets()).toEqual([]);
    expect(held()).toEqual([expect.stringMatching(new RegExp(`^0+-${process.pid}-1-`))]);
    rmSync(join(locks, 'measure1'), { recursive: true });
    (await waiting)();
    expect(held()).toEqual([]);
    expect(lines).toEqual([]);
  });

  it('ends with an error after the bound, and never starts beside the measurement', async () => {
    startMeasurement();
    const own = pool({ holdMs: 500 });
    const error = new RegExp(`^The measurement of process ${process.pid} still runs after a wait of \\d+ s`);
    await expect(own.take()).rejects.toThrow(error);
    await expect(own.take()).rejects.toThrow(error);
    expect(tickets()).toEqual([]);
    expect(held()).toEqual([]);
  });

  it.each([
    ['ends without a catch', ''],
    ['counts the error as a fault', '.catch(() => process.exit(1))'],
    ['goes on without the browser', '.catch(() => (process.exitCode = 0))'],
  ])('gives its own exit code and last line to a command that %s', async (_, rest) => {
    startMeasurement();
    const script = `import { browserPool } from ${JSON.stringify(join(REPO_DIR, 'tools/lab/browser-pool.ts'))};
      await browserPool().take()${rest};`;
    const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: REPO_DIR,
      env: { ...process.env, OC_AGENTS_DIR: state, OC_MEASURE_HOLD: '0', OC_MEASURE_PID: '' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    children.push(child);
    let errors = '';
    child.stderr.on('data', (data: Buffer) => (errors += data.toString()));
    expect((await once(child, 'close'))[0]).toBe(75);
    expect(errors.trimEnd().split('\n').at(-1)).toMatch(
      /^lab: not a result, exit code 75\. The measurement of process \d+/,
    );
  });

  it('takes the bound from the shared file', async () => {
    startMeasurement();
    writeFileSync(join(state, 'limits'), 'measure_hold=0\n');
    await expect(pool().take()).rejects.toThrow('no browser was started');
  });

  it('is not held back by a process that got the id of a measurement that ended', async () => {
    startMeasurement();
    const yearAgo = Date.now() / 1000 - 365 * 86_400;
    utimesSync(join(locks, 'measure1/pid'), yearAgo, yearAgo);
    (await pool().take())();
  });

  it('does not hold back the measured command, nor anyone for a dead measurement', async () => {
    startMeasurement();
    (await pool({ measurePid: process.pid }).take())();
    startMeasurement(DEAD_PID);
    (await pool().take())();
  });

  it('gives the measured command the next slot, before browsers that queued earlier', async () => {
    const running = await pool().take();
    const queued = pool().take();
    expect(await isWaiting(queued)).toBe(true);
    startMeasurement();
    const measured = pool({ measurePid: process.pid }).take();
    expect(await isWaiting(measured)).toBe(true);
    running();
    const release = await measured;
    expect(await isWaiting(queued)).toBe(true);
    release();
    rmSync(join(locks, 'measure1'), { recursive: true });
    (await queued)();
  });
});

describe('elapsedSeconds', () => {
  it('reads every form that ps prints', () => {
    expect(elapsedSeconds('  00:07')).toBe(7);
    expect(elapsedSeconds('01:02:03')).toBe(3723);
    expect(elapsedSeconds('2-01:00:00')).toBe(176_400);
  });
});
