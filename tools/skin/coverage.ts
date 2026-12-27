/**
 * Coverage of the skin catalog: lists every element on the saved Codeforces pages that the skin does not handle.
 * An element is handled when a catalog name matches it, when it sits inside a prose region, or when the exception
 * list names it with a reason. Writes coverage.json and coverage-summary.txt.
 *
 * Usage: pnpm exec tsx tools/skin/coverage.ts [--pages a,b] [--out dir] [--build <lab build>] [--theme id]
 * Without --build the pages load with no extension, so the result is Codeforces' own DOM after its scripts ran.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { type BrowserContext, type Page } from 'playwright';

import { ensureMirror, launchLab, launchOfflineChromium, openLabPage, openNativePage } from '../lab/browser';
import { readFixtureIndex, REPO_DIR } from '../lab/paths';
import { readCatalog } from './compiler/build';

const SKIN_DIR = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin');
const PROSE_NAME = ':--oc-prose';
const CONCURRENCY = 4;

interface PagePayload {
  readonly names: readonly (readonly [name: string, selector: string])[];
  readonly prose: string;
  readonly exceptions: readonly string[];
}

interface PageResult {
  elements: number;
  handled: number;
  prose: number;
  exception: number;
  unhandled: number;
  byName: Record<string, number>;
  unhandledKinds: Record<string, number>;
  badSelectors: string[];
}

/** Runs in the page: classifies every element under html. Must stay self-contained. */
function classifyPage(payload: PagePayload): PageResult {
  const result: PageResult = {
    elements: 0,
    handled: 0,
    prose: 0,
    exception: 0,
    unhandled: 0,
    byName: {},
    unhandledKinds: {},
    badSelectors: [],
  };
  const valid = (selector: string): boolean => {
    try {
      document.body.matches(selector);
      return true;
    } catch {
      result.badSelectors.push(selector);
      return false;
    }
  };
  const names = payload.names.filter(([, selector]) => valid(selector));
  const exceptions = payload.exceptions.filter(valid).join(', ');
  const union = names.map(([, selector]) => selector).join(', ');
  const normalise = (text: string): string => text.replaceAll(/\d{2,}/g, '#');
  const kindOf = (element: Element): string => {
    const classes = [...element.classList].map(normalise).sort();
    const type = element.getAttribute('type');
    return (
      element.tagName.toLowerCase() +
      (element.id ? `#${normalise(element.id)}` : '') +
      classes.map((name) => `.${name}`).join('') +
      (type && /^(input|button)$/i.test(element.tagName) ? `[type=${type}]` : '')
    );
  };
  const skipped = new Set([
    'HEAD',
    'SCRIPT',
    'STYLE',
    'LINK',
    'META',
    'NOSCRIPT',
    'TEMPLATE',
    'BR',
    'WBR',
    'TITLE',
    'BASE',
  ]);
  for (const element of document.documentElement.querySelectorAll('*')) {
    if (skipped.has(element.tagName) || element.closest('head')) continue;
    result.elements++;
    if (union && element.matches(union)) {
      result.handled++;
      const hit = names.find(([, selector]) => element.matches(selector));
      if (hit) result.byName[hit[0]] = (result.byName[hit[0]] ?? 0) + 1;
    } else if (payload.prose && element.closest(payload.prose)) {
      result.prose++;
    } else if (exceptions && element.matches(exceptions)) {
      result.exception++;
    } else {
      result.unhandled++;
      const parent = element.parentElement ? kindOf(element.parentElement).slice(0, 60) : '';
      const kind = `${kindOf(element)}  <  ${parent}`;
      result.unhandledKinds[kind] = (result.unhandledKinds[kind] ?? 0) + 1;
    }
  }
  return result;
}

