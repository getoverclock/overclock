import { type BrowserContext, type CDPSession, type Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';
import { openSavedLook, saveLook } from './checks/saved-look.mjs';
import { type BuildSpreads, interleavedRuns, toSpreads } from './compare';

export type InteractionStep =
  | { readonly kind: 'wait'; readonly target: string }
  | { readonly kind: 'click'; readonly target: string }
  | { readonly kind: 'type'; readonly text: string }
  | { readonly kind: 'press'; readonly key: string }
  | { readonly kind: 'hover'; readonly target: string }
  | { readonly kind: 'glide'; readonly target: string }
  | { readonly kind: 'drag'; readonly target: string; readonly by: number }
  | { readonly kind: 'wheel'; readonly target: string };

const POINTER_MOVES = 60;
const FRAME_MS = 16;
const KEY_DELAY_MS = 120;
const SETTLE_MS = 500;
const WHEEL_TICKS = 40;
const WHEEL_PX = 400;
const FRAMES_RECORDED = 90;
const SLOW_FRAME_MS = 33;
const HEAP_MEASURE = 'heapMb';

/**
 * Reads one `--do` step of `lab interact`: `wait:<selector or ms>`, `click:<selector>`, `type:<text>`, `press:<key>`,
 * `wheel:<selector>`, `hover:<selector>`, `glide:<selector>` (the pointer crosses the element from left to right) or
 * `drag:<selector>:<px>` (the element is dragged that far to the right and back).
 */
export function parseInteractionStep(step: string): InteractionStep {
  const colon = step.indexOf(':');
  const kind = colon < 0 ? step : step.slice(0, colon);
  const value = colon < 0 ? '' : step.slice(colon + 1);
  if (!value) throw new Error(`step ${step} needs a value after the colon`);
  switch (kind) {
    case 'wait':
    case 'click':
    case 'wheel':
    case 'hover':
    case 'glide':
      return { kind, target: value };
    case 'drag': {
      const [, target, by] = /^(.+):(-?\d+)$/.exec(value) ?? [];
      if (!target || !by) throw new Error(`step ${step} needs a selector and a distance, such as drag:.handle:200`);
      return { kind, target, by: Number(by) };
    }
    case 'type':
      return { kind, text: value };
    case 'press':
      return { kind, key: value };
    default:
      throw new Error(`unknown step ${step}; use wait, click, type, press, wheel, hover, glide or drag`);
  }
}

/** Frame gaps over two frames at 60 Hz, and the longest gap, from consecutive `requestAnimationFrame` times. */
export function frameGapStats(gaps: readonly number[]): { slowFrames: number; worstFrameGapMs: number } {
  return {
    slowFrames: gaps.filter((gap) => gap > SLOW_FRAME_MS).length,
    worstFrameGapMs: Math.max(0, ...gaps),
  };
}

// Strings, because tsx wraps named functions in a helper that does not exist in the page.
const OBSERVE = `(() => {
  const store = { events: [], frames: [], input: 0, changed: 0 };
  window.__ocInteract = store;
  const noteInput = (event) => { store.input ||= event.timeStamp; };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, noteInput, true);
  // Texts are left out, since clocks tick by themselves, and so is the record of the adapters in a development build.
  new MutationObserver((records) => {
    if (records.some((record) => record.type === 'attributes' ? record.attributeName !== 'data-oc-adapters'
      : [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1))) store.changed = performance.now();
  }).observe(document, { subtree: true, childList: true, attributes: true });
  new PerformanceObserver((list) => store.events.push(...list.getEntries().map((e) => ({ name: e.name, duration: e.duration }))))
    .observe({ type: 'event', durationThreshold: 16, buffered: false });
  new PerformanceObserver((list) => store.frames.push(...list.getEntries().map((f) => ({ duration: f.duration, blocking: f.blockingDuration || 0 }))))
    .observe({ type: 'long-animation-frame', buffered: false });
})()`;

const TAKE = `(() => {
  const store = window.__ocInteract;
  const lastChangeMs = store.input ? Math.max(0, store.changed - store.input) : 0;
  const taken = { events: store.events, frames: store.frames, lastChangeMs };
  Object.assign(store, { events: [], frames: [], input: 0, changed: 0 });
  return taken;
})()`;

const FRAME_GAPS = `new Promise((resolve) => {
  const times = [];
  const tick = (time) => {
    times.push(time);
    if (times.length < ${FRAMES_RECORDED}) requestAnimationFrame(tick);
    else resolve(times.slice(1).map((t, i) => t - times[i]));
  };
  requestAnimationFrame(tick);
})`;

interface Taken {
  events: { name: string; duration: number }[];
  frames: { duration: number; blocking: number }[];
  lastChangeMs: number;
}

async function counters(session: CDPSession): Promise<Record<string, number>> {
  const { metrics } = await session.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((metric) => [metric.name, metric.value]));
}

