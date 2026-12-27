import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { type Page } from 'playwright';

import { themesOfKind } from '../../src/themes/themes';
import { auditSweep } from './audit';
import { checkBarLight } from './bar-light';
import { checkBarStyle, measureBarPress } from './bar-style';
import {
  buildDir,
  checkLabBuild,
  ensureMirror,
  evaluateFile,
  launchLab,
  type LaunchOptions,
  openLabPage,
  openPopup,
  runAudit,
  screenshot,
} from './browser';
import { withBrowserPairs } from './browser-pool';
import { assertOverclockRan, recordLabBuild, sourceHash } from './build-check';
import { asideRowsCheck } from './checks/aside-rows';
import { barPlaceCheck } from './checks/bar-place';
import { firstPaintAsideCheck } from './checks/first-paint-aside';
import { firstPaintFontsCheck } from './checks/first-paint-fonts';
import { firstPaintStillCheck } from './checks/first-paint-still';
import { friendsPageCheck } from './checks/friends-page';
import { readingColumnCheck } from './checks/reading-column';
import { classicGateSelfTest, classicNativeGate, pausedNativeGate } from './classic-native';
import { compareBuilds, formatSpreads } from './compare';
import { writeContactSheets } from './contact-sheet';
import { debriefShiftCheck, formatDebriefShift } from './debrief-shift';
import { writeDerivedFriends } from './derived-friends';
import { writeDerivedProfiles } from './derived-profiles';
import { writeDerivedRatings } from './derived-ratings';
import { diffSweeps } from './diff';
import { measureForcedLayouts } from './forced-layout';
import { headStillCheck } from './head-still';
import { checkHomeMarks } from './home-mark';
import { measureInteractions } from './interact';
import { layersCheck } from './layers';
import { findLost, LOST_GROUPS } from './lost';
import { writeNewAccounts } from './new-account';
import { offlineCheck } from './offline';
import { LAB_PAGES, resolvePagePath, selectLabPages } from './pages';
import { labOrigin, labPort, readFixtureIndex, REPO_DIR } from './paths';
import { formatTable, measurePage, perfSweep, SWEEP_THEMES } from './perf';
import { PROBE_USAGE, probeCli } from './probe';
import { measureRetained } from './retained';
import { assertNoteShows, saveSampleNote } from './sample-note';
import { profileScript } from './script-profile';
import { measureSelectors, writeSelectorReport } from './selectors';
import { startMirror } from './server';
import { checkUsageCounts } from './usage-check';
import { checkWelcomePage } from './welcome-check';

