import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { type Browser, type BrowserContext, chromium, type Page, type Worker } from 'playwright';

import { themesOfKind } from '../../src/themes/themes';
import { LAB_FLAGS_HOST } from '../build/flags-address';
import { LAB_PICTURES_HOST } from '../build/picture-packs';
import { LAB_USAGE_HOST } from '../build/usage-server';
import { browserPool, endWithoutResult } from './browser-pool';
import {
  assertOverclockRan,
  expectOverclock,
  expectPaused,
  labBuildFault,
  sourceHash,
  staleBuildWarning,
} from './build-check';
import { LAB_DIR, labOrigin, labPort, REPO_DIR } from './paths';
import { newProfile } from './profiles';
import { LAB_MIRROR_HEADER, startMirror } from './server';
import { settleImages, watchPage } from './settle';

/** Bigger full-page screenshots are cut to this height, so a sweep of long pages stays fast and small. */
export const FULL_PAGE_CAP = 4000;

export function buildDir(name: string): string {
  return join(REPO_DIR, '.output', 'lab', name, 'chrome-mv3-dev');
}

const checkedBuilds = new Set<string>();

/**
 * Throws when the named lab build is missing, is not a lab build or is for another port than this command uses, and
 * warns once when it holds other source than the worktree. Reads files only, so a command calls it before it waits
 * for a browser.
 */
export function checkLabBuild(name: string): void {
  const dir = buildDir(name);
  const fault = labBuildFault(dir, labPort());
  if (fault) throw new Error(fault);
  if (checkedBuilds.has(name)) return;
  checkedBuilds.add(name);
  const warning = staleBuildWarning(dir, sourceHash());
  if (warning) process.stderr.write(`lab: ${warning}\n`);
}

/**
 * Makes sure the lab mirror answers; starts one inside this process when none runs yet. Refuses another server on the
 * lab port, and a mirror started with OC_LAB_LIVE=1 when this run did not ask for live fetches.
 */
export async function ensureMirror(): Promise<void> {
  const ping = async (): Promise<Response | null> => {
    try {
      return await fetch(`${labOrigin()}/__lab-ping`, { signal: AbortSignal.timeout(20_000) });
    } catch {
      return null;
    }
  };
  let answer = await ping();
  if (!answer) {
    try {
      const server = await startMirror();
      server.unref();
    } catch {
      // Another lab process started the mirror at the same moment.
    }
    answer = await ping();
  }
  if (!answer) throw new Error(`the mirror at ${labOrigin()} does not answer`);
  const mode = answer.headers.get(LAB_MIRROR_HEADER);
  if (mode !== 'offline' && mode !== 'live') {
    throw new Error(`${labOrigin()} answers, but not as the lab mirror; stop that server or pick another OC_LAB_PORT`);
  }
  if (mode === 'live' && process.env.OC_LAB_LIVE !== '1') {
    throw new Error(
      `the mirror at ${labOrigin()} was started with OC_LAB_LIVE=1 and would send missing pages to Codeforces; stop it, then run again`,
    );
  }
}

/**
 * Copies the user's saved settings (`.local/lab/fixtures/settings.json`, the `storage.sync` part of a dev dump) into
 * the fresh profile, so lab pages look like the user's own. Without that file the profile keeps default settings.
 * Throws when the extension does not confirm the import, so a run never compares default settings by mistake.
 */
async function importSettings(context: BrowserContext): Promise<void> {
  const file = join(LAB_DIR, 'fixtures', 'settings.json');
  if (!existsSync(file)) return;
  const sync = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const page = await context.newPage();
  await page.goto(`${labOrigin()}/__lab-ping`);
  const imported = page.evaluate(
    () =>
      new Promise<void>((done) => {
        window.addEventListener('message', (event: MessageEvent<{ type?: string } | null>) => {
          if (event.data?.type === 'oc-dev-import-ok') done();
        });
      }),
  );
  // The content script may still be starting, so the request repeats until the bridge answers.
  let confirmed = false;
  for (let attempt = 0; attempt < 20 && !confirmed; attempt++) {
    await page.evaluate((data) => {
      window.postMessage({ type: 'oc-dev-import', sync: data }, '*');
    }, sync);
    confirmed = await Promise.race([imported.then(() => true), page.waitForTimeout(250).then(() => false)]);
  }
  await page.close();
  if (!confirmed) throw new Error(`the extension did not confirm the import of ${file}; the run would use defaults`);
}

