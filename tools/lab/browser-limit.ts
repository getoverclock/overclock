import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';

import { isAlive } from './processes';

/** Commands from worktrees without the live limit always use this one, and lose their turn when others go over it. */
const OLD_LIMIT = 6;

/** Browsers at once with this many heavy jobs or more. tools/agents/lib.sh has the same table. */
const BROWSERS_BY_HEAVY_JOBS = [
  [0, 10],
  [2, 8],
  [4, 6],
] as const;

/**
 * Browsers at once with this 1-minute load per core or more. Work outside the heavy slots, such as other projects, is
 * only in the load: with few heavy jobs the limit went to 10 at a load of 117 on 12 cores (2026-12-26). The same table
 * is in tools/agents/lib.sh.
 */
const BROWSERS_BY_LOAD_PER_CORE = [
  [0, 10],
  [2, 8],
  [4, 5],
] as const;

const browsersAt = (table: readonly (readonly [number, number])[], value: number): number =>
  table.findLast(([from]) => value >= from)?.[1] ?? 1;

export function automaticLimit(heavyJobs: number, cores = availableParallelism(), load = loadavg()[0] ?? 0): number {
  return Math.min(
    browsersAt(BROWSERS_BY_HEAVY_JOBS, heavyJobs),
    browsersAt(BROWSERS_BY_LOAD_PER_CORE, load / cores),
    cores,
  );
}

/**
 * A value of `limits` in the shared state folder, one `<key>=<whole number>` per line. It is read at every look, so a
 * person tunes the commands of all worktrees while they run (docs/agents.md).
 */
export function liveSetting(locks: string, key: 'browsers' | 'measure_hold'): number | undefined {
  try {
    const lines = readFileSync(join(locks, '..', 'limits'), 'utf8').split('\n');
    const values = lines.map((line) => /^\s*(\w+)=(0|[1-9]\d*)\s*$/.exec(line)).filter((match) => match?.[1] === key);
    const last = values.at(-1);
    return last ? Number(last[2]) : undefined;
  } catch {
    return undefined;
  }
}

function heavyJobs(locks: string): number {
  try {
    return readdirSync(join(locks, 'heavy')).filter((slot) => {
      try {
        const pid = Number(readFileSync(join(locks, 'heavy', slot, 'pid'), 'utf8'));
        return pid > 0 && isAlive(pid);
      } catch {
        return false;
      }
    }).length;
  } catch {
    return 0;
  }
}

/**
 * The limit in force now: the shared file, else `fixed` (OC_LAB_BROWSERS), else by the heavy jobs that run and the
 * load. A test gives `cores` and `load`, because with those of its own machine it passes at one time and fails at another.
 */
export function browserLimit(
  locks: string,
  fixed: number | undefined,
  besideOldCommands: boolean,
  cores?: number,
  load?: number,
): number {
  const limit = Math.max(1, liveSetting(locks, 'browsers') ?? fixed ?? automaticLimit(heavyJobs(locks), cores, load));
  return besideOldCommands ? Math.min(limit, OLD_LIMIT) : limit;
}
