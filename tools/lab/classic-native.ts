import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import pixelmatch from 'pixelmatch';
import { type Page } from 'playwright';
import { PNG } from 'pngjs';

import { checkLabBuild, ensureMirror, launchLab, type LaunchOptions, openLabPage, screenshot } from './browser';
import { type BoxChange, CLASSIC_STAND_INS, collectNativeBoxes, compareNativeBoxes } from './classic-boxes';
import {
  type Box,
  maskBoxes,
  OWN_VIEWS,
  type OwnView,
  type PageState,
  pageStateFaults,
  readPageState,
  readTraces,
  type ViewRow,
  WATCH_TRACES,
} from './classic-views';
import { resolvePagePath, selectLabPages } from './pages';
import { labPort, readFixtureIndex } from './paths';
import { assertNoteShows, saveSampleNote } from './sample-note';
import { SETTLE_LIMIT_MS, watchPage } from './settle';

/**
 * Markers of native blocks that a default-on setting changes on purpose in Classic, each with the reason. With
 * `known`, the gate removes these markers on the Classic side, so the other differences become visible.
 */
export const KNOWN_CLASSIC_CHANGES: Readonly<Record<string, string>> = {};

/** A frame that shows another site, with its box on the page. Its content is never compared. */
interface ForeignFrame {
  readonly src: string;
  readonly box: string;
}

/** What the page tells about itself after `prepareForCompare`. */
interface PreparedPage {
  /** Selectors of native elements that an Overclock element stands in for on this page. */
  readonly standIns: string[];
  readonly frames: ForeignFrame[];
}

export interface ClassicNativeRow {
  readonly page: string;
  readonly path: string;
  readonly equal: boolean;
  readonly changedPixels: number;
  readonly size: { native: string; classic: string };
  /** Full document height in CSS px. The captures stop at `FULL_PAGE_CAP`, so a change lower down shows only here. */
  readonly documentHeight: { native: number; classic: number };
  /** Bounding box of the changed pixels, `x,y wxh`, in page coordinates. */
  readonly changedBox: string | null;
  /** Elements at the centre of the changed box, without and with Overclock. */
  readonly at: { native: string; classic: string } | null;
  readonly frames: { native: ForeignFrame[]; classic: ForeignFrame[] };
  /** Full document height in Classic with Overclock's elements in place. */
  readonly shownHeight: number;
  /** Overclock's own elements on the page, hidden for the captures and shown for the box check. */
  readonly ownElements: number;
  /** Codeforces elements whose size, line count, text or decoration Overclock's own elements change. */
  readonly boxes: { readonly compared: number; readonly changes: BoxChange[] };
  /** Whether the page scrolls and answers, with every view of Overclock closed. */
  readonly state: { native: PageState; classic: PageState } | null;
  /** Overclock's own views that open over this page. */
  readonly views: readonly ViewRow[];
  /** With Overclock paused: every sign of it on the page, from the first moment on. */
  readonly traces: readonly string[];
  readonly error?: string;
}

/** The page's record of Overclock's elements, kept on `window` between the steps of the gate. */
interface OwnElements {
  hidden: boolean;
  /** Each element Overclock created, with its inline `display` before the gate hid it. */
  readonly display: Map<HTMLElement | SVGElement, [value: string, priority: string]>;
}

type GateWindow = Window & { ocLabOwn?: OwnElements };

/**
 * Script for the page, to run before its own scripts. The site's countdowns subtract the time since the load from the saved text, so
 * two loads of one page would show different seconds, and a line can change its width or a contest start in between.
 * Only `Date` stands still: timers and `performance.now()` go on, since the site and the settle wait need them. It is
 * text because tsx wraps named functions in a helper that the page does not have.
 */
export function frozenDateScript(instant: number): string {
  return `globalThis.Date = new Proxy(Date, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length > 0 ? args : [${String(instant)}], newTarget),
    apply: (target) => new target(${String(instant)}).toString(),
    get: (target, key) => (key === 'now' ? () => ${String(instant)} : Reflect.get(target, key)),
  });`;
}

/**
 * Runs in the page. Masks what cannot be equal between two loads: the content of frames from
 * other sites (their box stays and is compared), and the sliding highlight of Codeforces' tab rows (`li.backLava`),
 * which jQuery animates on load and on hover. With `hideOwn`, hides every element Overclock creates: class `oc`,
 * or an id or class starting with `oc-` on an element that carries no Codeforces class or id of its own. An observer
 * hides the ones Overclock adds later too, before the browser draws them, so a slow answer changes nothing.
 */