/** Opens a page in `theme` of the loaded build, or with `null` as Codeforces draws it. */
export async function openCoveragePage(context: BrowserContext, path: string, theme: string | null): Promise<Page> {
  return theme === null ? openNativePage(context, path) : (await openLabPage(context, path, theme)).page;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pages: { type: 'string' },
      out: { type: 'string', default: join(REPO_DIR, '.local', 'skin-engine') },
      build: { type: 'string' },
      theme: { type: 'string', default: 'modern' },
    },
  });
  const { catalog, exceptions } = readCatalog(SKIN_DIR);
  const payload: PagePayload = {
    names: [...catalog.values()].map((entry) => [entry.name, entry.selectors.join(', ')] as const),
    prose: catalog.get(PROSE_NAME)?.selectors.join(', ') ?? '',
    exceptions: exceptions.map((exception) => exception.selector),
  };
  const index = readFixtureIndex();
  const wanted = values.pages ? new Set(values.pages.split(',')) : null;
  const pages = Object.entries(index.pages).filter(([id]) => !wanted || wanted.has(id));

  await ensureMirror();
  let context: BrowserContext;
  let close: () => Promise<void>;
  if (values.build) {
    const lab = await launchLab({
      build: values.build,
      viewport: { width: 1440, height: 900 },
      scale: 1,
      keepProfile: false,
    });
    context = lab.context;
    close = () => lab.close();
  } else {
    const browser = await launchOfflineChromium({ channel: 'chromium', headless: true });
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.route(/^https?:\/\/([\w-]+\.)*codeforces\.com\//, (route) => route.abort('blockedbyclient'));
    close = () => browser.close();
  }

  const perPage: Record<string, Omit<PageResult, 'byName' | 'unhandledKinds' | 'badSelectors'>> = {};
  const byName: Record<string, number> = Object.fromEntries(payload.names.map(([name]) => [name, 0]));
  const kinds = new Map<string, { count: number; pages: Set<string> }>();
  const badSelectors = new Set<string>();
  const failed: string[] = [];
  const queue = [...pages];
  const worker = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, fixture] = next;
      try {
        const page = await openCoveragePage(context, fixture.path, values.build ? values.theme : null);
        // tsx wraps named inner functions in a helper that does not exist in the page.
        await page.evaluate('globalThis.__name = (fn) => fn');
        const result = await page.evaluate(classifyPage, payload);
        await page.close();
        perPage[id] = {
          elements: result.elements,
          handled: result.handled,
          prose: result.prose,
          exception: result.exception,
          unhandled: result.unhandled,
        };
        for (const [name, count] of Object.entries(result.byName)) byName[name] = (byName[name] ?? 0) + count;
        for (const [kind, count] of Object.entries(result.unhandledKinds)) {
          const record = kinds.get(kind) ?? { count: 0, pages: new Set<string>() };
          record.count += count;
          record.pages.add(id);
          kinds.set(kind, record);
        }
        for (const selector of result.badSelectors) badSelectors.add(selector);
      } catch (error) {
        failed.push(`${id}: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await close();

  const sum = (key: 'elements' | 'handled' | 'prose' | 'exception' | 'unhandled'): number =>
    Object.values(perPage).reduce((total, page) => total + page[key], 0);
  const unhandledKinds = [...kinds.entries()]
    .map(([kind, record]) => ({ kind, count: record.count, pages: [...record.pages].sort() }))
    .sort((a, b) => b.count - a.count);
  const totals = {
    pages: Object.keys(perPage).length,
    failedPages: failed.length,
    names: payload.names.length,
    namesNeverMatched: Object.values(byName).filter((count) => count === 0).length,
    exceptions: exceptions.length,
    elements: sum('elements'),
    handled: sum('handled'),
    prose: sum('prose'),
    exception: sum('exception'),
    unhandled: sum('unhandled'),
    unhandledKinds: unhandledKinds.length,
  };
  const report = {
    generatedAt: new Date().toISOString(),
    source: values.build
      ? `lab build ${values.build}, theme ${values.theme}`
      : 'mirror, Codeforces scripts on, no extension',
    totals,
    failed,
    badSelectors: [...badSelectors],
    perPage,
    byName,
    unhandledKinds,
  };
  mkdirSync(values.out, { recursive: true });
  writeFileSync(join(values.out, 'coverage.json'), JSON.stringify(report, null, 1));
  const lines = [
    `Skin catalog coverage, ${report.generatedAt}`,
    `Source: ${report.source}`,
    ...Object.entries(totals).map(([key, value]) => `${key.padEnd(20)} ${value}`),
    '',
    'Unhandled element kinds (count, pages, kind  <  parent)',
    ...unhandledKinds
      .slice(0, 400)
      .map((entry) => `${String(entry.count).padStart(7)} ${String(entry.pages.length).padStart(3)}  ${entry.kind}`),
    '',
    'Names that matched nothing',
    ...Object.entries(byName)
      .filter(([, count]) => count === 0)
      .map(([name]) => name),
  ];
  writeFileSync(join(values.out, 'coverage-summary.txt'), lines.join('\n'));
  console.log(JSON.stringify({ ...totals, failed }));
  if (failed.length > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
