import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { browserLimit, liveSetting } from './browser-limit';
import { REPO_DIR } from './paths';
import { isAlive } from './processes';

/**
 * The browser pool: every lab browser of every worktree takes a slot before it starts (docs/agents.md, "Sharing the
 * machine"). How many there are is looked up at every look (./browser-limit.ts).
 *
 * A request is one file in `locks/browsers/tickets`, named `<number>-<pid>-<slots>-<id>-<lane><least>-3`: it asks for
 * `slots` browsers and starts with as few as `least`. Lane `p` (OC_LAB_PRIORITY=1) goes before lane `n`, but leaves one
 * slot to it: a full run lasts for hours, and without that slot nobody else would start before its end. A request of
 * lane `n` that does not fit does not block those behind it, until it has waited PASS_MS.
 *
 * To start, a request puts a second ticket, already marked as running, in front of every waiting one, reads the folder
 * again and takes the ticket back when the slots do not suffice. Both sides of a race write before they read, so at
 * least one of them sees the other. No file is ever shared or reused, so clearing the ticket of a dead process cannot
 * hit a live one.
 *
 * Processes of the first version (names without the last part) start when the tickets before theirs and their own fit,
 * and count every ticket before theirs, running or not. That is why a start goes in front of the waiting tickets, and
 * why a first-version ticket that may start by its own rule counts as running here. Those of the second version (names
 * without the last `-3`) follow the rules above, but like the first with a limit of 6. While either is in the pool, that
 * limit holds for everyone: above it, an old command would never see a free slot.
 *
 * A command that a measurement holds back has no ticket. Its file in `held` only tells tools/agents/load about it.
 */

const POLL_MS = 250;
const CHECK_MS = 5000;
const REPORT_WAIT_MS = 10_000;
/** After this wait nothing of the normal lane passes a request, so the slots it needs come together. */
const PASS_MS = 120_000;
/** A first-version process may judge its turn by a folder it read this long before it marks itself as running. */
const STALE_READ_MS = 2000;

export interface PoolOptions {
  /** The `locks` folder that the scripts in tools/agents use. */
  readonly locks: string;
  /** OC_LAB_BROWSERS. Without it the limit follows the machine. */
  readonly slots?: number | undefined;
  /** The cores that cap the automatic limit. Without it, those of this machine. */
  readonly cores?: number;
  /** The load that lowers the automatic limit. Without it, the one of this machine at each look. */
  readonly load?: number;
  /** After waiting so long in total for measurements of other commands, a command ends with an error. */
  readonly holdMs: number;
  /** How long the first in line waits while no slot changes hands before it starts over the limit. */
  readonly patienceMs: number;
  /** Takes the next free slot before normal requests. */
  readonly priority?: boolean;
  /** See PASS_MS. */
  readonly passMs?: number;
  /** The `tools/agents/measure` process this command runs under. */
  readonly measurePid?: number | undefined;
  readonly report: (line: string) => void;
  /** Called once, when a measurement ran longer than `holdMs`. */
  readonly onGiveUp?: (reason: string) => void;
}

interface Ticket {
  readonly name: string;
  readonly number: number;
  readonly pid: number;
  readonly slots: number;
  /** The fewest slots it starts with. */
  readonly least: number;
  readonly lane: 'priority' | 'normal' | 'first version';
  /** Its command knows the live limit. */
  readonly current: boolean;
  readonly running: boolean;
  /** When the browsers were asked for, or when they started. */
  readonly since: number;
}

/** Files of this process, deleted when it exits without closing its browsers. */
const ownFiles = new Set<string>();
process.on('exit', () => {
  for (const file of ownFiles) rmSync(file, { force: true });
});

function removeOwnFile(file: string): void {
  ownFiles.delete(file);
  rmSync(file, { force: true });
}