const USAGE = `usage:
  lab serve
  lab build <name> [--store-logo] [--store-pictures]   (the home marks and the place pictures of the store build)
            [--pictures bundled|bundled-and-saved|download]   (where the picture packs are)
  lab shot --build <name> --path <path> --theme <theme> --out <png> [--viewport 1440x900] [--scale 2] [--full]
           [--clip <selector>] [--do <step>]... [--keep-profile] [--no-extension]
  lab shot --popup --build <name> --theme <theme> --out <png> [--system light|dark] [--scale 2] [--clip <selector>]
           [--do <step>]...
  lab eval --build <name> --path <path> --theme <theme> --file <js> [--quiet] [--keep-profile]
  lab sweep --build <name> --themes classic,overclock-light,overclock-dark,lava --out <dir> [--pages <ids>] [--concurrency 4]
           [--no-extension]
  lab classic-native --build <name> --out <dir> [--pages <ids>] [--concurrency 2] [--control]
           [--user-settings] [--known] [--note] [--throttle <rate>] [--self-test]
           [--paused [--themes <ids>|all]]   (Overclock paused: every page equals Codeforces in every saved theme)
           [--without-skin <theme>]   (the Classic gate with this theme saved and the remote flag skin)
  lab layers --build <name> [--theme classic]   (opens every Overclock layer; exits 1 when the page covers one)
  lab debrief-shift --build <name> --out <dir> [--themes classic,overclock-dark,overclock-light] [--throttle 1,6]
           [--widths 1440,360]
           (exits 1 when the contest debrief moves a Codeforces block after the first paint)
  lab bar-style --build <name> --style <id> [--themes <ids>] [--light spot] [--mark plaque]   (the gate for a top bar style: 1440 to 360 px, Dark and
           Light, every Labels option; exits 1 and names each element that is off with its measured value)
  lab bar-press --build <name> [--style dock] [--theme <theme>] [--delays 600,1200] [--light spot]   (only the presses on
           tabs of that gate, with the milliseconds from the press to the first change and to the mark at rest)
  lab bar-light --build <name> --themes overclock-dark,overclock-light [--light <ids>]   (exits 1 when a light on the
           current tab has a hard or a straight side, at rest or half way through a move, or leaves the bar)
  lab home-mark --build <name> [--themes overclock-dark,overclock-light] [--marks <ids>]   (exits 1 when the first frame of the
           bar does not hold the saved home mark, a mark does not fit at 1440 to 360 px, or the keys of its picker fail)
  lab home-mark --build <name> --out <dir>   (only the pictures: every mark, the short forms, the colours, the picker)
  lab head-still --build <name> [--pages profile,profile-other,profile-low] [--cards standard,compact,player,quiet]
           [--rates 1,6,20] [--runs 10] [--viewport 1440x900]   (exits 1 when anything under the profile card moves)
  lab friends --build <name> [--theme <theme>]   (the Friends page of invented people: exits 1 when a member starts left of its
           group title, a menu row has no mark, the page scrolls sideways at 360 px or a friend moves when data comes late)
  lab audit --build <name> --themes overclock-light,overclock-dark --out <dir> [--pages <ids>] [--concurrency 4]
           [--do <step>]...   (audits the page after the steps, such as with a panel open)
  lab diff <dirA> <dirB> --out <dir>
  lab offline --build <name> [--pages problemset] [--theme <theme>] [--no-extension]
  lab aside --build <name> --theme overclock-light [--pages <ids>] [--runs 10]   (exits 1 when the aside moves after its first frame)
  lab aside-rows --build <name> --themes overclock-dark,overclock-light [--pages home,blog-entry,edu-course] [--out <dir>]   (exits 1 when a row of the aside breaks its grammar)
  lab fonts --build <name> --theme overclock-dark [--pages <ids>]   (exits 1 when a font comes after the first paint)
  lab bar-place --build <name> --theme overclock-dark [--pages <ids>]   (exits 1 when the top bar moves)
  lab still --build <name> --themes overclock-dark,overclock-light [--pages <ids>] [--runs 5] [--problem-id tile|plain]
           [--widths 1440,1024,360]
           [--narrow] [--desk default|<share>]   (exits 1 when a table, aside box, problem tool, problem ID, the title of a
           post or statement, or in Desk the samples or the code box moves)
  lab reading --build <name> --theme overclock-dark [--pages <ids>] [--widths 1920,1440,1337,1120,360]   (exits 1 when
           narrow reading is not one centered column: title, text and foot on one left and one right edge)
  lab errors --build <name> --path <path> [--theme <theme>] [--note] [--paused | --flags <names>]
           [--layout column|desk|bench]   (exits 1 on an uncaught page error, a resize included; --layout is for
           problem pages and fails when the page is not drawn in it)
  lab lost --build <name> [--group ${Object.keys(LOST_GROUPS).join('|')}] [--pages <ids>]   (exits 1 when a
           link, button, tooltip or word of Codeforces has no place with Overclock at 1440 or 390 px and no entry in lost-allowlist.json)
  lab usage --build <name> --out <dir>   (first-run notice and daily ping against a collector on this machine)
  lab welcome --build <name> --out <dir>   (installs the build in fresh profiles and walks through the page that opens)
  lab derive-profiles   (adds an unrated profile, one with no organization or city, a newcomer and the accounts of this week, from saved profiles)
  lab derive-friends   (adds friends lists of 0 to 500 invented people, from the saved friends page)
  lab derive-ratings   (adds a chosen country and a chosen organization page, from the saved ratings page)
  lab perf --build <name> --path <path> [--theme <theme>] [--runs 5] [--idle <ms>] [--no-extension]
  lab perf --selectors --build <name> --path <path> --theme <theme> --out <dir> [--label <name>] [--top 60]
  lab perf-sweep --build <name> --out <dir> [--runs 3] [--idle 3000] [--themes classic,dark,tokyo-night]
  lab script-profile --build <name> --path <path> [--theme <theme>] [--runs 3]   (build with OC_LAB_SOURCEMAP=1)
           [--pages <ids>] [--concurrency 2]
  lab compare --builds <a,b> --path <path> [--theme <theme>] [--runs 7]   (load counters, builds in turns;
           a build can be none, the page without one, or <name>:paused)
  lab interact --builds <a[,b]> --path <path> [--theme <theme>] [--runs 5] --do <step>...
           (real input; steps: wait:<selector or ms> click:<selector> type:<text> press:<key> wheel:<selector>
           hover:<selector> glide:<selector> drag:<selector>:<px>; --saved saves the theme instead of pinning it, for
           steps that change the look)
  lab retained --builds <a[,b]> --path <path> [--theme <theme>] [--rounds 30] --do <step>...
           (repeats the steps and exits 1 when the tab holds more DOM nodes, listeners or heap after every round)
  lab forced-layout --builds <a[,b]> --path <path> [--theme <theme>] [--runs 5] [--resize <width>]
           (build with OC_LAB_SOURCEMAP=1)
${PROBE_USAGE}
steps for --do: wait:<selector or ms> hover:<selector> focus:<selector> click:<selector> press:<key>
                type:<text> eval:<js file> shot:<png>`;