function prepareForCompare([hideOwn, undoMarkers, standIns]: [boolean, string[], [string, string][]]): PreparedPage {
  for (const marker of undoMarkers)
    for (const node of document.querySelectorAll(`[${marker}]`)) node.removeAttribute(marker);
  const style = document.createElement('style');
  style.textContent = [
    'li.backLava, [data-lab-mask], [data-lab-stand-in], [data-lab-stand-in] * { visibility: hidden !important; }',
    '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }',
  ].join('\n');
  document.head.append(style);
  const found: string[] = [];
  for (const [native, stand] of standIns) {
    const nodes = document.querySelectorAll(stand);
    for (const node of nodes) node.setAttribute('data-lab-stand-in', native.replace(/\W.*/, ''));
    if (nodes.length > 0) found.push(native);
  }
  if (hideOwn) {
    const own: OwnElements = { hidden: true, display: new Map() };
    (window as GateWindow).ocLabOwn = own;
    const observer = new MutationObserver((records) => {
      const roots = records.length > 0 ? records.map((record) => record.target) : [document.body];
      for (const root of new Set(roots)) {
        if (!(root instanceof Element)) continue;
        for (const node of [root, ...root.querySelectorAll('*')]) {
          if (!(node instanceof HTMLElement || node instanceof SVGElement)) continue;
          if (node === document.body || node.closest('[data-lab-own], [data-lab-stand-in]')) continue;
          const id = node.getAttribute('id') ?? '';
          const classes = [...node.classList];
          const marks = classes.filter((name) => name === 'oc' || name.startsWith('oc-'));
          const created =
            classes.includes('oc') ||
            id.startsWith('oc-') ||
            (marks.length > 0 && marks.length === classes.length && id === '');
          if (!created) continue;
          own.display.set(node, [node.style.getPropertyValue('display'), node.style.getPropertyPriority('display')]);
          node.setAttribute('data-lab-own', '');
          // Inline and important, so it beats Overclock's own `!important` display rules.
          if (own.hidden) node.style.setProperty('display', 'none', 'important');
        }
      }
    });
    const everything = { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'id'] };
    observer.observe(document.body, everything);
    // The first pass over the page uses the same rule as the later ones: a changed attribute on the body starts it.
    document.body.classList.toggle('lab-first-pass');
    document.body.classList.toggle('lab-first-pass');
  }
  const frames: ForeignFrame[] = [];
  for (const frame of document.querySelectorAll('iframe')) {
    const src = frame.getAttribute('src') ?? '';
    if (!src || new URL(src, location.href).origin === location.origin) continue;
    frame.setAttribute('data-lab-mask', '');
    const box = frame.getBoundingClientRect();
    frames.push({
      src: new URL(src, location.href).host,
      box: `${String(Math.round(box.x))},${String(Math.round(box.y + scrollY))} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`,
    });
  }
  return { standIns: found, frames };
}

/** Runs in the page: puts Overclock's elements back in place and returns how many there are. */
function showOwnElements(): number {
  const own = (window as GateWindow).ocLabOwn;
  if (!own) return 0;
  own.hidden = false;
  for (const [node, [value, priority]] of own.display) {
    if (value) node.style.setProperty('display', value, priority);
    else node.style.removeProperty('display');
  }
  return own.display.size;
}

/** Runs in the page: hides Overclock's elements again, the ones added since included. */
function hideOwnElements(): void {
  const own = (window as GateWindow).ocLabOwn;
  if (!own) return;
  own.hidden = true;
  for (const node of own.display.keys()) {
    own.display.set(node, [node.style.getPropertyValue('display'), node.style.getPropertyPriority('display')]);
    node.style.setProperty('display', 'none', 'important');
  }
}

/** Runs in the page: a short CSS path of the element at page point (x, y). */
function describeAt([x, y]: [number, number]): string {
  window.scrollTo(0, Math.max(0, y - 200));
  const node = document.elementFromPoint(x, y - scrollY);
  const parts: string[] = [];
  for (let el = node; el && el !== document.body && parts.length < 5; el = el.parentElement) {
    const id = el.id ? `#${el.id}` : '';
    const cls = [...el.classList]
      .slice(0, 2)
      .map((name) => `.${name}`)
      .join('');
    parts.unshift(`${el.tagName.toLowerCase()}${id}${cls}`);
  }
  window.scrollTo(0, 0);
  return parts.join(' > ');
}