function filesIn(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** The files of live processes in name order. Files of dead processes are deleted. */
function readTickets(dir: string): Ticket[] {
  const tickets: Ticket[] = [];
  for (const name of filesIn(dir).sort()) {
    const parts = name.split('-');
    const [number = 0, pid, slots] = parts.map(Number);
    if (!pid || !slots) continue;
    const file = join(dir, name);
    if (!isAlive(pid)) {
      rmSync(file, { force: true });
      continue;
    }
    const own = /^([np])(\d+)$/.exec(parts[4] ?? '');
    try {
      const { size, mtimeMs } = statSync(file);
      tickets.push({
        name,
        number,
        pid,
        slots,
        least: own ? Number(own[2]) : slots,
        lane: own ? (own[1] === 'p' ? 'priority' : 'normal') : 'first version',
        current: parts[5] === '3',
        running: size > 0,
        since: mtimeMs,
      });
    } catch {
      // The owner took it back meanwhile.
    }
  }
  return tickets;
}

/** Slots that run, or that a waiting first-version process may already have judged to be its own. */
function slotsInUse(tickets: readonly Ticket[], limit: number): number {
  const now = Date.now();
  let before = 0;
  let used = 0;
  for (const ticket of tickets) {
    if (ticket.running) used += ticket.slots;
    else if (ticket.lane === 'first version' && before + ticket.slots <= limit) used += ticket.slots;
    if (!ticket.running || ticket.lane === 'first version' || now - ticket.since > STALE_READ_MS)
      before += ticket.slots;
  }
  return used;
}

/** The slots that lane `p` may still take. The last one stays free for lane `n`. */
function slotsForPriority(tickets: readonly Ticket[], limit: number, least: number): number {
  const taken = tickets.filter(({ running, lane }) => running && lane === 'priority');
  return Math.max(limit - 1, least) - taken.reduce((sum, { slots }) => sum + slots, 0);
}

/** The slots that the waiting request `name` can start with now; 0 when it is not its turn. */
function slotsForTurn(tickets: readonly Ticket[], name: string, limit: number, passMs: number): number {
  let free = limit - slotsInUse(tickets, limit);
  let promised = 0;
  const waiting = tickets.filter((ticket) => !ticket.running);
  for (const ticket of [
    ...waiting.filter(({ lane }) => lane === 'priority'),
    ...waiting.filter(({ lane }) => lane !== 'priority'),
  ]) {
    // The limit may have dropped below the least since the request was made.
    const least = Math.min(ticket.least, limit);
    const isPriority = ticket.lane === 'priority';
    const forLane = isPriority ? slotsForPriority(tickets, limit, least) - promised : limit;
    const fits =
      ticket.lane === 'first version'
        ? 0
        : least * Math.floor(Math.max(0, Math.min(ticket.slots, free, forLane)) / least);
    if (ticket.name === name) return Math.max(0, fits);
    if (fits > 0) {
      free -= fits;
      if (isPriority) promised += fits;
    } else if (isPriority ? forLane >= least : Date.now() - ticket.since > passMs) return 0;
  }
  return 0;
}

/** Seconds in a `ps` elapsed time: `[[days-]hours:]minutes:seconds`. */
export function elapsedSeconds(text: string): number {
  const [clock = '', days = '0'] = text.trim().split('-').reverse();
  return clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) + Number(days) * 86_400;
}

function processStartTimes(pids: readonly number[]): Map<number, number> {
  const starts = new Map<number, number>();
  try {
    const list = execFileSync('ps', ['-o', 'pid=,etime=', '-p', pids.join(',')], { encoding: 'utf8' });
    for (const line of list.trim().split('\n')) {
      const [pid = '', elapsed = ''] = line.trim().split(/\s+/);
      starts.set(Number(pid), Date.now() - elapsedSeconds(elapsed) * 1000);
    }
  } catch {
    // ps exits non-zero when none of the processes exists; the next look clears their tickets.
  }
  return starts;
}

const seconds = (ms: number): string => String(Math.round(ms / 1000));

export class BrowserPool {
  readonly #options: PoolOptions;
  readonly #tickets: string;
  readonly #drafts: string;
  readonly #held: string;
  /** Slots that `withReserved` took and no browser uses now. */
  #reservedFree = 0;
  #heldBackMs = 0;
  #saysItWaits = false;
  #hasGivenUp = false;
  /** The last answer to whether a process id still names the measurement, because `ps` is too slow for every look. */
  #owner = { pid: 0, checkedAt: 0, isMeasurement: false };
  #holding: Promise<void> | undefined;
  #waiting = 0;
  #waitingSince = 0;