const OPTIONS = {
  build: { type: 'string' },
  path: { type: 'string', default: '/' },
  theme: { type: 'string', default: 'classic' },
  themes: { type: 'string', default: 'classic,overclock-light,overclock-dark,lava' },
  out: { type: 'string' },
  file: { type: 'string' },
  viewport: { type: 'string', default: '1440x900' },
  scale: { type: 'string', default: '1' },
  full: { type: 'boolean', default: false },
  clip: { type: 'string' },
  do: { type: 'string', multiple: true },
  pages: { type: 'string' },
  concurrency: { type: 'string', default: '4' },
  'keep-profile': { type: 'boolean', default: false },
  runs: { type: 'string' },
  rounds: { type: 'string', default: '30' },
  saved: { type: 'boolean', default: false },
  idle: { type: 'string' },
  'no-extension': { type: 'boolean', default: false },
  selectors: { type: 'boolean', default: false },
  top: { type: 'string', default: '60' },
  label: { type: 'string' },
  popup: { type: 'boolean', default: false },
  control: { type: 'boolean', default: false },
  paused: { type: 'boolean', default: false },
  'without-skin': { type: 'string' },
  flags: { type: 'string' },
  'user-settings': { type: 'boolean', default: false },
  known: { type: 'boolean', default: false },
  note: { type: 'boolean', default: false },
  narrow: { type: 'boolean', default: false },
  'store-logo': { type: 'boolean', default: false },
  'store-pictures': { type: 'boolean', default: false },
  pictures: { type: 'string' },
  style: { type: 'string' },
  delays: { type: 'string', default: '600' },
  light: { type: 'string' },
  mark: { type: 'string' },
  marks: { type: 'string' },
  throttle: { type: 'string', default: '1' },
  'self-test': { type: 'boolean', default: false },
  widths: { type: 'string', default: '1440,360' },
  quiet: { type: 'boolean', default: false },
  system: { type: 'string', default: 'light' },
  builds: { type: 'string' },
  resize: { type: 'string' },
  'problem-id': { type: 'string' },
  desk: { type: 'string' },
  group: { type: 'string' },
  layout: { type: 'string' },
  cards: { type: 'string', default: 'standard' },
  rates: { type: 'string', default: '1,6,20' },
} as const;

function print(result: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`--${name} is required\n${USAGE}`);
  return value;
}

function parseViewport(value: string): { width: number; height: number } {
  const [width, height] = value.split('x').map(Number);
  if (!width || !height) throw new Error(`bad --viewport ${value}`);
  return { width, height };
}

async function runSteps(
  page: Page,
  steps: readonly string[],
  shot: (file: string) => Promise<void>,
): Promise<string[]> {
  const shots: string[] = [];
  for (const step of steps) {
    const colon = step.indexOf(':');
    const kind = colon < 0 ? step : step.slice(0, colon);
    const arg = colon < 0 ? '' : step.slice(colon + 1);
    switch (kind) {
      case 'wait':
        if (/^\d+$/.test(arg)) await page.waitForTimeout(Number(arg));
        else await page.locator(arg).first().waitFor({ timeout: 15_000 });
        break;
      case 'hover':
        await page.locator(arg).first().hover();
        break;
      case 'focus':
        await page.locator(arg).first().focus();
        break;
      case 'click':
        await page.locator(arg).first().click();
        break;
      case 'press':
        await page.keyboard.press(arg);
        break;
      case 'type':
        await page.keyboard.type(arg);
        break;
      case 'eval':
        await evaluateFile(page, readFileSync(arg, 'utf8'));
        break;
      case 'shot':
        await shot(resolve(arg));
        shots.push(resolve(arg));
        break;
      default:
        throw new Error(`unknown step ${step}`);
    }
  }
  // A step may have opened another page.
  if (steps.length > 0) await assertOverclockRan(page);
  return shots;
}

