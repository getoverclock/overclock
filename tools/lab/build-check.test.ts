// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { launchOfflineChromiumProfile } from './browser';
import {
  assertOverclockRan,
  expectOverclock,
  expectPaused,
  labBuildFault,
  recordLabBuild,
  staleBuildWarning,
} from './build-check';

const root = mkdtempSync(join(tmpdir(), 'oc-build-check-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const SITE = ['https://codeforces.com/*', 'https://*.codeforces.com/*'];

function writeBuild(name: string, matches: string[]): string {
  const dir = join(root, name, 'chrome-mv3-dev');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ content_scripts: [{ matches }] }));
  return dir;
}

describe('labBuildFault', () => {
  const build = writeBuild('mine', [...SITE, 'http://127.0.0.1:8790/*']);

  it('accepts a build for the port of the command', () => {
    expect(labBuildFault(build, 8790)).toBeNull();
  });

  it('names both ports and the command to rebuild when the ports differ', () => {
    const fault = labBuildFault(build, 8787);
    expect(fault).toContain('lab build mine is for port 8790, but this command uses port 8787');
    expect(fault).toContain('OC_LAB_PORT=8787 pnpm lab build mine');
  });

  it('refuses a store build, which runs on no lab page', () => {
    expect(labBuildFault(writeBuild('store', SITE), 8787)).toContain('is not a lab build');
  });

  it('names the builds that exist when the name is unknown', () => {
    const fault = labBuildFault(join(root, 'mien', 'chrome-mv3-dev'), 8787);
    expect(fault).toContain('no lab build at');
    expect(fault).toMatch(/lab builds here: .*mine/);
  });
});

describe('a browser with a build for another port', () => {
  it('does not start', async () => {
    vi.stubEnv('OC_LAB_PORT', '8787');
    const build = writeBuild('other-port', ['http://127.0.0.1:8790/*']);
    await expect(launchOfflineChromiumProfile(join(root, 'profile'), build)).rejects.toThrow(/is for port 8790/);
    vi.unstubAllEnvs();
  });
});

describe('staleBuildWarning', () => {
  it('warns when the source changed after the build, and only then', () => {
    const build = writeBuild('aged', SITE);
    expect(staleBuildWarning(build, 'now')).toContain('no record of its source');
    recordLabBuild(build, 'now');
    expect(staleBuildWarning(build, 'now')).toBeNull();
    expect(staleBuildWarning(build, 'later')).toContain('built from other source');
  });
});

describe('assertOverclockRan', () => {
  const pageWith = (ran: boolean, extension: boolean): Page => {
    const context = {} as BrowserContext;
    if (extension) expectOverclock(context);
    return {
      context: () => context,
      url: () => 'http://127.0.0.1:8787/problemset',
      evaluate: () => Promise.resolve(ran),
      waitForFunction: () => Promise.reject(new Error('timeout')),
    } as unknown as Page;
  };

  it('fails a page where the extension should have run and did not, and names it', async () => {
    await expect(assertOverclockRan(pageWith(false, true))).rejects.toThrow(
      /Overclock did not run on http:\/\/127\.0\.0\.1:8787\/problemset/,
    );
  });

  it('fails a paused page where the build did not load or Overclock runs, and passes one that says it is paused', async () => {
    const paused = pageWith(false, true);
    expectPaused(paused.context());
    await expect(assertOverclockRan(paused)).rejects.toThrow(/Overclock is not paused on .*problemset/);
    const off = pageWith(true, true);
    expectPaused(off.context());
    await expect(assertOverclockRan(off)).resolves.toBeUndefined();
  });

  it('passes a page where it ran, and a page of a browser without the extension', async () => {
    await expect(assertOverclockRan(pageWith(true, true))).resolves.toBeUndefined();
    await expect(assertOverclockRan(pageWith(false, false))).resolves.toBeUndefined();
  });
});