/**
 * Runs in the page: repaints a small part of it and leaves the page as it was, as a late focus or a restored draft
 * does. Setting `value` from a script sends no event, so neither the site nor Overclock reacts.
 */
async function repaintFields(): Promise<number> {
  const fields = [...document.querySelectorAll<HTMLInputElement>('input[type="text"], input:not([type])')].filter(
    (field) => field.getClientRects().length > 0,
  );
  const values = fields.map((field) => field.value);
  for (const field of fields) field.value = `${field.value}33A`;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  for (const [index, field] of fields.entries()) field.value = values[index] ?? '';
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return fields.length;
}

/**
 * Runs in the page: takes the whole page out and draws it once new. Codeforces puts some rows on half a pixel, and
 * Chrome rounds their text to one side in the first paint and to the other when a line is repainted alone. The pixels
 * then tell how often a line was painted, not what the page is. After one new drawing they tell only what the page is.
 */
async function drawAnew(): Promise<void> {
  const { style } = document.body;
  const display = [style.getPropertyValue('display'), style.getPropertyPriority('display')] as const;
  const hadStyle = document.body.hasAttribute('style');
  style.setProperty('display', 'none', 'important');
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  if (display[0]) style.setProperty('display', ...display);
  else style.removeProperty('display');
  if (!hadStyle) document.body.removeAttribute('style');
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

/** Runs in the page: repaints every link alone and leaves the page as it was, as a hover or a visited link does. */
async function repaintLinks(): Promise<void> {
  const style = document.createElement('style');
  style.textContent = 'a { will-change: opacity; }';
  document.head.append(style);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  style.remove();
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

/** Moves the mouse away and ends the site's jQuery animations (the sliding highlight of the page tabs). */
async function endAnimations(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await page.evaluate(() => {
    const jq = (
      window as unknown as {
        jQuery?: ((s: string) => { finish?: () => void; stop(clear: boolean, end: boolean): void }) & {
          fx: { off: boolean };
        };
      }
    ).jQuery;
    if (jq) {
      jq.fx.off = true;
      const animated = jq(':animated');
      if (animated.finish) animated.finish();
      else animated.stop(true, true);
    }
  });
}

const CAPTURE_TRIES = 8;

/** A capture of the page, or of its window, taken again until two in a row are equal. Throws when the page never draws the same twice. */
async function stableScreenshot(page: Page, file: string, full = true): Promise<void> {
  let previous: Buffer | null = null;
  for (let attempt = 0; attempt < CAPTURE_TRIES; attempt++) {
    await screenshot(page, file, { full });
    const current = readFileSync(file);
    if (previous?.equals(current)) return;
    previous = current;
    await page.waitForTimeout(300);
  }
  throw new Error(`${page.url()} drew ${String(CAPTURE_TRIES)} different captures in a row (last one: ${file})`);
}

/** Captures the windows of both sides, leaves `masks` out and compares the rest. */
async function compareWindows(
  sides: readonly [Page, Page],
  dir: string,
  name: string,
  masks: readonly Box[] = [],
): Promise<{ compared: number; changed: number }> {
  const files = [join(dir, `${name}-native.png`), join(dir, `${name}-classic.png`)] as const;
  await Promise.all([stableScreenshot(sides[0], files[0], false), stableScreenshot(sides[1], files[1], false)]);
  const images = files.map((file) => PNG.sync.read(readFileSync(file)));
  const compared = maskBoxes(images, masks);
  if (masks.length > 0) for (const [i, image] of images.entries()) writeFileSync(files[i] ?? '', PNG.sync.write(image));
  return { compared, changed: comparePngs(files[0], files[1], join(dir, `${name}-diff.png`)).changed };
}

/** Closes a view as a person does. Throws when it stays. */
async function closeView(page: Page, view: OwnView): Promise<void> {
  await page.keyboard.press('Escape');
  await page.locator(view.selector).waitFor({ state: 'detached', timeout: 15_000 });
}

/**
 * A view that replaces its page: what shows around the open view must be the page as it is without Overclock. Then it
 * closes the view, so all that follows compares the page a person comes back to.
 */
async function checkReplacingView(sides: readonly [Page, Page], view: OwnView, dir: string): Promise<ViewRow> {
  const [, classic] = sides;
  await classic.locator(view.selector).waitFor({ timeout: 15_000 });
  const masks = await classic.evaluate(
    (selector) =>
      [...document.querySelectorAll(`${selector}, .oc, [id^="oc-"]`)]
        .map((node) => node.getBoundingClientRect())
        .map(({ x, y, width, height }) => ({ x, y, width, height })),
    view.selector,
  );
  const { compared, changed } = await compareWindows(sides, dir, 'open', masks);
  await closeView(classic, view);
  return {
    name: view.name,
    comparedOpen: compared,
    changedOpen: changed,
    changedClosed: null,
    faults: changed > 0 ? [`${String(changed)} pixels around the open view differ`] : [],
  };
}

/** A view over its page: with the view hidden the page behind it must be equal, and equal again once it is closed. */
async function checkViewOver(
  sides: readonly [Page, Page],
  view: OwnView,
  dir: string,
  limitMs: number,
): Promise<ViewRow> {
  const [native, classic] = sides;
  const name = view.name.replaceAll(' ', '-').toLowerCase();
  await view.open?.(classic);
  await classic.locator(view.selector).waitFor({ timeout: 15_000 });
  await settleBoth(sides, limitMs);
  const nativeBoxes = await native.evaluate(collectNativeBoxes);
  const moved = compareNativeBoxes(nativeBoxes, await classic.evaluate(collectNativeBoxes));
  await classic.evaluate(hideOwnElements);
  const open = await compareWindows(sides, dir, `${name}-open`);
  await classic.evaluate(showOwnElements);
  await closeView(classic, view);
  await settleBoth(sides, limitMs);
  const state = pageStateFaults(await native.evaluate(readPageState), await classic.evaluate(readPageState));
  await classic.evaluate(hideOwnElements);
  const closed = await compareWindows(sides, dir, `${name}-closed`);
  await classic.evaluate(showOwnElements);
  return {
    name: view.name,
    comparedOpen: open.compared,
    changedOpen: open.changed,
    changedClosed: closed.changed,
    faults: [
      ...(open.changed > 0 ? [`${String(open.changed)} pixels of the page behind the open view differ`] : []),
      ...moved.map((change) => `while it is open, ${change.name} has another ${change.what}`),
      ...(closed.changed > 0 ? [`${String(closed.changed)} pixels differ after it closed`] : []),
      ...state.map((fault) => `after it closed, ${fault}`),
    ],
  };
}

/** Resolves when both sides are settled, by the same rule. */
async function settleBoth(pages: readonly Page[], limitMs: number): Promise<void> {
  await Promise.all(pages.map((page) => watchPage(page).settle(limitMs)));
}

function comparePngs(
  nativeFile: string,
  classicFile: string,
  diffFile: string,
): { changed: number; box: [number, number, number, number] | null; sizes: [string, string] } {
  const a = PNG.sync.read(readFileSync(nativeFile));
  const b = PNG.sync.read(readFileSync(classicFile));
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const pad = (image: PNG): Buffer => {
    if (image.width === width && image.height === height) return image.data;
    const data = Buffer.alloc(width * height * 4);
    for (let y = 0; y < image.height; y++)
      image.data.copy(data, y * width * 4, y * image.width * 4, (y + 1) * image.width * 4);
    return data;
  };
  const output = new PNG({ width, height });
  const changed = pixelmatch(pad(a), pad(b), output.data, width, height, {
    threshold: 0,
    includeAA: true,
    diffMask: true,
  });
  let box: [number, number, number, number] | null = null;
  if (changed > 0) {
    let [x0, y0, x1, y1] = [width, height, -1, -1];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (output.data[(y * width + x) * 4 + 3] === 0) continue;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    box = [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
    writeFileSync(diffFile, PNG.sync.write(output));
  }
  return { changed, box, sizes: [`${String(a.width)}x${String(a.height)}`, `${String(b.width)}x${String(b.height)}`] };
}

/**
 * The gate's verdict for one page: with Overclock's elements hidden no changed pixel, the same foreign frames and the
 * same full document height, and with them in place no changed Codeforces element. `otherFaults` counts what no
 * capture shows and what the views over the page change.
 */
export function classicMatchesNative(
  changedPixels: number,
  framesEqual: boolean,
  documentHeight: { native: number; classic: number },
  boxChanges: number,
  otherFaults = 0,
): boolean {
  return (
    changedPixels === 0 &&
    framesEqual &&
    documentHeight.native === documentHeight.classic &&
    boxChanges === 0 &&
    otherFaults === 0
  );
}

/** The settled state may take this long on a page whose processor is slowed down. */
const SLOW_LIMIT_MS = 240_000;

export interface GateResult {
  readonly ok: boolean;
  readonly out: string;
  readonly pages: number;
  readonly equal: number;
  readonly different: string[];
  readonly errors: Record<string, string>;
  readonly seconds: number;
  readonly rows: readonly ClassicNativeRow[];
}

/** What only a drawn look puts on a page, in the words of `WATCH_TRACES`. */
const LOOK_SIGNS = ['<html> has data-oc-theme', '<html> has data-oc-ds', '<html> is oc-skin'];

/**
 * The Classic gate: each page with the extension off against the same page in Classic with Overclock's own elements
 * hidden. The two full-page captures must be equal pixel for pixel. Overclock runs with its default settings unless
 * `userSettings` imports the saved ones. `control` loads both sides without the extension, to measure the lab's noise.
 * `paused` compares a paused Overclock instead: nothing is hidden or left out, and no sign of it may be on the page.
 */
export async function classicNativeGate(options: {
  launch: LaunchOptions;
  out: string;
  pages?: readonly string[];
  concurrency: number;
  control: boolean;
  userSettings: boolean;
  known: boolean;
  /** The saved theme of a paused Overclock. */
  paused?: string | undefined;
  /** The saved theme while the remote flag `skin` draws every page as Classic. */
  withoutSkin?: string | undefined;
  /** Saves a sample note on each page of the Classic side first. Problem pages only. */
  note?: boolean;
  /** Factor by which both sides' processors are slowed down while the page loads and settles; 1 is full speed. */
  throttle: number;
  /** For the self-test: repaints the text fields of the side without Overclock before the captures. */
  repaintNative?: boolean;
  /** For the self-test: a fault as CSS, put into the Classic side before the captures. The gate must find it. */
  plantedFault?: string;
}): Promise<GateResult> {
  if (!options.control) checkLabBuild(options.launch.build);
  const started = Date.now();
  const limitMs = options.throttle > 1 ? SLOW_LIMIT_MS : SETTLE_LIMIT_MS;
  const { vars, pages: fixtures } = readFixtureIndex();
  const pages = selectLabPages(options.pages);
  const queue = [...pages];
  const rows: ClassicNativeRow[] = [];
  await ensureMirror();
  const { paused, withoutSkin } = options;
  const theme = paused ?? withoutSkin ?? 'classic';
  const worker = async (): Promise<void> => {
    const native = await launchLab({ ...options.launch, extension: false, cpuRaster: true });
    const classic = await launchLab({
      ...options.launch,
      extension: !options.control,
      cpuRaster: true,
      userSettings: options.userSettings,
      pausedTheme: paused,
      flags: withoutSkin ? { off: ['skin'], theme: withoutSkin } : undefined,
    });
    try {
      for (let page = queue.shift(); page; page = queue.shift()) {
        const path = resolvePagePath(page, vars);
        const dir = join(options.out, page.id);
        mkdirSync(dir, { recursive: true });
        try {
          const speed: ((rate: number) => Promise<unknown>)[] = [];
          const instant = Date.parse(fixtures[page.id]?.capturedAt ?? '') || started;
          const prepare = async (blank: Page): Promise<void> => {
            await blank.addInitScript(frozenDateScript(instant));
            if (paused || withoutSkin) await blank.addInitScript(WATCH_TRACES);
            if (options.throttle <= 1) return;
            const session = await blank.context().newCDPSession(blank);
            const set = (rate: number): Promise<unknown> => session.send('Emulation.setCPUThrottlingRate', { rate });
            speed.push(set);
            await set(options.throttle);
          };
          if (options.note) await saveSampleNote(classic.context, path);
          const [a, b] = await Promise.all([
            openLabPage(native.context, path, theme, prepare, { limitMs }),
            openLabPage(classic.context, path, theme, prepare, { limitMs }),
          ]);
          if (options.note) await assertNoteShows(b.page);
          // The page was slow while it loaded; captures of a slow page would only take longer.
          await Promise.all(speed.map((set) => set(1)));
          for (const { page: side } of [a, b])
            if ((await side.evaluate(() => Date.now())) !== instant)
              throw new Error(`the clock of ${side.url()} is not frozen, so its countdowns run`);
          const sides = [a.page, b.page] as const;
          const signs = paused || withoutSkin ? await b.page.evaluate(readTraces) : [];
          // Classic has marks of Overclock, but at no moment one of a drawn look.
          const traces = paused ? signs : signs.filter((sign) => LOOK_SIGNS.includes(sign));
          const own = options.control || paused ? [] : OWN_VIEWS.filter((view) => view.page === page.id);
          const views: ViewRow[] = [];
          for (const view of own.filter(({ replacesPage }) => replacesPage)) {
            views.push(await checkReplacingView(sides, view, dir));
            await settleBoth(sides, limitMs);
          }
          const undo = options.known ? Object.keys(KNOWN_CLASSIC_CHANGES) : [];
          type Arguments = Parameters<typeof prepareForCompare>[0];
          const standIns = Object.entries(paused ? {} : CLASSIC_STAND_INS).map(
            ([select, { own }]): [string, string] => [select, own],
          );
          const preparedB = await b.page.evaluate(prepareForCompare, [!paused, undo, standIns] satisfies Arguments);
          const replaced = preparedB.standIns.map((select): [string, string] => [select, select]);
          const preparedA = await a.page.evaluate(prepareForCompare, [false, [], replaced] satisfies Arguments);
          await Promise.all([endAnimations(a.page), endAnimations(b.page)]);
          if (options.repaintNative) {
            await a.page.evaluate(repaintFields);
            await a.page.evaluate(repaintLinks);
          }
          if (options.plantedFault) await b.page.addStyleTag({ content: options.plantedFault });
          await Promise.all([a.page.evaluate(drawAnew), b.page.evaluate(drawAnew)]);
          await settleBoth([a.page, b.page], limitMs);
          const nativeFile = join(dir, 'native.png');
          const classicFile = join(dir, 'classic.png');
          await Promise.all([stableScreenshot(a.page, nativeFile), stableScreenshot(b.page, classicFile)]);
          const result = comparePngs(nativeFile, classicFile, join(dir, 'diff.png'));
          const heightOf = (side: Page): Promise<number> =>
            side.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
          const documentHeight = { native: await heightOf(a.page), classic: await heightOf(b.page) };
          const centre: [number, number] | null = result.box
            ? [result.box[0] + Math.floor(result.box[2] / 2), result.box[1] + Math.floor(result.box[3] / 2)]
            : null;
          const at = centre
            ? {
                native: await a.page.evaluate(describeAt, centre),
                classic: await b.page.evaluate(describeAt, centre),
              }
            : null;
          const ownElements = await b.page.evaluate(showOwnElements);
          await settleBoth([a.page, b.page], limitMs);
          const shownHeight = await heightOf(b.page);
          const nativeBoxes = await a.page.evaluate(collectNativeBoxes);
          const changes = compareNativeBoxes(nativeBoxes, await b.page.evaluate(collectNativeBoxes));
          const state = { native: await a.page.evaluate(readPageState), classic: await b.page.evaluate(readPageState) };
          for (const view of own.filter(({ replacesPage }) => !replacesPage))
            views.push(await checkViewOver(sides, view, dir, limitMs));
          const otherFaults = [
            ...pageStateFaults(state.native, state.classic),
            ...views.flatMap(({ faults }) => faults),
            ...traces,
          ];
          const framesEqual = JSON.stringify(preparedA.frames) === JSON.stringify(preparedB.frames);
          rows.push({
            page: page.id,
            path,
            equal: classicMatchesNative(
              result.changed,
              framesEqual,
              documentHeight,
              changes.length,
              otherFaults.length,
            ),
            changedPixels: result.changed,
            size: { native: result.sizes[0], classic: result.sizes[1] },
            documentHeight,
            changedBox: result.box
              ? `${String(result.box[0])},${String(result.box[1])} ${String(result.box[2])}x${String(result.box[3])}`
              : null,
            at,
            frames: { native: preparedA.frames, classic: preparedB.frames },
            shownHeight,
            ownElements,
            boxes: { compared: nativeBoxes.length, changes },
            state,
            views,
            traces,
          });
          await Promise.all([a.page.close(), b.page.close()]);
        } catch (error) {
          rows.push({
            page: page.id,
            path,
            equal: false,
            changedPixels: -1,
            size: { native: '', classic: '' },
            documentHeight: { native: 0, classic: 0 },
            changedBox: null,
            at: null,
            frames: { native: [], classic: [] },
            shownHeight: 0,
            ownElements: 0,
            boxes: { compared: 0, changes: [] },
            state: null,
            views: [],
            traces: [],
            error: String(error).slice(0, 600),
          });
        }
      }
    } finally {
      await Promise.all([native.close(), classic.close()]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));
  rows.sort((x, y) => Number(x.equal) - Number(y.equal) || y.changedPixels - x.changedPixels);
  writeFileSync(
    join(options.out, 'summary.json'),
    JSON.stringify(
      {
        control: options.control,
        paused,
        userSettings: options.userSettings,
        known: options.known,
        note: options.note ?? false,
        throttle: options.throttle,
        rows,
      },
      null,
      2,
    ),
  );
  const different = rows.filter((row) => !row.equal).map((row) => row.page);
  return {
    ok: different.length === 0,
    out: options.out,
    pages: rows.length,
    equal: rows.length - different.length,
    different,
    errors: Object.fromEntries(rows.flatMap((row) => (row.error ? [[row.page, row.error]] : []))),
    seconds: (Date.now() - started) / 1000,
    rows,
  };
}

/**
 * Pages whose content comes in several steps: spaced API answers, a late card, pictures, tickers and tabs; a code
 * editor and a focused field on the submit pages; the inline submit box and formulas on a problem page; My practice.
 */
const SELF_TEST_PAGES = ['contest', 'home', 'problemset', 'problemset-submit', 'contest-submit', 'problem', 'practice'];
const SELF_TEST_SPEEDS = [1, 20];

/**
 * The gate with Overclock paused, once for each saved theme. The pages of all themes must equal the pages without
 * Overclock.
 */
export async function pausedNativeGate(
  options: Omit<Parameters<typeof classicNativeGate>[0], 'paused'>,
  themes: readonly string[],
): Promise<Record<string, unknown> & { ok: boolean }> {
  const runs: [string, GateResult][] = [];
  for (const theme of themes)
    runs.push([theme, await classicNativeGate({ ...options, paused: theme, out: join(options.out, theme) })]);
  return {
    ok: runs.every(([, { ok }]) => ok),
    out: options.out,
    pages: runs.reduce((sum, [, { pages }]) => sum + pages, 0),
    equal: runs.reduce((sum, [, { equal }]) => sum + equal, 0),
    different: Object.fromEntries(runs.flatMap(([theme, run]) => (run.ok ? [] : [[theme, run.different]]))),
    errors: Object.fromEntries(
      runs.flatMap(([theme, { errors }]) => Object.entries(errors).map(([page, error]) => [`${theme}/${page}`, error])),
    ),
    seconds: runs.reduce((sum, [, { seconds }]) => sum + seconds, 0),
  };
}

/** What the gate saw of a page that must not depend on how fast the page loaded. */
export function speedMark(row: ClassicNativeRow): string {
  return JSON.stringify({
    equal: row.equal,
    changedPixels: row.changedPixels,
    documentHeight: row.documentHeight,
    shownHeight: row.shownHeight,
    ownElements: row.ownElements,
    boxes: row.boxes,
    state: row.state,
    views: row.views,
    error: row.error,
  });
}

/** The message of the error that `run` ends with, or null when it ends without one. */
async function errorOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Proves that the gate cannot pass without Overclock: it must refuse a build for another port, and a page on which
 * the content script does not run. The build matches `127.0.0.1` only, so the same mirror as `localhost` is such a page.
 */
export async function missingOverclockSelfTest(
  gate: Omit<Parameters<typeof classicNativeGate>[0], 'throttle' | 'concurrency'>,
): Promise<{ ok: boolean; otherPort: string | null; otherHost: string | null }> {
  const port = process.env.OC_LAB_PORT;
  process.env.OC_LAB_PORT = String(labPort() + 1);
  const otherPort = await errorOf(() => classicNativeGate({ ...gate, throttle: 1, concurrency: 1 }));
  if (port === undefined) delete process.env.OC_LAB_PORT;
  else process.env.OC_LAB_PORT = port;
  await ensureMirror();
  const lab = await launchLab({ ...gate.launch, userSettings: false });
  const [page] = selectLabPages(['api-help']).map((entry) => resolvePagePath(entry, readFixtureIndex().vars));
  const outside = `http://localhost:${String(labPort())}${String(page)}`;
  const otherHost = await errorOf(() => openLabPage(lab.context, outside, 'classic')).finally(() => lab.close());
  const ok = !!otherPort?.includes('but this command uses port') && !!otherHost?.includes('Overclock did not run on');
  return { ok, otherPort, otherHost };
}

/** The page whose rows stand on half a pixel, and the smallest faults that the gate must find in its user box. */
const HALF_PIXEL_PAGE = 'profile-other';
const PLANTED_FAULTS: Readonly<Record<string, string>> = {
  'a link 1 px lower': '.userbox a[href^="/blog/"] { position: relative; top: 1px; }',
  'a colour off by one step': '.userbox a[href^="/blog/"] { color: rgb(0, 0, 205) !important; }',
  'a border of 1 px': '.userbox .info { box-shadow: inset 0 1px 0 #ccc; }',
};

/**
 * Proves that drawing the page anew hides how often a line was painted, and nothing else: with every link of the side
 * without Overclock repainted the pictures stay equal, and each planted fault still changes pixels.
 */
async function paintSelfTest(
  gate: Omit<Parameters<typeof classicNativeGate>[0], 'throttle' | 'concurrency'>,
): Promise<{ ok: boolean; repainted: number | undefined; planted: Record<string, number | undefined> }> {
  const changed = async (name: string, more: { repaintNative?: boolean; plantedFault?: string }) => {
    const out = join(gate.out, name.replaceAll(' ', '-'));
    const run = await classicNativeGate({
      ...gate,
      ...more,
      out,
      pages: [HALF_PIXEL_PAGE],
      throttle: 1,
      concurrency: 1,
    });
    return run.rows[0]?.changedPixels;
  };
  const repainted = await changed('repainted links', { repaintNative: true });
  const planted: Record<string, number | undefined> = {};
  for (const [name, plantedFault] of Object.entries(PLANTED_FAULTS))
    planted[name] = await changed(name, { plantedFault });
  return { ok: repainted === 0 && Object.values(planted).every((pixels) => (pixels ?? 0) > 0), repainted, planted };
}

/**
 * Tests the gate itself: the same pages at full speed and with the processor slowed down 20 times. Every page must be
 * equal at both speeds, and the gate must have seen the same page: the same heights and the same Overclock elements.
 * In the slow run the text fields and links of one side are repainted before the captures, which must not change a pixel.
 * First the gate must fail without Overclock, and find each planted fault.
 */
export async function classicGateSelfTest(
  options: Omit<Parameters<typeof classicNativeGate>[0], 'throttle' | 'concurrency'>,
): Promise<Record<string, unknown>> {
  const withoutOverclock = await missingOverclockSelfTest(options);
  const paint = await paintSelfTest(options);
  const runs: GateResult[] = [];
  for (const throttle of SELF_TEST_SPEEDS)
    runs.push(
      await classicNativeGate({
        ...options,
        pages: options.pages ?? SELF_TEST_PAGES,
        // Overclock keeps data from page to page, so both runs must open the pages in the same order in one profile.
        concurrency: 1,
        out: join(options.out, `x${String(throttle)}`),
        throttle,
        repaintNative: throttle > 1,
      }),
    );
  const pages = [...new Set(runs.flatMap((run) => run.rows.map((row) => row.page)))].sort();
  const seen = pages.map((page) => {
    const marks = runs
      .map((run) => run.rows.find((row) => row.page === page))
      .map((row) => (row ? speedMark(row) : ''));
    return { page, same: marks.every((mark) => mark === marks[0]), marks };
  });
  return {
    ok: withoutOverclock.ok && paint.ok && runs.every((run) => run.ok) && seen.every(({ same }) => same),
    out: options.out,
    withoutOverclock,
    paint,
    speeds: SELF_TEST_SPEEDS,
    pages: Object.fromEntries(seen.map(({ page, same, marks }) => [page, same ? 'same at every speed' : marks])),
    different: runs.map((run) => run.different),
    seconds: runs.map((run) => run.seconds),
  };
}
