import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { type Page } from 'playwright';
import { PNG } from 'pngjs';

import { checkLabBuild, ensureMirror, FULL_PAGE_CAP, type LabBrowser, launchLab, openLabPage } from './browser';
import { withBrowserPairs } from './browser-pool';
import { resolvePagePath, selectLabPages } from './pages';
import { readFixtureIndex } from './paths';
import { collectProbe, type ProbeCollection, type ProbeElement } from './probe-collect';
import { PROBE_BASES, type ProbeMode, type ProbeSide, probeStylesheet } from './probe-themes';
import { settleImages } from './settle';

/** True content the pixel check leaves out: photos, flags and figures keep their own colors in every theme. */
export const PROBE_CONTENT_SELECTORS: readonly string[] = [
  'img[src*="userpic"]',
  'img[src*="title-photo"]',
  'img[src*="avatar"]',
  'img[src*="/flags/"]',
  '.problem-statement img',
  '.ttypography img',
  '.userbox .title-photo img',
  'video',
];

interface Group {
  selector: string;
  component: string;
  owner: 'overclock' | 'codeforces';
  prop: string;
  value: string;
  count: number;
  inline: number;
}

interface ModeResult {
  readonly mode: ProbeMode;
  readonly matched: number;
  readonly unmatched: number;
  readonly hardcoded: number;
  readonly hardcodedOverclock: number;
  readonly hardcodedInline: number;
  readonly selection: number;
  readonly groups: Group[];
  readonly pixelShare: number | null;
  readonly contentShare: number | null;
  readonly mask: string | null;
  readonly root: Record<string, { a: string; b: string }>;
}

interface PageResult {
  readonly page: string;
  readonly path: string;
  readonly modes: ModeResult[];
  readonly error?: string;
}

/** Elements matched by path and selector in both loads; values equal in both are not driven by the theme. */
function compare(
  a: ProbeCollection,
  b: ProbeCollection,
): Omit<ModeResult, 'mode' | 'pixelShare' | 'contentShare' | 'mask'> {
  const byKey = new Map<string, ProbeElement>(b.elements.map((el) => [el.k, el]));
  const groups = new Map<string, Group>();
  let matched = 0;
  let unmatched = 0;
  let hardcoded = 0;
  let hardcodedOverclock = 0;
  let hardcodedInline = 0;
  let selection = 0;
  for (const el of a.elements) {
    const other = byKey.get(el.k);
    if (other?.s !== el.s) {
      unmatched++;
      continue;
    }
    matched++;
    for (const [prop, value] of Object.entries(el.v)) {
      if (other.v[prop] !== value) continue;
      // Selection colors belong to the browser-drawn parts and are counted on their own.
      if (prop.startsWith('::selection')) {
        selection++;
        continue;
      }
      hardcoded++;
      if (el.o) hardcodedOverclock++;
      const inline = el.i?.includes(prop) ? 1 : 0;
      hardcodedInline += inline;
      const id = `${el.s}|${prop}|${value}`;
      const group = groups.get(id) ?? {
        selector: el.s,
        component: el.c,
        owner: el.o ? 'overclock' : 'codeforces',
        prop,
        value,
        count: 0,
        inline: 0,
      };
      group.count++;
      group.inline += inline;
      groups.set(id, group);
    }
  }
  const root = Object.fromEntries(
    Object.keys(a.root).map((name) => [name, { a: a.root[name] ?? '', b: b.root[name] ?? '' }]),
  );
  return {
    matched,
    unmatched,
    hardcoded,
    hardcodedOverclock,
    hardcodedInline,
    selection,
    groups: [...groups.values()].sort((x, y) => y.count - x.count),
    root,
  };
}

/**
 * Compares two screenshots pixel by pixel and writes a half-size mask: the page dimmed, pixels equal in both shots
 * in red, true content in blue. Returns the share of equal pixels outside true content, and the content share.
 */