/**
 * Where the pointer acts on the first match: the middle of its part inside the window. Input outside the window, or on
 * something that covers the element, does nothing and would be measured as a very fast answer, so both are errors.
 */
async function boxOf(page: Page, selector: string) {
  const target = page.locator(selector).first();
  const visiblePart = async () => {
    const box = await target.boundingBox({ timeout: 15_000 });
    const size = page.viewportSize();
    if (!box || !size) throw new Error(`${selector} has no box on the page`);
    const left = Math.max(0, box.x);
    const top = Math.max(0, box.y);
    const width = Math.min(size.width, box.x + box.width) - left;
    const height = Math.min(size.height, box.y + box.height) - top;
    const isCut = width < box.width || height < box.height;
    // An element larger than the window stays where it is: a scroll to its middle would start a wheel step half way.
    const wouldFit = box.width <= size.width && box.height <= size.height;
    return { left, top, width, height, needsScroll: width <= 0 || height <= 0 || (isCut && wouldFit) };
  };
  let part = await visiblePart();
  if (part.needsScroll) {
    await target.scrollIntoViewIfNeeded();
    // The scroll event, and what it starts, belongs to the way there and not to the step.
    await page.waitForTimeout(SETTLE_MS);
    part = await visiblePart();
  }
  if (part.width <= 0 || part.height <= 0) throw new Error(`${selector} is outside the window`);
  const center = { x: part.left + part.width / 2, y: part.top + part.height / 2 };
  const isOnTop = await target.evaluate((element, { x, y }) => {
    const top = document.elementFromPoint(x, y);
    return top !== null && element.contains(top);
  }, center);
  if (!isOnTop) throw new Error(`${selector} is covered at its middle, so the pointer would not reach it`);
  return { left: part.left, width: part.width, center };
}

/** Moves the pointer along `xs` at the height `y`, one place per frame, as a hand does. */
async function movePointer(page: Page, xs: readonly number[], y: number): Promise<void> {
  for (const x of xs) {
    await page.mouse.move(x, y);
    await page.waitForTimeout(FRAME_MS);
  }
}

/**
 * Runs one step with real input. `onReady` runs when the target is found and in the window, right before the input.
 * Steps that move or scroll for a while return the frame gaps of that time.
 */
export async function runInteractionStep(
  page: Page,
  step: InteractionStep,
  onReady?: () => Promise<void>,
): Promise<number[] | null> {
  switch (step.kind) {
    case 'wait':
      if (/^\d+$/.test(step.target)) await page.waitForTimeout(Number(step.target));
      else await page.locator(step.target).first().waitFor({ timeout: 15_000 });
      return null;
    case 'type':
      await onReady?.();
      await page.keyboard.type(step.text, { delay: KEY_DELAY_MS });
      return null;
    case 'press':
      await onReady?.();
      await page.keyboard.press(step.key);
      return null;
  }
  const { center, left, width } = await boxOf(page, step.target);
  await onReady?.();
  if (step.kind === 'click') {
    await page.mouse.click(center.x, center.y);
    return null;
  }
  if (step.kind === 'hover') {
    await page.mouse.move(center.x, center.y);
    return null;
  }
  if (step.kind === 'glide') {
    const gaps = page.evaluate<number[]>(FRAME_GAPS);
    const xs = Array.from({ length: POINTER_MOVES }, (_, at) => left + ((at + 0.5) / POINTER_MOVES) * width);
    await movePointer(page, xs, center.y);
    return gaps;
  }
  await page.mouse.move(center.x, center.y);
  if (step.kind === 'drag') {
    await page.mouse.down();
    const gaps = page.evaluate<number[]>(FRAME_GAPS);
    const half = POINTER_MOVES / 2;
    const xs = Array.from({ length: POINTER_MOVES }, (_, at) => {
      const share = at < half ? (at + 1) / half : (POINTER_MOVES - 1 - at) / half;
      return center.x + share * step.by;
    });
    await movePointer(page, xs, center.y);
    await page.mouse.up();
    return gaps;
  }
  const gaps = page.evaluate<number[]>(FRAME_GAPS);
  for (let tick = 0; tick < WHEEL_TICKS; tick++) {
    await page.mouse.wheel(0, WHEEL_PX);
    await page.waitForTimeout(FRAME_MS);
  }
  return gaps;
}