function launchOptions(values: {
  build?: string;
  viewport: string;
  scale: string;
  'keep-profile': boolean;
  'no-extension'?: boolean;
  paused?: boolean;
  flags?: string;
  theme?: string;
}) {
  return {
    build: required(values.build, 'build'),
    viewport: parseViewport(values.viewport),
    scale: Number(values.scale),
    keepProfile: values['keep-profile'],
    extension: !values['no-extension'],
    pausedTheme: values.paused ? values.theme : undefined,
    flags: values.flags && values.theme ? { off: values.flags.split(','), theme: values.theme } : undefined,
  } satisfies LaunchOptions;
}

async function shotCommand(values: ReturnType<typeof parse>['values']): Promise<Record<string, unknown>> {
  const out = resolve(required(values.out, 'out'));
  await ensureMirror();
  const viewport = values.popup && !process.argv.includes('--viewport') ? '360x600' : values.viewport;
  const lab = await launchLab(launchOptions({ ...values, viewport }));
  try {
    const load = values.popup
      ? await openPopup(lab.context, values.theme, values.system === 'dark' ? 'dark' : 'light')
      : await openLabPage(lab.context, values.path, values.theme);
    const options = { full: values.full, ...(values.clip ? { clip: values.clip } : {}) };
    const save = async (file: string): Promise<void> => {
      mkdirSync(dirname(file), { recursive: true });
      await screenshot(load.page, file, options);
    };
    const extra = await runSteps(load.page, values.do ?? [], save);
    await save(out);
    return {
      ok: true,
      out,
      shots: extra,
      url: load.page.url(),
      htmlClass: await load.page.evaluate(() => document.documentElement.className),
      consoleErrors: load.consoleErrors,
      pageErrors: load.pageErrors,
    };
  } finally {
    await lab.close();
  }
}

/** Uncaught page errors after load and after one real window resize, so the site's own resize handlers run. */
/**
 * Records, inside the page, the state of the native rating graph placeholder and its ancestors when an uncaught error
 * fires, and the size of the window at each resize, so a flot "Invalid dimensions" throw can be explained.
 */
const PLOT_ERROR_PROBE = `(() => {
  const probe = { resizes: [], errors: [] };
  window.__ocPlotProbe = probe;
  const describe = (node) => {
    const style = getComputedStyle(node);
    return {
      node: node.tagName.toLowerCase() + (node.id ? '#' + node.id : '') + (node.className && typeof node.className === 'string' ? '.' + node.className.trim().split(/\\s+/).join('.') : ''),
      isConnected: node.isConnected,
      inlineStyle: node.getAttribute('style'),
      offsetWidth: node.offsetWidth,
      offsetHeight: node.offsetHeight,
      display: style.display,
      width: style.width,
      visibility: style.visibility,
      position: style.position,
      contentVisibility: style.contentVisibility,
      containerType: style.containerType,
    };
  };
  const state = () => {
    const placeholder = document.querySelector('#usersRatingGraphPlaceholder');
    const chain = [];
    for (let node = placeholder; node && node !== document.documentElement; node = node.parentElement) chain.push(describe(node));
    return {
      t: Math.round(performance.now()),
      innerWidth,
      innerHeight,
      visibilityState: document.visibilityState,
      jqueryWidth: placeholder && window.jQuery ? window.jQuery(placeholder).width() : null,
      chain,
    };
  };
  window.addEventListener('resize', () => probe.resizes.push({ t: Math.round(performance.now()), w: innerWidth, h: innerHeight }), true);
  window.addEventListener('error', (event) => probe.errors.push({ message: String(event.message).slice(0, 160), state: state() }));
})()`;