/** The part of `chrome` that the wait below uses inside the extension's service worker. */
interface WorkerChrome {
  storage: { sync: { get(key: string): Promise<{ settings?: { theme?: string } }> } };
  scripting: { getRegisteredContentScripts(filter: { ids?: string[] }): Promise<unknown[]> };
}

/**
 * Waits until the background has registered the skin stylesheets for the imported settings. A fresh profile
 * registers them a moment after the import, and a page opened before that gets them after its first paint: a
 * layout shift that only the first page after an install can have.
 */
async function waitForSkinRegistration(context: BrowserContext): Promise<void> {
  const worker =
    context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 5000 }).catch(() => null));
  if (!worker) return;
  await worker.evaluate(async () => {
    const { storage, scripting } = (globalThis as unknown as { chrome: WorkerChrome }).chrome;
    const theme = (await storage.sync.get('settings')).settings?.theme ?? 'classic';
    if (theme === 'classic') return;
    for (let attempt = 0; attempt < 50; attempt++) {
      if ((await scripting.getRegisteredContentScripts({ ids: ['oc-skin'] })).length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  });
}

/**
 * Marks the first-run usage notice as shown three times, so no lab page shows it: it would cover part of every page
 * and is not what a gate compares. Takes the lock of `updateStoredValue`, since the background saves its install day at
 * the same moment.
 */
async function markNoticeShown(context: BrowserContext): Promise<void> {
  const worker =
    context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 5000 }).catch(() => null));
  await worker?.evaluate(
    ([key, days]) =>
      navigator.locks.request(`overclock-storage:${key}`, async () => {
        const { local } = (globalThis as unknown as { chrome: { storage: { local: LocalArea } } }).chrome.storage;
        const stored = (await local.get(key))[key];
        await local.set({ [key]: { ...stored, noticeDays: days, noticeAt: Date.parse(days[0]) } });
      }),
    ['telemetry', ['2000-01-01', '2000-02-01', '2000-03-01']] as const,
  );
}