  constructor(options: PoolOptions) {
    this.#options = options;
    this.#tickets = join(options.locks, 'browsers', 'tickets');
    this.#drafts = join(options.locks, 'browsers', 'drafts');
    this.#held = join(options.locks, 'browsers', 'held');
    for (const dir of [this.#tickets, this.#drafts, this.#held]) mkdirSync(dir, { recursive: true });
    // Reading a folder clears what killed processes left in it.
    readTickets(this.#drafts);
  }

  /** Waits for a slot for one browser and returns the function that gives it back. */
  async take(): Promise<() => void> {
    if (this.#reservedFree === 0) return (await this.#takeSlots(1, 1)).release;
    this.#reservedFree--;
    let returned = false;
    return () => {
      if (!returned) this.#reservedFree++;
      returned = true;
    };
  }

  /**
   * Takes the slots of at most `most` and at least `least` browsers in one step, a multiple of `least`, then runs
   * `run` with that number; its browsers use them. A command whose worker needs a second browser while it holds the
   * first must start here: two such commands could otherwise each hold half of the pool and wait for the other half.
   */
  async withReserved<T>(most: number, least: number, run: (browsers: number) => Promise<T>): Promise<T> {
    const taken = await this.#takeSlots(Math.min(most, this.#limit(readTickets(this.#tickets))), least);
    const browsers = Math.max(taken.slots, least);
    this.#reservedFree = browsers;
    try {
      return await run(browsers);
    } finally {
      this.#reservedFree = 0;
      taken.release();
    }
  }

  #limit(tickets: readonly Ticket[]): number {
    // A command that a measurement holds back has no ticket yet.
    const old = [...tickets, ...readTickets(this.#held)].some((ticket) => !ticket.current);
    return browserLimit(this.#options.locks, this.#options.slots, old, this.#options.cores, this.#options.load);
  }

  async #takeSlots(most: number, least: number): Promise<{ slots: number; release: () => void }> {
    const asked = Date.now();
    if (this.#waiting++ === 0) this.#waitingSince = asked;
    try {
      for (;;) {
        if (this.#mustHoldBack()) await this.#waitForMeasurements(most);
        const waiting = this.#draw(most, least, asked);
        try {
          const running = await this.#waitForTurn(waiting, least);
          if (running) {
            const release = (): void => {
              removeOwnFile(join(this.#tickets, running.name));
            };
            // A measurement that began meanwhile either counted this start or is seen here.
            if (!this.#mustHoldBack()) return { slots: running.slots, release };
            release();
          }
        } finally {
          removeOwnFile(join(this.#tickets, waiting));
        }
      }
    } finally {
      const waited = Date.now() - this.#waitingSince;
      if (--this.#waiting === 0 && waited > REPORT_WAIT_MS) {
        this.#options.report(`lab: waited ${seconds(waited)} s for a browser slot`);
      }
    }
  }

  /** Puts a finished file into a folder in one step, so nobody reads a ticket without its state or its age. */
  #addFile(dir: string, name: string, content: string, since = Date.now()): void {
    const draft = join(this.#drafts, name);
    const file = join(dir, name);
    ownFiles.add(draft);
    ownFiles.add(file);
    writeFileSync(draft, content);
    utimesSync(draft, since / 1000, since / 1000);
    renameSync(draft, file);
    ownFiles.delete(draft);
  }

  #name(number: number, slots: number, least: number): string {
    const lane = this.#options.priority ? 'p' : 'n';
    const id = randomUUID().slice(0, 8);
    return `${String(number).padStart(9, '0')}-${process.pid}-${slots}-${id}-${lane}${least}-3`;
  }

  #draw(slots: number, least: number, asked: number): string {
    // From 1000 up there is always a whole number free for a start in front of the waiting tickets.
    const last = Math.max(1000, ...readTickets(this.#tickets).map((ticket) => ticket.number));
    const name = this.#name(Math.floor(last) + 1, slots, least);
    this.#addFile(this.#tickets, name, '', asked);
    return name;
  }

  /** The running ticket, or null when a measurement started, so the request must not stand in its way. */
  async #waitForTurn(name: string, least: number): Promise<{ name: string; slots: number } | null> {
    const { passMs = PASS_MS, patienceMs } = this.#options;
    let checkedAt = Date.now();
    let changedAt = checkedAt;
    let seen = '';
    for (;;) {
      if (this.#mustHoldBack()) return null;
      const tickets = readTickets(this.#tickets);
      // Someone deleted the ticket file: draw a new one.
      if (!tickets.some((ticket) => ticket.name === name)) return null;
      const limit = this.#limit(tickets);
      if (this.#options.priority && slotsForPriority(tickets, limit, least) < least) {
        // Commands of older worktrees leave the last slot to a waiting ticket of this lane, which may not take it.
        removeOwnFile(join(this.#tickets, name));
        await this.#waitForLane(least);
        return null;
      }
      const fitting = slotsForTurn(tickets, name, limit, passMs);
      if (fitting > 0) {
        const running = this.#addRunning(tickets, fitting, least);
        const after = readTickets(this.#tickets);
        const limitAfter = this.#limit(after);
        const isInLane = !this.#options.priority || slotsForPriority(after, limitAfter, least) >= 0;
        if (isInLane && slotsInUse(after, limitAfter) <= limitAfter) return { name: running, slots: fitting };
        removeOwnFile(join(this.#tickets, running));
      }

      const now = Date.now();
      if (now - checkedAt >= Math.min(CHECK_MS, patienceMs)) {
        checkedAt = now;
        this.#clearReusedProcessIds(tickets);
        const running = tickets.filter((ticket) => ticket.running).map((ticket) => ticket.name);
        const waiting = tickets.filter((ticket) => !ticket.running);
        const first =
          waiting.find((one) => one.lane === 'priority' && slotsForPriority(tickets, limit, one.least) >= one.least) ??
          waiting.find(({ lane }) => lane !== 'priority');
        const state = running.join();
        if (state !== seen) {
          seen = state;
          changedAt = now;
        } else if (first?.name === name && now - changedAt >= patienceMs) {
          this.#options.report(
            `lab: no browser slot came free for ${seconds(now - changedAt)} s; starting over the limit of ${limit}`,
          );
          return { name: this.#addRunning(tickets, least, least), slots: least };
        }
      }
      await sleep(POLL_MS);
    }
  }

  /** Waits without a ticket until lane `p` has room for `least` slots. */
  async #waitForLane(least: number): Promise<void> {
    for (;;) {
      await sleep(POLL_MS);
      const tickets = readTickets(this.#tickets);
      if (slotsForPriority(tickets, this.#limit(tickets), least) >= least) return;
    }
  }

  /** Adds a running ticket whose number is lower than that of every waiting one. */
  #addRunning(tickets: readonly Ticket[], slots: number, least: number): string {
    const front = Math.min(...tickets.filter((ticket) => !ticket.running).map((ticket) => ticket.number)) - 1;
    // First-version processes skip the number 0 but read 0.5, and sort it before 1.
    const name = this.#name(front < 1 ? 0.5 : front, slots, least);
    this.#addFile(this.#tickets, name, this.#isMeasured() ? 'measured\n' : 'running\n');
    return name;
  }

  /** Removes tickets whose process id now belongs to a process that started after the ticket was written. */
  #clearReusedProcessIds(tickets: readonly Ticket[]): void {
    const starts = processStartTimes([...new Set(tickets.map((ticket) => ticket.pid))]);
    for (const { name, pid, since } of tickets) {
      if ((starts.get(pid) ?? 0) > since + 3000) rmSync(join(this.#tickets, name), { force: true });
    }
  }

  #isMeasured(): boolean {
    return this.#options.measurePid !== undefined && isAlive(this.#options.measurePid);
  }

  /** The process of a measurement that runs beside this command. */
  #otherMeasurement(): number | undefined {
    if (this.#isMeasured()) return undefined;
    for (const name of filesIn(this.#options.locks)) {
      if (!/^measure\d+$/.test(name)) continue;
      try {
        const file = join(this.#options.locks, name, 'pid');
        const pid = Number(readFileSync(file, 'utf8'));
        if (pid > 0 && isAlive(pid) && this.#isOwner(pid, statSync(file).mtimeMs)) return pid;
      } catch {
        // It ended meanwhile.
      }
    }
    return undefined;
  }

  /** False when `pid` now belongs to a process that started after the lock was written. */
  #isOwner(pid: number, lockedAt: number): boolean {
    const now = Date.now();
    if (this.#owner.pid !== pid || now - this.#owner.checkedAt > CHECK_MS) {
      const start = processStartTimes([pid]).get(pid) ?? 0;
      this.#owner = { pid, checkedAt: now, isMeasurement: start <= lockedAt + 3000 };
    }
    return this.#owner.isMeasurement;
  }

  #holdMs(): number {
    const live = liveSetting(this.#options.locks, 'measure_hold');
    return live === undefined ? this.#options.holdMs : live * 1000;
  }

  #mustHoldBack(): boolean {
    return this.#otherMeasurement() !== undefined;
  }

  async #waitForMeasurements(slots: number): Promise<void> {
    readTickets(this.#held);
    const name = this.#name(0, slots, slots);
    const file = join(this.#held, name);
    this.#addFile(this.#held, name, '', this.#waitingSince);
    try {
      this.#holding ??= this.#holdBack().finally(() => {
        this.#holding = undefined;
      });
      await this.#holding;
    } finally {
      removeOwnFile(file);
    }
  }

  async #holdBack(): Promise<void> {
    for (let pid = this.#otherMeasurement(); pid !== undefined; pid = this.#otherMeasurement()) {
      if (this.#heldBackMs >= this.#holdMs()) {
        const reason = `The measurement of process ${pid} still runs after a wait of ${seconds(this.#heldBackMs)} s (OC_MEASURE_HOLD), so no browser was started. Run this command again later.`;
        if (!this.#hasGivenUp) this.#options.onGiveUp?.(reason);
        this.#hasGivenUp = true;
        throw new Error(reason);
      }
      if (!this.#saysItWaits && this.#heldBackMs >= REPORT_WAIT_MS) {
        this.#saysItWaits = true;
        this.#options.report(`lab: waits until the measurement of process ${pid} ends`);
      }
      const from = Date.now();
      await sleep(POLL_MS);
      this.#heldBackMs += Date.now() - from;
    }
  }
}

/** The exit code of a command that could not judge, as after a long wait for a measurement: EX_TEMPFAIL, which no gate uses for a fault. */
const EXIT_WITHOUT_RESULT = 75;

/** Set at the exit, because a command may catch the error of one browser and report it as a fault of a page. */
export function endWithoutResult(reason: string): void {
  // Node prints an error that nobody caught after the exit handlers, so the line below would not be the last one.
  process.once('uncaughtException', (error) => {
    writeSync(2, `${error.stack ?? error.message}\n`);
    process.exit(1);
  });
  process.once('exit', () => {
    writeSync(2, `lab: not a result, exit code ${EXIT_WITHOUT_RESULT}. ${reason}\n`);
    process.exitCode = EXIT_WITHOUT_RESULT;
  });
}

/** The state folder of the scripts in tools/agents, found the way tools/agents/lib.sh finds it. */
export function agentsDir(): string {
  if (process.env.OC_AGENTS_DIR) return resolve(process.env.OC_AGENTS_DIR);
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: REPO_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return join(dirname(common.trim()), '.local', 'agents');
  } catch {
    return join(REPO_DIR, '.local', 'agents');
  }
}

function fromEnv(name: string, fallback: number): number {
  const text = process.env[name];
  const value = text ? Number(text) : fallback;
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a number of 0 or more`);
  return value;
}

let shared: BrowserPool | undefined;

/** The pool of this process, made on first use so that a command without a browser touches no lock. */
export function browserPool(): BrowserPool {
  shared ??= new BrowserPool({
    locks: join(agentsDir(), 'locks'),
    slots: process.env.OC_LAB_BROWSERS ? Math.floor(fromEnv('OC_LAB_BROWSERS', 1)) : undefined,
    holdMs: fromEnv('OC_MEASURE_HOLD', 3600) * 1000,
    patienceMs: fromEnv('OC_LAB_BROWSER_WAIT', 600) * 1000,
    priority: process.env.OC_LAB_PRIORITY === '1',
    measurePid: process.env.OC_MEASURE_PID ? Number(process.env.OC_MEASURE_PID) : undefined,
    report: (line) => process.stderr.write(`${line}\n`),
    onGiveUp: endWithoutResult,
  });
  return shared;
}

/**
 * Runs a command whose every worker holds two browsers at once. All their slots are taken in one step, and as many
 * workers run, up to `workers`, as there are free pairs of slots when its turn comes.
 */
export function withBrowserPairs<T>(workers: number, run: (workers: number) => Promise<T>): Promise<T> {
  const most = Math.max(1, Math.floor(workers) || 1);
  return browserPool().withReserved(most * 2, 2, (browsers) => run(browsers / 2));
}