async function pageErrorsAfterResize(values: ReturnType<typeof parse>['values']) {
  const { layout } = values;
  if (layout && !['column', 'desk', 'bench'].includes(layout)) throw new Error(`bad --layout ${layout}\n${USAGE}`);
  if (layout && values.path.includes('#'))
    throw new Error('--layout pins the layout in the hash of --path; drop yours');
  const path = layout ? `${values.path}#oc-layout=${layout}` : values.path;
  await ensureMirror();
  const lab = await launchLab(launchOptions(values));
  try {
    if (values.note) await saveSampleNote(lab.context, values.path);
    const load = await openLabPage(lab.context, path, values.theme, async (page) => {
      await page.addInitScript(PLOT_ERROR_PROBE);
    });
    if (values.note) await assertNoteShows(load.page);
    if (layout) {
      const drawn = await load.page.evaluate(() => document.documentElement.dataset.ocProblemLayout ?? 'column');
      if (drawn !== layout)
        throw new Error(
          `the page is drawn in ${drawn}, not ${layout}: Desk and Bench need a problem page and 1120 px or more`,
        );
    }
    const size = parseViewport(values.viewport);
    const started = Date.now();
    // A full-page capture resizes the viewport to the document height and back; Codeforces resizes its plot on each.
    for (const at of [1000, 3000, 12_000]) {
      await load.page.waitForTimeout(Math.max(0, at - (Date.now() - started)));
      await load.page.setViewportSize({ width: size.width - 200, height: size.height });
      await load.page.waitForTimeout(300);
      await load.page.setViewportSize(size);
      await load.page.waitForTimeout(300);
      const documentHeight = await load.page.evaluate(() => document.documentElement.scrollHeight);
      await load.page.setViewportSize({ width: size.width, height: documentHeight });
      await load.page.waitForTimeout(300);
      await load.page.setViewportSize(size);
      await load.page.waitForTimeout(300);
      await load.page.screenshot({ fullPage: true });
      await load.page.waitForTimeout(300);
    }
    const probe: unknown = await load.page.evaluate('window.__ocPlotProbe');
    return {
      ok: load.pageErrors.length === 0,
      path: values.path,
      theme: values.theme,
      ...(layout && { layout }),
      pageErrors: load.pageErrors,
      probe,
    };
  } finally {
    await lab.close();
  }
}

async function evalCommand(values: ReturnType<typeof parse>['values']): Promise<Record<string, unknown>> {
  const source = readFileSync(required(values.file, 'file'), 'utf8');
  await ensureMirror();
  const lab = await launchLab(launchOptions(values));
  try {
    const load = await openLabPage(lab.context, values.path, values.theme, undefined, {
      wait: values.quiet ? 'quiet' : 'settled',
    });
    await runSteps(load.page, values.do ?? [], () => Promise.resolve());
    return { ok: true, result: await evaluateFile(load.page, source), consoleErrors: load.consoleErrors };
  } finally {
    await lab.close();
  }
}

interface SweepEntry {
  page: string;
  path: string;
  theme: string;
  file: string | null;
  ms: number;
  audit: number | null;
  consoleErrors: string[];
  pageErrors: string[];
  error?: string;
}

async function sweepCommand(values: ReturnType<typeof parse>['values']): Promise<Record<string, unknown>> {
  const out = resolve(required(values.out, 'out'));
  const themes = values.themes.split(',').filter(Boolean);
  const vars = readFixtureIndex().vars;
  const pages = selectLabPages(values.pages?.split(','));
  const tasks = pages.flatMap((page) => themes.map((theme) => ({ page, theme })));
  const started = Date.now();
  await ensureMirror();
  const entries: SweepEntry[] = [];
  const worker = async (): Promise<void> => {
    const lab = await launchLab({ ...launchOptions(values), scale: 1, viewport: { width: 1440, height: 900 } });
    try {
      for (let task = tasks.shift(); task; task = tasks.shift()) {
        const path = resolvePagePath(task.page, vars);
        const file = join(task.theme, `${task.page.id}.png`);
        const begin = Date.now();
        const entry: SweepEntry = {
          page: task.page.id,
          path,
          theme: task.theme,
          file,
          ms: 0,
          audit: null,
          consoleErrors: [],
          pageErrors: [],
        };
        try {
          mkdirSync(join(out, task.theme), { recursive: true });
          const load = await openLabPage(lab.context, path, task.theme);
          Object.assign(entry, { consoleErrors: load.consoleErrors, pageErrors: load.pageErrors });
          await screenshot(load.page, join(out, file), { full: true });
          if (!values['no-extension']) entry.audit = await runAudit(load.page);
          await load.page.close();
        } catch (error) {
          entry.file = null;
          entry.error = String(error).slice(0, 300);
        }
        entry.ms = Date.now() - begin;
        entries.push(entry);
      }
    } finally {
      await lab.close();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Number(values.concurrency)) }, worker));
  const order = (entry: SweepEntry): number => pages.findIndex((page) => page.id === entry.page);
  entries.sort((a, b) => order(a) - order(b) || themes.indexOf(a.theme) - themes.indexOf(b.theme));
  writeFileSync(join(out, 'index.json'), JSON.stringify({ build: values.build, themes, entries }, null, 2));
  const sheets = await writeContactSheets(out, themes, entries, LAB_PAGES);
  const failed = Object.fromEntries(
    entries.filter((entry) => !entry.file).map((entry) => [`${entry.page}/${entry.theme}`, entry.error]),
  );
  return {
    ok: Object.keys(failed).length === 0,
    out,
    shots: entries.length,
    failed,
    sheets,
    seconds: (Date.now() - started) / 1000,
  };
}