/** Runs one step with real input and returns its measures, or null for a wait. */
async function measureStep(
  page: Page,
  session: CDPSession,
  step: InteractionStep,
): Promise<Record<string, number> | null> {
  if (step.kind === 'wait') {
    await runInteractionStep(page, step);
    return null;
  }
  let before: Record<string, number> = {};
  const gaps = await runInteractionStep(page, step, async () => {
    await page.evaluate(TAKE);
    before = await counters(session);
  });
  await page.waitForTimeout(SETTLE_MS);
  const taken = await page.evaluate<Taken>(TAKE);
  const after = await counters(session);
  const delta = (name: string): number => ((after[name] ?? 0) - (before[name] ?? 0)) * 1000;
  return {
    worstEventMs: Math.max(0, ...taken.events.map((event) => event.duration)),
    loafBlockingMs: taken.frames.reduce((sum, frame) => sum + frame.blocking, 0),
    scriptMs: delta('ScriptDuration'),
    recalcMs: delta('RecalcStyleDuration'),
    layoutMs: delta('LayoutDuration'),
    taskMs: delta('TaskDuration'),
    ...((step.kind === 'click' || step.kind === 'press') && { lastChangeMs: taken.lastChangeMs }),
    ...(gaps && frameGapStats(gaps)),
  };
}

/** Opens the page with the theme pinned, or with the look saved as a person saves it: a pinned page cannot change its look. */
async function openPage(context: BrowserContext, path: string, theme: string, isSaved: boolean): Promise<Page> {
  if (!isSaved) return (await openLabPage(context, path, theme)).page;
  await saveLook(context, { theme });
  return openSavedLook(context, path);
}

/**
 * Opens `path` once per build per run, in `interleavedRuns` order and each in a fresh browser, runs the steps with
 * real mouse and keyboard input, and returns per build the spread of each step's measures and of the JS heap after
 * the last step.
 */
export async function measureInteractions(options: {
  launch: LaunchOptions;
  builds: readonly string[];
  path: string;
  theme: string;
  runs: number;
  steps: readonly string[];
  isSaved: boolean;
}): Promise<BuildSpreads> {
  const steps = options.steps.map(parseInteractionStep);
  await ensureMirror();
  const collected: Record<string, Record<string, number[]>> = {};
  for (const order of interleavedRuns(options.builds, options.runs)) {
    for (const build of order) {
      const lab = await launchLab({ ...options.launch, build });
      try {
        const page = await openPage(lab.context, options.path, options.theme, options.isSaved);
        const session = await lab.context.newCDPSession(page);
        await session.send('Performance.enable');
        await page.evaluate(OBSERVE);
        const measures = (collected[build] ??= {});
        for (const [index, step] of steps.entries()) {
          const result = await measureStep(page, session, step);
          for (const [name, value] of Object.entries(result ?? {})) {
            (measures[`${index + 1} ${options.steps[index] ?? ''}: ${name}`] ??= []).push(value);
          }
        }
        await session.send('HeapProfiler.collectGarbage');
        (measures[HEAP_MEASURE] ??= []).push(((await counters(session)).JSHeapUsedSize ?? 0) / 1e6);
      } finally {
        await lab.close();
      }
    }
  }
  return toSpreads(collected);
}