interface LocalArea {
  get(key: string): Promise<Record<string, object | undefined>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface LabBrowser {
  readonly context: BrowserContext;
  close(): Promise<void>;
}

/**
 * Chromium flags that make the pixels depend on the page alone. The GPU draws glyphs and rounded corners from a shared
 * atlas, whose layout depends on everything drawn before. With partial raster, a small change redraws only the damaged
 * rectangle and keeps the old pixels around it, and the cut edge gives the corners of a focus ring other
 * anti-aliasing: the same page then has two pictures, by whether a repaint came between the first paint and the capture.
 */
export const REPEATABLE_RASTER: readonly string[] = ['--disable-gpu-rasterization', '--disable-partial-raster'];

export interface LaunchOptions {
  readonly build: string;
  readonly viewport: { width: number; height: number };
  readonly scale: number;
  readonly keepProfile: boolean;
  /** False loads the same browser without Overclock, to measure what the page costs on its own. */
  readonly extension?: boolean;
  /** False keeps the default settings instead of importing the user's saved ones from the fixtures. */
  readonly userSettings?: boolean;
  /**
   * True draws so that equal pages give equal pixels, whatever was drawn before (`REPEATABLE_RASTER`). For captures
   * that must be equal pixel for pixel.
   */
  readonly cpuRaster?: boolean;
  /** True keeps the profile as a new install has it, with the first-run usage notice still to show. */
  readonly firstRun?: boolean;
  /** True keeps the welcome page that a new install opens. Else its tab closes, so it takes no part in what is measured. */
  readonly welcomePage?: boolean;
  /** True gives pages the scrollbar a user sees, which Playwright hides. It takes 15 px of the width of a page. */
  readonly pageScrollbars?: boolean;
  /** Pauses Overclock with this theme saved, after a visit that leaves its first paint copies on the site. */
  readonly pausedTheme?: string | undefined;
  /** Remote flags, as a good flags file would set them, after a visit with `theme` saved that leaves its copies. */
  readonly flags?: { readonly off: readonly string[]; readonly theme: string } | undefined;
  /** Time zone of the browser process, the service worker included. */
  readonly timeZone?: string;
  /** Port on this machine that gets the usage counts of the build. Without it they reach nothing. */
  readonly usagePort?: number;
  /** Port on this machine that serves the remote flags of the build. Without it the build gets none. */
  readonly flagsPort?: number;
  /** Port on this machine that serves the picture packs of the build. Without it a download finds no server. */
  readonly picturesPort?: number;
}

/**
 * Chromium resolves every host name to nothing except the loopback mirror, so no request of any protocol (http, a
 * WebSocket, a prefetch, a service worker fetch) reaches Codeforces or another outside host. The mirror fetches
 * upstream itself, from Node, and only under OC_LAB_LIVE=1.
 */
export const OFFLINE_HOST_RULES = 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost';

/**
 * Chromium arguments of every lab browser: offline host rules, no system proxy (a proxy resolves outside hosts itself,
 * past the host rules), and the build when the extension is on. `usagePort`, `flagsPort` and `picturesPort` lead
 * LAB_USAGE_HOST, LAB_FLAGS_HOST and LAB_PICTURES_HOST to that port of this machine; their rules come first because the first rule that matches a host wins.
 */
export function labBrowserArgs(
  extensionDir: string | null,
  usagePort?: number,
  flagsPort?: number,
  picturesPort?: number,
): string[] {
  const leadTo = (host: string, port?: number): string =>
    port === undefined ? '' : `MAP ${host} 127.0.0.1:${String(port)}, `;
  const ownServers =
    leadTo(LAB_USAGE_HOST, usagePort) + leadTo(LAB_FLAGS_HOST, flagsPort) + leadTo(LAB_PICTURES_HOST, picturesPort);
  const args = [`--host-resolver-rules=${ownServers}${OFFLINE_HOST_RULES}`, '--no-proxy-server'];
  if (extensionDir) args.push(`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`);
  return args;
}

type ChromiumLaunchOptions = NonNullable<Parameters<typeof chromium.launch>[0]>;
type ChromiumProfileOptions = NonNullable<Parameters<typeof chromium.launchPersistentContext>[1]>;

/**
 * Starts a browser in a slot of the pool that all worktrees share (./browser-pool.ts) and gives the slot back when
 * `close()` is done. Playwright's close event comes up to 0.1 s before the browser process ends, so on that event
 * alone (a browser that crashed) the slot goes back a little later.
 */
async function inPoolSlot<T extends Browser | BrowserContext>(
  start: () => Promise<T>,
  onClosed: (started: T, listener: () => void) => void,
): Promise<T> {
  const asked = Date.now();
  const release = await browserPool().take();
  try {
    // The mirror may have run inside a command that ended while this one waited for its slot.
    if (Date.now() - asked > 200) await ensureMirror();
    const started = await start();
    const close = started.close.bind(started);
    started.close = async (options) => {
      try {
        await close(options);
      } finally {
        release();
      }
    };
    onClosed(started, () => setTimeout(release, 1000).unref());
    return started;
  } catch (error) {
    release();
    throw error;
  }
}

/**
 * Starts Chromium for a tool. Every tool under tools/ starts Chromium only through this function or
 * `launchOfflineChromiumProfile`, so no tool can run without the offline host rules (tools/lab/offline.test.ts) or
 * outside the browser pool.
 */
export function launchOfflineChromium(options: ChromiumLaunchOptions = {}): Promise<Browser> {
  return inPoolSlot(
    () => chromium.launch({ ...options, args: [...labBrowserArgs(null), ...(options.args ?? [])] }),
    (browser, listener) => browser.on('disconnected', listener),
  );
}

/**
 * Starts Chromium with a persistent profile, the offline host rules and, when given, an extension build. Refuses a
 * build that would not run on the pages of this command's port (./build-check.ts).
 */
export async function launchOfflineChromiumProfile(
  profile: string,
  extensionDir: string | null,
  {
    usagePort,
    flagsPort,
    picturesPort,
    ...options
  }: ChromiumProfileOptions & {
    usagePort?: number | undefined;
    flagsPort?: number | undefined;
    picturesPort?: number | undefined;
  } = {},
): Promise<BrowserContext> {
  const fault = extensionDir ? labBuildFault(extensionDir, labPort()) : null;
  if (fault) throw new Error(fault);
  const started = await inPoolSlot(
    () =>
      chromium.launchPersistentContext(profile, {
        ...options,
        args: [...labBrowserArgs(extensionDir, usagePort, flagsPort, picturesPort), ...(options.args ?? [])],
      }),
    (context, listener) => context.on('close', listener),
  );
  if (extensionDir) expectOverclock(started);
  return started;
}

/** Closes the page that opens by itself after an install. Resolves when it is gone, or when none came. */
export async function closeWelcomePage(context: BrowserContext, extensionDir: string): Promise<void> {
  if (!existsSync(join(extensionDir, 'welcome.html'))) return;
  const isWelcomePage = (page: Page): boolean => page.url().endsWith('/welcome.html');
  const page =
    context.pages().find(isWelcomePage) ??
    (await context.waitForEvent('page', { predicate: isWelcomePage, timeout: 5000 }).catch(() => undefined));
  await page?.close();
}

/** With scrollbars that lie over the page nothing can move, so a check of their room would pass and say nothing. */
async function requireScrollbarsWithRoom(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  const room = await page.evaluate(() => {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;width:100px;height:100px;overflow:scroll';
    document.body.append(box);
    return box.offsetWidth - box.clientWidth;
  });
  await page.close();
  if (room > 0) return;
  const reason = 'The test browser draws its scrollbars over the page, so nothing about their room can be judged.';
  endWithoutResult(reason);
  await context.close();
  throw new Error(reason);
}

/**
 * Starts headless Chromium with the named lab build and a fresh profile. No host but the loopback mirror resolves,
 * and requests to the real site are also aborted by URL.
 */
export async function launchLab(options: LaunchOptions): Promise<LabBrowser> {
  const extension = buildDir(options.build);
  const withExtension = options.extension ?? true;
  if (withExtension) checkLabBuild(options.build);
  await ensureMirror();
  if (options.pageScrollbars) execFileSync(join(REPO_DIR, 'tools/agents/scrollbars'), ['hold', String(process.pid)]);
  const profile = newProfile(options.build, options.keepProfile);
  const context = await launchOfflineChromiumProfile(profile, withExtension ? extension : null, {
    channel: 'chromium',
    headless: true,
    viewport: options.viewport,
    deviceScaleFactor: options.scale,
    args: options.cpuRaster ? [...REPEATABLE_RASTER] : [],
    ...(options.pageScrollbars ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}),
    usagePort: options.usagePort,
    flagsPort: options.flagsPort,
    picturesPort: options.picturesPort,
    ...(options.timeZone ? { env: { ...process.env, TZ: options.timeZone } } : {}),
  });
  if (options.pageScrollbars) await requireScrollbarsWithRoom(context);
  await context.route(/^https?:\/\/([\w-]+\.)*codeforces\.com\//, (route) => route.abort('blockedbyclient'));
  if (withExtension) {
    if (!options.welcomePage) await closeWelcomePage(context, extension);
    if (!options.firstRun) await markNoticeShown(context);
    if (options.userSettings ?? true) await importSettings(context);
    await waitForSkinRegistration(context);
    if (options.pausedTheme) await pauseOverclock(context, options.pausedTheme);
    if (options.flags) await switchOffByFlags(context, options.flags);
  }
  return {
    context,
    async close() {
      await context.close();
      if (!options.keepProfile) rmSync(profile, { recursive: true, force: true });
    },
  };
}

export interface PageLoad {
  readonly page: Page;
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
}

/**
 * Resolves once no element was added or removed for `quietMs`, or after `maxMs`. Text-only changes (ticking timers) do
 * not count. The page may still wait for data then, so only the tools that count work use it.
 */
function waitForQuietDom({ quietMs, maxMs }: { quietMs: number; maxMs: number }): Promise<void> {
  return new Promise((done) => {
    const started = Date.now();
    let last = Date.now();
    // A named inner function would make tsx add a helper that does not exist in the page.
    const observer = new MutationObserver((records) => {
      const structural = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType !== Node.TEXT_NODE),
      );
      if (structural) last = Date.now();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    const timer = setInterval(() => {
      if (Date.now() - last < quietMs && Date.now() - started < maxMs) return;
      clearInterval(timer);
      observer.disconnect();
      done();
    }, 100);
  });
}

export interface OpenOptions {
  /**
   * `settled` waits until the page no longer changes (./settle.ts) and throws when it never does. `quiet` ends at the
   * first 1.2 s without a new element, before the spaced API answers: the span that the recorded counters and budgets
   * of the measuring tools cover.
   */
  readonly wait?: 'settled' | 'quiet';
  /** Time for the load, and then for the settled state. */
  readonly limitMs?: number;
}

/** Loads a mirror page. Throws when the mirror answers with an error, since a command would judge an empty page. */
export async function gotoLabPage(page: Page, url: URL, limitMs = 45_000): Promise<void> {
  const answer = await page.goto(url.href, { waitUntil: 'load', timeout: limitMs });
  if (answer && answer.status() >= 400)
    throw new Error(
      `the mirror answered ${String(answer.status())} for ${url.pathname}, so there is no page to judge; is it in .local/lab/fixtures/index.json?`,
    );
}

/** Opens a mirror page as Codeforces draws it, in a browser without a build. Throws when the mirror has no such page. */
export async function openNativePage(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  try {
    await gotoLabPage(page, new URL(path, labOrigin()));
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
    await page.waitForTimeout(300);
    return page;
  } catch (error) {
    await page.close();
    throw error;
  }
}

/**
 * The pins of the address that Overclock keeps for the tab, by the `sessionStorage` key it keeps each one in. Keep in
 * step with the `readDevPin` functions under src/.
 */
export const STORED_PINS: Readonly<Record<string, string>> = {
  'oc-layout': 'oc-dev-layout',
  'oc-reading': 'oc-dev-reading',
  'oc-contests': 'oc-dev-contests',
  'oc-bar': 'oc-dev-bar',
  'oc-ds': 'oc-dev-ds',
  'oc-pc': 'oc-dev-oc-pc',
  'oc-graph': 'oc-dev-oc-graph',
  'oc-activity': 'oc-dev-oc-activity',
  'oc-activity-colour': 'oc-dev-oc-activity-colour',
  'oc-po': 'oc-dev-oc-po',
};

/**
 * Runs in the page before every script of it. Codeforces reads the address hash as a jQuery selector on posts and EDU
 * courses and throws on `#oc-reading=narrow`, so the pins move to `sessionStorage` and leave the address. A hash with
 * anything else in it stays, since the page or Overclock reads it there.
 */
export function storeAddressPins(keys: Readonly<Record<string, string>>): void {
  const pins = [...new URLSearchParams(location.hash.slice(1))];
  if (pins.length === 0 || pins.some(([name]) => !Object.hasOwn(keys, name))) return;
  for (const [name, value] of pins) sessionStorage.setItem(keys[name] ?? name, value);
  history.replaceState(history.state, '', location.pathname + location.search);
}

/**
 * Opens a mirror page with the theme pinned for that tab and waits until it is settled. `prepare` runs on the blank
 * tab before navigation, for example to attach a DevTools session. Throws when the mirror has no such page, and when
 * the browser loads a build and Overclock did not run on the page.
 */
export async function openLabPage(
  context: BrowserContext,
  path: string,
  theme: string,
  prepare?: (page: Page) => Promise<void>,
  { wait = 'settled', limitMs }: OpenOptions = {},
): Promise<PageLoad> {
  const page = await context.newPage();
  const settler = watchPage(page);
  await prepare?.(page);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
  });
  page.on('pageerror', (error) =>
    pageErrors.push((error.stack ?? error.message).split('\n', 2).join(' ').slice(0, 300)),
  );
  const url = new URL(path, labOrigin());
  url.searchParams.set('oc-theme', theme);
  if (url.hash) await page.addInitScript(storeAddressPins, STORED_PINS);
  await gotoLabPage(page, url, limitMs);
  if (wait === 'settled') await settler.settle(limitMs);
  else {
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
    await page.evaluate(waitForQuietDom, { quietMs: 1200, maxMs: 15_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(300);
  }
  await assertOverclockRan(page);
  return { page, consoleErrors, pageErrors };
}

/** Runs a script file's text in the page. A file that holds a function is called, and its result awaited. */
export function evaluateFile(page: Page, source: string): Promise<unknown> {
  const expression = source.trim().replace(/;+$/, '');
  return page.evaluate(
    `(async () => { const value = (${expression}); return typeof value === 'function' ? await value() : await value; })()`,
  );
}

/** The part of the design audit report (src/platforms/codeforces/dev/design-audit.ts) that the lab reads. */
export interface LabAuditReport {
  readonly system: string;
  readonly counts: Record<string, number>;
  readonly findings: {
    rule: string;
    signature: string;
    count: number;
    values: string[];
    sample: { x: number; y: number; w: number; h: number; text: string };
  }[];
}

/** Runs the extension's built-in design audit and returns its report, or null when the bridge did not answer. */
export async function readAudit(page: Page): Promise<LabAuditReport | null> {
  await page.evaluate(() => {
    delete document.documentElement.dataset.ocAudit;
    window.postMessage({ type: 'oc-dev-audit' }, '*');
  });
  const handle = await page
    .waitForFunction(() => document.documentElement.dataset.ocAudit, undefined, { timeout: 60_000 })
    .catch(() => null);
  if (!handle) return null;
  return JSON.parse(String(await handle.jsonValue())) as LabAuditReport;
}

/** Runs the design audit and returns its number of findings, or null when the bridge did not answer. */
export async function runAudit(page: Page): Promise<number | null> {
  const report = await readAudit(page);
  return report ? Object.values(report.counts).reduce((sum, count) => sum + count, 0) : null;
}

export interface ShotOptions {
  readonly full: boolean;
  readonly clip?: string;
}

/** Saves a screenshot: the viewport, the full page cut at `FULL_PAGE_CAP`, or one element. */
export async function screenshot(page: Page, file: string, options: ShotOptions): Promise<void> {
  if (options.clip) {
    await page.locator(options.clip).first().screenshot({ path: file });
    return;
  }
  if (!options.full) {
    await page.screenshot({ path: file });
    return;
  }
  await settleImages(page);
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
  }));
  await page.screenshot({
    path: file,
    fullPage: true,
    clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, FULL_PAGE_CAP) },
  });
}