function pixelCheck(
  fileA: string,
  fileB: string,
  content: ProbeCollection['content'],
  maskFile: string,
): { share: number; contentShare: number } {
  const a = PNG.sync.read(readFileSync(fileA));
  const b = PNG.sync.read(readFileSync(fileB));
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const isContent = new Uint8Array(width * height);
  for (const box of content) {
    const x0 = Math.max(0, Math.floor(box.x));
    const y0 = Math.max(0, Math.floor(box.y));
    const x1 = Math.min(width, Math.ceil(box.x + box.w));
    const y1 = Math.min(height, Math.ceil(box.y + box.h));
    for (let y = y0; y < y1; y++) isContent.fill(1, y * width + x0, y * width + Math.max(x0, x1));
  }
  const mask = new PNG({ width: Math.ceil(width / 2), height: Math.ceil(height / 2) });
  let equal = 0;
  let counted = 0;
  let contentPixels = 0;
  const equalAt = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      if (isContent[pixel]) {
        contentPixels++;
        continue;
      }
      counted++;
      const ia = (y * a.width + x) * 4;
      const ib = (y * b.width + x) * 4;
      if (a.data[ia] === b.data[ib] && a.data[ia + 1] === b.data[ib + 1] && a.data[ia + 2] === b.data[ib + 2]) {
        equal++;
        equalAt[pixel] = 1;
      }
    }
  for (let my = 0; my < mask.height; my++)
    for (let mx = 0; mx < mask.width; mx++) {
      let equalCount = 0;
      let contentCount = 0;
      let gray = 0;
      let samples = 0;
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const x = mx * 2 + dx;
          const y = my * 2 + dy;
          if (x >= width || y >= height) continue;
          const pixel = y * width + x;
          const ia = (y * a.width + x) * 4;
          gray += ((a.data[ia] ?? 0) + (a.data[ia + 1] ?? 0) + (a.data[ia + 2] ?? 0)) / 3;
          samples++;
          equalCount += equalAt[pixel] ?? 0;
          contentCount += isContent[pixel] ?? 0;
        }
      const out = (my * mask.width + mx) * 4;
      const dim = Math.round((gray / Math.max(1, samples)) * 0.35);
      const [r, g, bl] =
        contentCount * 2 >= samples ? [40, 90, 255] : equalCount * 2 >= samples ? [255, 30, 30] : [dim, dim, dim];
      mask.data[out] = r;
      mask.data[out + 1] = g;
      mask.data[out + 2] = bl;
      mask.data[out + 3] = 255;
    }
  writeFileSync(maskFile, PNG.sync.write(mask));
  return { share: counted ? equal / counted : 0, contentShare: contentPixels / Math.max(1, width * height) };
}

async function shoot(page: Page, file: string): Promise<void> {
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
  }));
  await settleImages(page);
  await page.screenshot({
    path: file,
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, FULL_PAGE_CAP) },
  });
}

async function loadSide(lab: LabBrowser, path: string, theme: string, shot: string): Promise<ProbeCollection> {
  const load = await openLabPage(lab.context, path, theme);
  try {
    await load.page.mouse.move(0, 0);
    await shoot(load.page, shot);
    return await load.page.evaluate(collectProbe, { contentSelectors: PROBE_CONTENT_SELECTORS });
  } finally {
    await load.page.close();
  }
}

async function launchSide(build: string, side: ProbeSide): Promise<LabBrowser> {
  const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
  const css = probeStylesheet(side);
  await lab.context.addInitScript((text: string) => {
    // tsx keeps function names through a helper the page does not have.
    (globalThis as { __name?: unknown }).__name ??= (target: unknown) => target;
    const style = document.createElement('style');
    style.id = 'oc-lab-probe';
    style.textContent = text;
    // Init scripts run before the parser creates <html>, so the style waits for it.
    const root = document.documentElement as HTMLElement | null;
    if (root) root.append(style);
    else
      new MutationObserver((_, observer) => {
        const created = document.documentElement as HTMLElement | null;
        if (!created) return;
        created.append(style);
        observer.disconnect();
      }).observe(document, { childList: true });
  }, css);
  return lab;
}

export interface ProbeArgs {
  readonly build: string;
  readonly out: string;
  readonly pages?: readonly string[];
  readonly modes: readonly ProbeMode[];
  readonly concurrency: number;
  readonly maxShare: number;
  readonly maxValues: number;
  readonly keepShots: boolean;
}

/**
 * The theme probe: loads every page twice per mode, once under probe side A and once under side B, and reports what
 * stayed the same. Prints one JSON line per page and writes `summary.json` (worst first), `pages/<id>.json` with the
 * grouped findings and the raw image, inline style and frame lists, and `masks/<id>-<mode>.png`.
 */
