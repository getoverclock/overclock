import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { type BrowserContext, type Page } from 'playwright';

import { REPO_DIR } from './paths';

/** What a build is made of. Tests are left out, since a change in one changes no build. */
const BUILD_INPUTS = ['src', 'public', 'scripts', 'tools/build', 'tools/skin', 'wxt.config.ts', 'pnpm-lock.yaml'];

/** Beside the extension folder, so the extension itself is the same with and without it. */
const RECORD_FILE = 'lab-build.json';

interface LabBuildRecord {
  readonly source: string;
}

/** The lab ports the content scripts of a build run on. Empty for the store build and every other normal build. */
export function labPortsOf(manifest: { content_scripts?: { matches?: string[] }[] }): number[] {
  const matches = (manifest.content_scripts ?? []).flatMap((script) => script.matches ?? []);
  const ports = matches.flatMap((match) => /^http:\/\/127\.0\.0\.1:(\d+)\/\*$/.exec(match)?.[1] ?? []);
  return [...new Set(ports)].map(Number);
}

/** Why the build in `extensionDir` would not run on the pages of the mirror on `port`, or null when it runs there. */
export function labBuildFault(extensionDir: string, port: number): string | null {
  const name = basename(dirname(extensionDir));
  const rebuild = `OC_LAB_PORT=${String(port)} pnpm lab build ${name}`;
  const file = join(extensionDir, 'manifest.json');
  if (!existsSync(file)) {
    const builds = dirname(dirname(extensionDir));
    const others = existsSync(builds)
      ? readdirSync(builds).filter((other) => existsSync(join(builds, other, basename(extensionDir), 'manifest.json')))
      : [];
    return `no lab build at ${extensionDir}; build it: ${rebuild} (lab builds here: ${others.join(', ') || 'none'})`;
  }
  const ports = labPortsOf(JSON.parse(readFileSync(file, 'utf8')) as Parameters<typeof labPortsOf>[0]);
  if (ports.length === 0)
    return `${extensionDir} is not a lab build: it runs on codeforces.com only, so Overclock would not run on any lab page; make a lab build: OC_LAB_PORT=${String(port)} pnpm lab build <name>`;
  if (ports.includes(port)) return null;
  return `lab build ${name} is for port ${ports.join(', ')}, but this command uses port ${String(port)}, so Overclock would not run on any page; rebuild it: ${rebuild}`;
}

/** A hash of the files a build is made from, as they are in the worktree now, committed or not. */
export function sourceHash(): string {
  const git = ['-C', REPO_DIR, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...BUILD_INPUTS];
  const files = execFileSync('git', git, { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\0')
    .filter(Boolean);
  const hash = createHash('sha256');
  for (const file of [...new Set(files)].sort()) {
    if (/\.test\.\w+$/.test(file)) continue;
    const path = join(REPO_DIR, file);
    if (existsSync(path)) hash.update(`${file}\0`).update(readFileSync(path)).update('\0');
  }
  return hash.digest('hex');
}

/** Notes beside the build which source it holds. `source` is from before the build, so an edit during it counts. */
export function recordLabBuild(extensionDir: string, source: string): void {
  writeFileSync(join(dirname(extensionDir), RECORD_FILE), JSON.stringify({ source } satisfies LabBuildRecord));
}

/** Says that the build holds other source than the worktree, or null. Not an error: a "before" build is meant to. */
export function staleBuildWarning(extensionDir: string, source: string): string | null {
  const name = basename(dirname(extensionDir));
  const file = join(dirname(extensionDir), RECORD_FILE);
  if (!existsSync(file)) return `warning: lab build ${name} has no record of its source, so it may be old`;
  const record = JSON.parse(readFileSync(file, 'utf8')) as LabBuildRecord;
  if (record.source === source) return null;
  return `warning: lab build ${name} was built from other source than this worktree has now; rebuild it unless it is your "before" build`;
}

const overclockContexts = new WeakSet<BrowserContext>();
const pausedContexts = new WeakSet<BrowserContext>();

/** Marks a browser that loads a build, so every lab page opened in it must show that Overclock ran. */
export function expectOverclock(context: BrowserContext): void {
  overclockContexts.add(context);
}

/**
 * Says that Overclock is paused on purpose in this browser. Every page must then show that the build loaded and found
 * the pause, so a build that did not load still fails.
 */
export function expectPaused(context: BrowserContext): void {
  pausedContexts.add(context);
}

/** Runs in the page. Development builds leave this mark, and only this, on a page they stay off. */
const overclockPaused = (): boolean =>
  performance.getEntriesByName('oc:paused').length > 0 && !document.documentElement.hasAttribute('data-oc-mode');

/** Runs in the page. The theme start sets the mark at `document_start` in every look, Classic included. */
const overclockRan = (): boolean => document.documentElement.hasAttribute('data-oc-mode');

/**
 * Throws when Overclock did not run on a page of a browser that loads a build, or did not stay off where it is paused. Without it a page is the native one,
 * and a gate that compares with the native page, or looks for errors, passes without testing anything.
 */
export async function assertOverclockRan(page: Page): Promise<void> {
  if (!overclockContexts.has(page.context()) || page.url().startsWith('chrome-extension:')) return;
  const paused = pausedContexts.has(page.context());
  const expected = paused ? overclockPaused : overclockRan;
  if (await page.evaluate(expected)) return;
  const late = await page.waitForFunction(expected, undefined, { timeout: 5000 }).catch(() => null);
  if (late) return;
  if (paused)
    throw new Error(
      `Overclock is not paused on ${page.url()}: it runs, or the build did not load, so this page tests nothing`,
    );
  throw new Error(`Overclock did not run on ${page.url()} (no data-oc-mode on <html>), so this page tests nothing`);
}