/**
 * Settings that leave a copy on the site for the first paint, each with another value than the default. The problem page
 * is Bench with a dark theme and Desk with every other, so the runs of the paused gate have both.
 */
const firstPaintSettings = (theme: string) => ({
  readingWidth: 'narrow',
  problemId: 'plain',
  favouriteIcon: 'bookmark',
  contestsLayout: 'table',
  profileCardVariant: 'quiet',
  topBar: {
    style: 'dock',
    labels: 'both',
    sticky: 'never',
    accent: 'neutral',
    light: 'halo',
    rating: false,
    homeMark: 'fold',
    homeMarkColor: 'accent',
  },
  problemLayout: themesOfKind('dark').some(({ id }) => id === theme) ? 'bench' : 'desk',
  problemDeskRatio: 0.4,
  problemBenchRatio: 0.4,
  problemSamplesRatio: 0.3,
  friendsView: 'list',
  friendsGroup: 'rank',
  friendsSort: 'handle',
});

interface Visit {
  readonly worker: Worker;
  readonly popup: Page;
  readonly visit: Page;
}

/**
 * Saves the look `theme` and visits the site with it. The visit leaves what the look keeps on the site for its first
 * paint, which a page that must not draw it must not use.
 */
async function visitInLook(context: BrowserContext, theme: string): Promise<Visit> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    (settings) =>
      (globalThis as unknown as { chrome: { storage: { sync: LocalArea } } }).chrome.storage.sync.set({ settings }),
    firstPaintSettings(theme),
  );
  const popup = await openPopup(context, theme, 'light');
  await waitForSkinRegistration(context);
  const visit = await context.newPage();
  await gotoLabPage(visit, new URL('/__lab-ping', labOrigin()));
  await assertOverclockRan(visit);
  await visit.waitForFunction(
    (id) => localStorage.getItem('oc-theme') === id && localStorage.getItem('oc-problem-id') === 'plain',
    theme,
  );
  await gotoLabPage(visit, new URL('/problemset/problem/4/A', labOrigin()));
  await visit.waitForFunction(() =>
    ['oc-problem-layout', 'oc-desk-ratio', 'oc-bench-ratio', 'oc-samples-ratio'].every(
      (key) => localStorage.getItem(key) !== null,
    ),
  );
  if (theme !== 'classic') {
    // Only a drawn look has the Friends page, so only there it leaves its choices.
    await gotoLabPage(visit, new URL('/friends', labOrigin()));
    await visit.waitForFunction(() => localStorage.getItem('oc-friends-page')?.includes('"friendsGroup":"rank"'));
  }
  return { worker, popup: popup.page, visit };
}