async function runProbe(
  args: ProbeArgs,
  print: (line: Record<string, unknown>) => void,
): Promise<Record<string, unknown>> {
  const out = resolve(args.out);
  for (const dir of ['pages', 'masks', 'shots']) mkdirSync(join(out, dir), { recursive: true });
  const vars = readFixtureIndex().vars;
  const pages = selectLabPages(args.pages);
  const queue = [...pages];
  const results: PageResult[] = [];
  const started = Date.now();
  await ensureMirror();
  const worker = async (): Promise<void> => {
    const labA = await launchSide(args.build, 'a');
    const labB = await launchSide(args.build, 'b');
    try {
      for (let page = queue.shift(); page; page = queue.shift()) {
        const path = resolvePagePath(page, vars);
        const modes: ModeResult[] = [];
        const extras: Record<string, unknown> = {};
        let error: string | undefined;
        try {
          for (const mode of args.modes) {
            const shotA = join(out, 'shots', `${page.id}-${mode}-a.png`);
            const shotB = join(out, 'shots', `${page.id}-${mode}-b.png`);
            const [a, b] = await Promise.all([
              loadSide(labA, path, PROBE_BASES[mode].a, shotA),
              loadSide(labB, path, PROBE_BASES[mode].b, shotB),
            ]);
            const maskFile = join(out, 'masks', `${page.id}-${mode}.png`);
            const pixels = pixelCheck(shotA, shotB, a.content, maskFile);
            if (!args.keepShots) for (const file of [shotA, shotB]) rmSync(file, { force: true });
            modes.push({
              mode,
              ...compare(a, b),
              pixelShare: pixels.share,
              contentShare: pixels.contentShare,
              mask: maskFile,
            });
            if (mode === args.modes[0])
              Object.assign(extras, {
                size: a.size,
                total: a.total,
                images: a.images,
                inlineStyles: a.inlineStyles,
                presentational: a.presentational,
                canvases: a.canvases,
                svgs: a.svgs,
                iframes: a.iframes,
              });
          }
        } catch (caught) {
          error = String(caught).slice(0, 300);
        }
        const result: PageResult = { page: page.id, path, modes, ...(error ? { error } : {}) };
        results.push(result);
        writeFileSync(join(out, 'pages', `${page.id}.json`), JSON.stringify({ ...result, extras }));
        print({
          page: page.id,
          ...(error ? { error } : {}),
          ...Object.fromEntries(
            modes.map((mode) => [
              mode.mode,
              {
                pixelShare: Number((mode.pixelShare ?? 0).toFixed(4)),
                hardcoded: mode.hardcoded,
                groups: mode.groups.length,
                overclock: mode.hardcodedOverclock,
                inline: mode.hardcodedInline,
                matched: mode.matched,
                unmatched: mode.unmatched,
              },
            ]),
          ),
        });
      }
    } finally {
      await Promise.all([labA.close(), labB.close()]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, args.concurrency) }, worker));
  const worstShare = (result: PageResult): number => Math.max(0, ...result.modes.map((mode) => mode.pixelShare ?? 0));
  results.sort((x, y) => worstShare(y) - worstShare(x));
  const rows = results.map((result) => ({
    page: result.page,
    path: result.path,
    ...(result.error ? { error: result.error } : {}),
    ...Object.fromEntries(
      result.modes.map((mode) => [
        mode.mode,
        {
          pixelShare: mode.pixelShare,
          contentShare: mode.contentShare,
          hardcoded: mode.hardcoded,
          hardcodedOverclock: mode.hardcodedOverclock,
          hardcodedInline: mode.hardcodedInline,
          selection: mode.selection,
          groups: mode.groups.length,
          matched: mode.matched,
          unmatched: mode.unmatched,
          top: mode.groups
            .slice(0, 8)
            .map((group) => `${group.count}x ${group.selector} ${group.prop}: ${group.value}`),
          mask: mode.mask,
        },
      ]),
    ),
  }));
  const over = results.filter(
    (result) =>
      result.error !== undefined ||
      result.modes.some((mode) => (mode.pixelShare ?? 0) > args.maxShare || mode.hardcoded > args.maxValues),
  );
  const totals = Object.fromEntries(
    args.modes.map((mode) => {
      const list = results.flatMap((result) => result.modes.filter((entry) => entry.mode === mode));
      return [
        mode,
        {
          hardcoded: list.reduce((sum, entry) => sum + entry.hardcoded, 0),
          meanPixelShare: list.reduce((sum, entry) => sum + (entry.pixelShare ?? 0), 0) / Math.max(1, list.length),
        },
      ];
    }),
  );
  const summary = {
    build: args.build,
    generatedAt: new Date().toISOString(),
    pages: results.length,
    thresholds: { maxShare: args.maxShare, maxValues: args.maxValues },
    overThreshold: over.map((result) => result.page),
    totals,
    seconds: (Date.now() - started) / 1000,
    rows,
  };
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  return {
    ok: over.length === 0,
    out,
    pages: results.length,
    totals,
    overThreshold: summary.overThreshold,
    seconds: summary.seconds,
  };
}

export const PROBE_USAGE = `  lab probe --build <name> --out <dir> [--pages <ids>] [--modes light,dark] [--concurrency 2]
            [--max-share 0.99] [--max-values 100000] [--keep-shots]`;

/** \`lab probe\` with its own options; exits non-zero when a page is over a threshold or fails. */
export async function probeCli(argv: string[], print: (line: Record<string, unknown>) => void): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      build: { type: 'string' },
      out: { type: 'string' },
      pages: { type: 'string' },
      modes: { type: 'string', default: 'light,dark' },
      concurrency: { type: 'string', default: '2' },
      'max-share': { type: 'string', default: '0.99' },
      'max-values': { type: 'string', default: '100000' },
      'keep-shots': { type: 'boolean', default: false },
    },
  });
  if (!values.build || !values.out) throw new Error(`--build and --out are required\n${PROBE_USAGE}`);
  checkLabBuild(values.build);
  const args = {
    build: values.build,
    out: values.out,
    ...(values.pages ? { pages: values.pages.split(',') } : {}),
    modes: values.modes.split(',').filter((mode): mode is ProbeMode => mode === 'light' || mode === 'dark'),
    maxShare: Number(values['max-share']),
    maxValues: Number(values['max-values']),
    keepShots: values['keep-shots'],
  };
  const result = await withBrowserPairs(Number(values.concurrency), (concurrency) =>
    runProbe({ ...args, concurrency }, print),
  );
  print(result);
  if (!result.ok) process.exitCode = 1;
}
