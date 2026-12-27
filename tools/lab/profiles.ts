import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { LAB_DIR } from './paths';
import { isAlive } from './processes';

/**
 * The browser profiles of this worktree, `<build>-<pid>-<id>`. The process id says whose a profile is, so the next lab
 * command and tools/agents/clean can delete what a killed command left. Without that they stayed: 60 on 2026-12-25.
 */
const PROFILES_DIR = join(LAB_DIR, 'profiles');

export function clearDeadProfiles(dir = PROFILES_DIR): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const pid = /-(\d+)-[0-9a-f]{8}$/.exec(name)?.[1];
    if (pid && !isAlive(Number(pid))) rmSync(join(dir, name), { recursive: true, force: true, maxRetries: 3 });
  }
}

let cleared = false;

/** An empty folder for a browser of this process. `keep` names it so that nothing deletes it by itself. */
export function newProfile(build: string, keep: boolean): string {
  if (!cleared) clearDeadProfiles();
  cleared = true;
  const profile = join(PROFILES_DIR, `${build}-${keep ? 'kept' : String(process.pid)}-${randomUUID().slice(0, 8)}`);
  mkdirSync(profile, { recursive: true });
  return profile;
}
