import type { BrowserContext, CDPSession, Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

/** The pages the check loads without `--pages`: a feed, a table, a statement and a profile. */
export const FONT_CHECK_PAGES = ['home', 'problemset', 'problem', 'profile'] as const;

/** A shift this soon after a late font counts as the font's. */
const SHIFT_WINDOW_MS = 100;
/** A smaller shift moves less than a line of text. */
const SMALLEST_SHIFT = 0.001;

/** Each shipped font file with the name inside it, which Chrome reports for the text it draws. */
const FONT_FILES: Readonly<Record<string, string>> = {
  'geist-var.woff2': 'Geist',
  'inter-var.woff2': 'Inter',
  'jetbrains-mono-var.woff2': 'JetBrains Mono',
  'geist-mono-var.woff2': 'Geist Mono',
};

export interface FontRequest {
  readonly file: string;
  readonly start: number;
  /** Null when the request did not finish. */
  readonly end: number | null;
}

export interface FontPaint {
  /** Start of the first frame that lays out visible text, in ms from navigation. The first paint shows this frame. */
  readonly firstFrame: number;
  readonly requests: readonly FontRequest[];
  /** Files that draw at least one glyph of the first screen once the page is loaded. */
  readonly firstScreen: readonly string[];
  readonly shifts: readonly { at: number; value: number; sources: string }[];
}

/** Lists what a reader would see jump: a first screen font that came too late, a shift after it, a file read twice. */
export function fontPaintFaults(paint: FontPaint): string[] {
  const faults: string[] = [];
  const at = (ms: number): string => `${Math.round(ms)} ms`;
  for (const { file, end } of paint.requests) {
    // A font that draws only below the first screen moves nothing a reader sees.
    if (!paint.firstScreen.includes(file) || (end !== null && end <= paint.firstFrame)) continue;
    if (end === null) {
      faults.push(`${file} did not finish`);
      continue;
    }
    faults.push(`${file} finished at ${at(end)}, after the first frame with text at ${at(paint.firstFrame)}`);
    for (const shift of paint.shifts) {
      const follows = shift.at >= end && shift.at - end <= SHIFT_WINDOW_MS;
      if (!follows || shift.value < SMALLEST_SHIFT) continue;
      faults.push(`layout shift of ${shift.value.toFixed(4)} at ${at(shift.at)}, after ${file}: ${shift.sources}`);
    }
  }
  const files = paint.requests.map((request) => request.file);
  for (const file of new Set(files.filter((name, index) => files.indexOf(name) !== index))) {
    faults.push(`${file} is requested more than once`);
  }
  return faults;
}

// Runs before the page's own scripts. A string, because tsx wraps named functions in a helper the page does not have.
const RECORD = `(() => {
  if (window !== top) return;
  const store = (window.ocFontPaint = { firstFrame: null, shifts: [] });
  const hasVisibleText = () => {
    if (!document.body) return false;
    const range = document.createRange();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      if (!node.data.trim() || !node.parentElement.checkVisibility()) continue;
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width > 0 && box.bottom > 0 && box.top < innerHeight) return true;
    }
    return false;
  };
  const watch = () => {
    const at = performance.now();
    if (hasVisibleText()) store.firstFrame = at;
    else requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) store.shifts.push({ at: entry.startTime, value: entry.value, nodes: entry.sources.map((source) => source.node) });
    }
  }).observe({ type: 'layout-shift', buffered: true });
})();`;

const READ = `(() => {
  const { firstFrame, shifts } = window.ocFontPaint;
  const name = (element) => element.tagName.toLowerCase() + (element.id ? '#' + element.id : '') +
    [...element.classList].slice(0, 2).map((token) => '.' + token).join('');
  const read = ({ at, value, nodes }) => {
    const elements = nodes.map((node) => (node instanceof Element ? node : node?.parentElement)).filter(Boolean);
    return { at, value, sources: elements.map(name).join(', ') };
  };
  return { firstFrame, shifts: shifts.map(read) };
})()`;

const TEXT_MARK = 'data-lab-first-screen';
const MARK_FIRST_SCREEN = `(() => {
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const element = node.parentElement;
    const box = element.getBoundingClientRect();
    if (node.data.trim() && box.width && box.height && box.top < innerHeight && box.bottom > 0 && element.checkVisibility())
      element.setAttribute('${TEXT_MARK}', '');
  }
})()`;

/** The shipped font files that draw text in the window as it is now. */
async function firstScreenFiles(page: Page, session: CDPSession): Promise<string[]> {
  await page.evaluate(MARK_FIRST_SCREEN);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  const { root } = await session.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: `[${TEXT_MARK}]` });
  const drawn = new Set<string>();
  for (const nodeId of nodeIds) {
    const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const font of fonts) if (font.isCustomFont) drawn.add(font.familyName);
  }
  return Object.keys(FONT_FILES).filter((file) => drawn.has(FONT_FILES[file] ?? ''));
}