const registeredSheets = (worker: Worker): Promise<number> =>
  worker.evaluate(async () => {
    const { scripting } = (globalThis as unknown as { chrome: WorkerChrome }).chrome;
    return (await scripting.getRegisteredContentScripts({})).length;
  });

/** Pauses Overclock as a person does: a visit in the look `theme`, then the button in the popup. */
async function pauseOverclock(context: BrowserContext, theme: string): Promise<void> {
  const { worker, popup, visit } = await visitInLook(context, theme);
  await popup.getByRole('button', { name: 'Pause Overclock', exact: true }).click();
  await popup.getByRole('button', { name: /^Pause Overclock until/ }).click();
  await popup.getByText('Overclock is paused').waitFor();
  if ((await visit.evaluate(() => localStorage.getItem('oc-paused'))) !== '1')
    throw new Error('the pause did not reach the open tab');
  // No page shows this: the rules of a look match nothing without its attributes, but the browser still loads them.
  if ((await registeredSheets(worker)) > 0)
    throw new Error('Overclock is paused, but its look is still registered for every page');
  await Promise.all([popup.close(), visit.close()]);
  expectPaused(context);
}

/** Stores a flags file as if the service worker had just fetched it, and waits until the open tab knows it. */
async function switchOffByFlags(
  context: BrowserContext,
  { off, theme }: NonNullable<LaunchOptions['flags']>,
): Promise<void> {
  const { worker, popup, visit } = await visitInLook(context, theme);
  await worker.evaluate(
    (names) =>
      (globalThis as unknown as { chrome: { storage: { local: LocalArea } } }).chrome.storage.local.set({
        remoteFlags: { askedAt: Date.now(), file: { notice: '', rules: [{ off: names, upTo: null }] } },
      }),
    [...off],
  );
  await visit.waitForFunction((copy) => localStorage.getItem('oc-flags') === copy, off.join(' '));
  if (['skin', 'all'].some((name) => off.includes(name)) && (await registeredSheets(worker)) > 0)
    throw new Error('a flag switched the look off, but it is still registered for every page');
  await Promise.all([popup.close(), visit.close()]);
  if (off.includes('all')) expectPaused(context);
}

/**
 * Opens the extension popup of the loaded build as a page, 360 px wide, with the system in `system` mode. The
 * saved theme of this throwaway profile becomes `theme` first: `classic`, `auto` (Match system) or a theme id.
 */
export async function openPopup(context: BrowserContext, theme: string, system: 'light' | 'dark'): Promise<PageLoad> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  await worker.evaluate(
    `chrome.storage.sync.get('settings').then((stored) =>
      chrome.storage.sync.set({ settings: { ...stored.settings, theme: ${JSON.stringify(theme)} } }))`,
  );
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: system });
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
  });
  page.on('pageerror', (error) => pageErrors.push(error.message.slice(0, 300)));
  await page.goto(`chrome-extension://${id}/popup.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('oc-popup-loading'));
  await page.waitForTimeout(200);
  return { page, consoleErrors, pageErrors };
}