function parse(argv: string[]) {
  return parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
}

async function main(): Promise<void> {
  if (process.argv[2] === 'probe') return probeCli(process.argv.slice(3), print);
  const { values, positionals } = parse(process.argv.slice(2));
  const [command, ...rest] = positionals;
  if (!values['no-extension'] && !values.control)
    for (const name of [values.build, ...(values.builds?.split(',') ?? [])])
      if (name && name !== 'none') checkLabBuild(name.replace(/:paused$/, ''));
  switch (command) {
    case 'serve': {
      await startMirror();
      print({ ok: true, url: labOrigin(), pid: process.pid });
      return;
    }
    case 'build': {
      const name = required(rest[0], 'name (positional)');
      const started = Date.now();
      const source = sourceHash();
      const result = spawnSync('pnpm', ['exec', 'wxt', 'build', '--mode', 'development'], {
        cwd: REPO_DIR,
        env: {
          ...process.env,
          OC_LAB: '1',
          ...(values['store-logo'] ? { OC_LAB_STORE_LOGO: '1' } : {}),
          ...(values['store-pictures'] ? { OC_LAB_STORE_PICTURES: '1' } : {}),
          ...(values.pictures ? { OC_PICTURES_PLACES: values.pictures, OC_PICTURES_LOGOS: values.pictures } : {}),
          OC_OUT_DIR: join('.output', 'lab', name),
        },
        encoding: 'utf8',
      });
      if (result.status !== 0) throw new Error(`wxt build failed\n${result.stdout}${result.stderr}`);
      recordLabBuild(buildDir(name), source);
      print({ ok: true, build: name, dir: buildDir(name), port: labPort(), seconds: (Date.now() - started) / 1000 });
      return;
    }
    case 'shot':
      print(await shotCommand(values));
      return;
    case 'eval':
      print(await evalCommand(values));
      return;
    case 'sweep': {
      const result = await sweepCommand(values);
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'audit': {
      const result = await auditSweep({
        launch: launchOptions(values),
        out: resolve(required(values.out, 'out')),
        themes: values.themes.split(',').filter(Boolean),
        pages: values.pages?.split(','),
        concurrency: Number(values.concurrency),
        prepare: (page) => runSteps(page, values.do ?? [], () => Promise.resolve()),
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'perf': {
      if (values.selectors) {
        const report = await measureSelectors({
          launch: launchOptions(values),
          path: values.path,
          theme: values.theme,
          top: Number(values.top),
        });
        const label =
          values.label ?? `${values.path.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home'}-${values.theme}`;
        const out = resolve(required(values.out, 'out'));
        process.stderr.write(`${writeSelectorReport(out, label, report)}\n`);
        print({
          ok: true,
          out: join(out, `selectors-${label}.txt`),
          elements: report.elements,
          recalcCount: report.recalc.count,
          overclockSelectorMs: report.overclockSelectorMs,
        });
        return;
      }
      const summary = await measurePage({
        launch: { ...launchOptions(values), extension: !values['no-extension'] },
        path: values.path,
        theme: values.theme,
        runs: Number(values.runs ?? 5),
        idleMs: Number(values.idle ?? 0),
      });
      process.stderr.write(`${formatTable([{ label: values.path, summary }])}\n`);
      print({ ok: true, ...summary });
      return;
    }
    case 'script-profile': {
      print({
        ok: true,
        ...(await profileScript({
          launch: launchOptions(values),
          path: values.path,
          theme: values.theme,
          runs: Number(values.runs ?? 3),
        })),
      });
      return;
    }
    case 'compare':
    case 'interact':
    case 'forced-layout': {
      const builds = values.builds?.split(',').filter(Boolean) ?? [required(values.build, 'builds')];
      const common = {
        launch: launchOptions({ ...values, build: builds[0] }),
        builds,
        path: values.path,
        theme: values.theme,
      };
      const spreads =
        command === 'compare'
          ? await compareBuilds({ ...common, runs: Number(values.runs ?? 7) })
          : command === 'interact'
            ? await measureInteractions({
                ...common,
                runs: Number(values.runs ?? 5),
                steps: values.do ?? [],
                isSaved: values.saved,
              })
            : await measureForcedLayouts({
                ...common,
                runs: Number(values.runs ?? 5),
                ...(values.resize ? { resizeTo: Number(values.resize) } : {}),
              });
      process.stderr.write(`${formatSpreads(spreads)}\n`);
      print({ ok: true, command, path: values.path, theme: values.theme, builds: spreads });
      return;
    }
    case 'retained': {
      const result = await measureRetained({
        launch: launchOptions({ ...values, build: values.builds?.split(',')[0] ?? values.build }),
        builds: values.builds?.split(',').filter(Boolean) ?? [required(values.build, 'builds')],
        path: values.path,
        theme: values.theme,
        rounds: Number(values.rounds),
        steps: values.do ?? [],
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'perf-sweep': {
      const result = await perfSweep({
        launch: launchOptions(values),
        out: resolve(required(values.out, 'out')),
        runs: Number(values.runs ?? 3),
        idleMs: Number(values.idle ?? 3000),
        concurrency: process.argv.includes('--concurrency') ? Number(values.concurrency) : 2,
        pages: values.pages?.split(','),
        themes: process.argv.includes('--themes') ? values.themes.split(',') : SWEEP_THEMES,
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'classic-native': {
      const gate = {
        launch: { ...launchOptions(values), scale: 1, viewport: { width: 1440, height: 900 } },
        out: resolve(required(values.out, 'out')),
        pages: values.pages?.split(','),
        control: values.control,
        userSettings: values['user-settings'],
        known: values.known,
        note: values.note,
        withoutSkin: values['without-skin'],
      };
      const workers = Number(process.argv.includes('--concurrency') ? values.concurrency : 2);
      const result = await withBrowserPairs(values['self-test'] ? 1 : workers, async (concurrency) => {
        if (values['self-test']) return classicGateSelfTest(gate);
        if (values.paused) {
          const all = [...themesOfKind('light'), ...themesOfKind('dark')].map(({ id }) => id);
          const some = process.argv.includes('--themes') ? values.themes : 'classic,overclock-light,overclock-dark';
          const themes = some === 'all' ? ['classic', ...all] : some.split(',');
          return pausedNativeGate({ ...gate, concurrency, throttle: Number(values.throttle) }, themes);
        }
        // The rows are in summary.json.
        return {
          ...(await classicNativeGate({ ...gate, concurrency, throttle: Number(values.throttle) })),
          rows: undefined,
        };
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'lost': {
      const groups = values.group ? [values.group] : Object.keys(LOST_GROUPS);
      const pages = values.pages?.split(',') ?? groups.flatMap((group) => LOST_GROUPS[group] ?? []);
      if (pages.length === 0) throw new Error(`--group is one of ${Object.keys(LOST_GROUPS).join(', ')}`);
      const theme = process.argv.includes('--theme') ? values.theme : 'overclock-dark';
      const result = await withBrowserPairs(1, () => findLost({ launch: launchOptions(values), theme, pages }));
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'friends': {
      const result = await friendsPageCheck({ launch: launchOptions(values), theme: values.theme });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'layers': {
      const result = await layersCheck({ launch: launchOptions(values), theme: values.theme });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'debrief-shift': {
      const result = await debriefShiftCheck({
        launch: launchOptions(values),
        out: resolve(required(values.out, 'out')),
        themes: process.argv.includes('--themes')
          ? values.themes.split(',').filter(Boolean)
          : ['classic', 'overclock-dark', 'overclock-light'],
        throttles: values.throttle.split(',').map(Number),
        widths: values.widths.split(',').map(Number),
      });
      process.stderr.write(`${formatDebriefShift(result.results)}\n`);
      print({ ok: result.ok, visits: result.results.length, out: resolve(required(values.out, 'out')) });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'bar-style': {
      const result = await checkBarStyle({
        build: required(values.build, 'build'),
        style: required(values.style, 'style'),
        ...(values.light ? { light: values.light } : {}),
        ...(values.mark ? { mark: values.mark } : {}),
        ...(process.argv.includes('--themes') ? { themes: values.themes.split(',').filter(Boolean) } : {}),
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'bar-light': {
      const result = await checkBarLight(
        required(values.build, 'build'),
        process.argv.includes('--themes') ? values.themes.split(',') : ['overclock-dark', 'overclock-light'],
        values.light?.split(','),
      );
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'home-mark': {
      const result = await checkHomeMarks({
        build: required(values.build, 'build'),
        themes: process.argv.includes('--themes') ? values.themes.split(',') : ['overclock-dark', 'overclock-light'],
        ...(values.marks && { marks: values.marks.split(',') }),
        ...(values.out && { out: resolve(values.out) }),
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'bar-press': {
      const reports = await measureBarPress(
        required(values.build, 'build'),
        values.style ?? 'dock',
        process.argv.includes('--theme') ? values.theme : 'overclock-dark',
        values.delays.split(',').map(Number),
        values.light ?? 'spot',
      );
      print({ ok: reports.every(({ ok }) => ok), reports });
      if (!reports.every(({ ok }) => ok)) process.exitCode = 1;
      return;
    }
    case 'head-still': {
      const result = await headStillCheck({
        launch: launchOptions(values),
        theme: values.theme === 'classic' ? 'overclock-dark' : values.theme,
        pages: (values.pages ?? 'profile,profile-other,profile-low').split(','),
        cards: values.cards.split(','),
        rates: values.rates.split(',').map(Number),
        loads: Number(values.runs ?? 10),
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'offline': {
      const result = await offlineCheck({
        launch: launchOptions(values),
        pages: values.pages?.split(','),
        theme: values.theme,
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'aside': {
      const result = await firstPaintAsideCheck({
        build: required(values.build, 'build'),
        theme: values.theme,
        pages: values.pages?.split(','),
        runs: Number(values.runs ?? 10),
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'aside-rows': {
      const result = await asideRowsCheck({
        launch: launchOptions(values),
        themes: values.themes.split(','),
        pages: (values.pages ?? 'home,blog-entry,edu-course').split(','),
        out: values.out && resolve(values.out),
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'fonts': {
      const result = await firstPaintFontsCheck({
        launch: launchOptions(values),
        pages: values.pages?.split(','),
        theme: values.theme,
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'bar-place': {
      const result = await barPlaceCheck({
        launch: launchOptions(values),
        pages: values.pages?.split(','),
        theme: values.theme,
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'still': {
      const result = await firstPaintStillCheck({
        launch: launchOptions(values),
        pages: values.pages?.split(','),
        themes: values.themes.split(','),
        ...(values.runs && { runs: Number(values.runs) }),
        ...(process.argv.includes('--widths') && { widths: values.widths.split(',').map(Number) }),
        ...(values['problem-id'] && { problemId: values['problem-id'] === 'plain' ? 'plain' : 'tile' }),
        isNarrow: values.narrow,
        ...(values.desk && { deskSamples: values.desk === 'default' ? null : Number(values.desk) }),
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'reading': {
      const result = await readingColumnCheck({
        launch: launchOptions(values),
        theme: values.theme,
        pages: values.pages?.split(','),
        widths: process.argv.includes('--widths') ? values.widths.split(',').map(Number) : undefined,
      });
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'usage': {
      const result = await checkUsageCounts({
        build: required(values.build, 'build'),
        out: resolve(required(values.out, 'out')),
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'welcome': {
      const result = await checkWelcomePage({
        build: required(values.build, 'build'),
        out: resolve(required(values.out, 'out')),
      });
      print({ ...result });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'derive-profiles': {
      print({ ok: true, pages: [...writeDerivedProfiles(), ...writeNewAccounts()] });
      return;
    }
    case 'derive-friends': {
      print({ ok: true, pages: writeDerivedFriends() });
      return;
    }
    case 'derive-ratings': {
      print({ ok: true, pages: writeDerivedRatings() });
      return;
    }
    case 'errors': {
      const result = await pageErrorsAfterResize(values);
      print(result);
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'diff': {
      const [dirA, dirB] = rest;
      print(await diffSweeps(required(dirA, 'dirA'), required(dirB, 'dirB'), resolve(required(values.out, 'out'))));
      return;
    }
    default:
      throw new Error(USAGE);
  }
}

main().catch((error: unknown) => {
  print({ ok: false, error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