/**
 * Loads `path` in a new tab and records its fonts against the first frame. The tab is closed at the end, so the next
 * page gets a new process that has no font in memory.
 */
async function recordFontPaint(context: BrowserContext, path: string, theme: string): Promise<FontPaint> {
  let tab: Page | undefined;
  try {
    const requests = new Map<string, { file: string; start: number; end: number | null }>();
    let session: CDPSession | undefined;
    const { page } = await openLabPage(context, path, theme, async (blank) => {
      tab = blank;
      await blank.addInitScript(RECORD);
      session = await context.newCDPSession(blank);
      await session.send('Performance.enable');
      await session.send('Network.enable');
      // Resource Timing leaves out the files of an extension, so the requests come from DevTools.
      session.on('Network.requestWillBeSent', ({ requestId, request, timestamp }) => {
        const file = request.url.split('/').at(-1) ?? '';
        if (file in FONT_FILES) requests.set(requestId, { file, start: timestamp, end: null });
      });
      session.on('Network.loadingFinished', ({ requestId, timestamp }) => {
        const request = requests.get(requestId);
        if (request) request.end = timestamp;
      });
    });
    if (!session) throw new Error('no DevTools session');
    const { metrics } = await session.send('Performance.getMetrics');
    const navigation = metrics.find((metric) => metric.name === 'NavigationStart')?.value ?? 0;
    const sinceNavigation = (seconds: number): number => Math.round((seconds - navigation) * 10_000) / 10;
    const read = (await page.evaluate(READ)) as Pick<FontPaint, 'shifts'> & { firstFrame: number | null };
    if (read.firstFrame === null) throw new Error(`${path} drew no text`);
    return {
      firstFrame: Math.round(read.firstFrame * 10) / 10,
      shifts: read.shifts,
      requests: [...requests.values()].map(({ file, start, end }) => ({
        file,
        start: sinceNavigation(start),
        end: end === null ? null : sinceNavigation(end),
      })),
      firstScreen: await firstScreenFiles(page, session),
    };
  } finally {
    await tab?.close();
  }
}

export interface FontCheckOptions {
  readonly launch: LaunchOptions;
  readonly theme: string;
  readonly pages?: readonly string[];
}

/**
 * Fails when a font of the first screen finishes after the frame of the first paint, when a layout shift follows a
 * late font, or when a page reads one font file twice (D143).
 */
export async function firstPaintFontsCheck(options: FontCheckOptions): Promise<Record<string, unknown>> {
  await ensureMirror();
  const { vars } = readFixtureIndex();
  const pages = [];
  const lab = await launchLab(options.launch);
  try {
    for (const page of selectLabPages(options.pages ?? FONT_CHECK_PAGES)) {
      const paint = await recordFontPaint(lab.context, resolvePagePath(page, vars), options.theme);
      const { firstFrame, requests, firstScreen } = paint;
      pages.push({ page: page.id, faults: fontPaintFaults(paint), firstFrame, firstScreen, requests });
    }
  } finally {
    await lab.close();
  }
  return { ok: pages.every((page) => page.faults.length === 0), theme: options.theme, pages };
}
