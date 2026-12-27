// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { clearDeadProfiles } from './profiles';

it('deletes the profiles of commands that are gone and no others', () => {
  const dir = mkdtempSync(join(tmpdir(), 'oc-profiles-'));
  const own = `new-logo-${String(process.pid)}-0a1b2c3d`;
  for (const name of ['new-logo-999999-0a1b2c3d', own, 'without-an-id-0a1b2c3d'])
    mkdirSync(join(dir, name, 'Default'), { recursive: true });
  clearDeadProfiles(dir);
  const left = readdirSync(dir).sort();
  rmSync(dir, { recursive: true });
  expect(left).toEqual([own, 'without-an-id-0a1b2c3d']);
});
