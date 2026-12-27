/**
 * Inventory of every element kind on the saved Codeforces pages, as rendered by Codeforces' own scripts
 * with no extension loaded. Writes inventory.json and inventory-summary.txt.
 *
 * Usage: pnpm exec tsx tools/skin/inventory.ts [--out dir] [--fixtures index.json] [--pages a,b]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { type BrowserContext } from 'playwright';

import { ensureMirror, launchOfflineChromium, openNativePage } from '../lab/browser';
import { LAB_DIR, labOrigin, REPO_DIR } from '../lab/paths';

const DEFAULT_OUT = path.join(REPO_DIR, '.local', 'skin-engine');
const DEFAULT_FIXTURES = path.join(LAB_DIR, 'fixtures', 'index.json');
const CONCURRENCY = 4;
const CODEFORCES_HOST = /^https?:\/\/([\w-]+\.)*codeforces\.com\//;
const COLLAPSED_REGIONS = new Set(['mathjax', 'svg', 'ace']);

interface PageEntry {
  signature: string;
  kind: string;
  tag: string;
  id: string | null;
  classes: string[];
  type: string | null;
  role: string | null;
  context: string;
  region: string;
  count: number;
  inlineProps: string[];
  inlineCount: number;
  visibleCount: number;
}

interface SignatureRecord {
  signature: string;
  kind: string;
  tag: string;
  id: string | null;
  classes: string[];
  type: string | null;
  role: string | null;
  context: string;
  region: string;
  regionCounts: Record<string, number>;
  count: number;
  pages: Set<string>;
  inlineProps: Set<string>;
  inlineCount: number;
  visibleCount: number;
}

interface KindRecord {
  kind: string;
  tag: string;
  id: string | null;
  classes: string[];
  type: string | null;
  role: string | null;
  count: number;
  countOutsideProse: number;
  pages: Set<string>;
  pagesOutsideProse: Set<string>;
  pagesWithInlineStyle: Set<string>;
  regions: Set<string>;
  inlineProps: Set<string>;
}

interface Counter {
  elements: number;
  signatures: Set<string>;
  kinds: Set<string>;
}

/** Runs inside the page. Must stay self-contained: it is serialised and sent to the browser. */
function collectPage(): PageEntry[] {
  const skipTags = new Set(['head', 'script', 'style', 'link', 'meta', 'noscript', 'template', 'br', 'wbr']);
  const collapsed = new Set(['mathjax', 'svg', 'ace']);
  const norm = (name: string): string => name.replace(/\d{2,}/g, '#');
  const classesOf = (el: Element): string[] =>
    Array.from(el.classList)
      .map(norm)
      .filter((c) => c.length > 0)
      .sort();
  const shortKind = (el: Element): string => {
    const id = el.getAttribute('id');
    const classes = classesOf(el).slice(0, 3);
    return el.localName + (id ? '#' + norm(id) : '') + (classes.length > 0 ? '.' + classes.join('.') : '');
  };
  const regionOf = (el: Element): string => {
    if (el.closest('.MathJax, .MathJax_Display, .MathJax_Preview, .MJX_Assistive_MathML, [id^="MathJax"]')) {
      return 'mathjax';
    }
    const parent = el.parentElement;
    if (parent?.closest('svg')) return 'svg';
    if (el.closest('.ace_editor')) return 'ace';
    if (parent?.closest('.ttypography, .problem-statement')) return 'prose';
    if (el.closest('#header, .menu-box, .roundbox.menu-box, .second-level-menu')) return 'header';
    if (el.closest('#sidebar')) return 'sidebar';
    if (el.closest('#footer')) return 'footer';
    if (el.closest('#pageContent')) return 'content';
    return 'page';
  };

  const entries = new Map<string, PageEntry & { props: Set<string> }>();
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) =>
      skipTags.has((node as Element).localName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    const el = node as Element;
    const tag = el.localName;
    const region = regionOf(el);
    let entry: PageEntry & { props: Set<string> };
    let key: string;
    if (collapsed.has(region)) {
      key = '[' + region + '] ' + tag;
      const existing = entries.get(key);
      entry = existing ?? {
        signature: key,
        kind: key,
        tag,
        id: null,
        classes: [],
        type: null,
        role: null,
        context: '',
        region,
        count: 0,
        inlineProps: [],
        inlineCount: 0,
        visibleCount: 0,
        props: new Set<string>(),
      };
    } else {
      const rawId = el.getAttribute('id');
      const id = rawId ? norm(rawId) : null;
      const classes = classesOf(el);
      const type = tag === 'input' || tag === 'button' ? (el.getAttribute('type')?.toLowerCase() ?? null) : null;
      const role = el.getAttribute('role');
      const kind =
        tag +
        (id ? '#' + id : '') +
        (classes.length > 0 ? '.' + classes.join('.') : '') +
        (type ? '[type=' + type + ']' : '');
      const ancestors: string[] = [];
      for (let a = el.parentElement; a && ancestors.length < 2; a = a.parentElement) ancestors.unshift(shortKind(a));
      const context = ancestors.join(' > ');
      const signature = context ? context + ' > ' + kind : kind;
      key = region + '\u0000' + signature;
      const existing = entries.get(key);
      entry = existing ?? {
        signature,
        kind,
        tag,
        id,
        classes,
        type,
        role,
        context,
        region,
        count: 0,
        inlineProps: [],
        inlineCount: 0,
        visibleCount: 0,
        props: new Set<string>(),
      };
    }
    entries.set(key, entry);
    entry.count += 1;
    if (el.getClientRects().length > 0) entry.visibleCount += 1;
    if (el.hasAttribute('style')) {
      entry.inlineCount += 1;
      const style = (el as HTMLElement).style as CSSStyleDeclaration | undefined;
      if (style) for (let i = 0; i < style.length; i += 1) entry.props.add(style.item(i));
    }
  }
  return Array.from(entries.values()).map(({ props, ...rest }) => ({ ...rest, inlineProps: Array.from(props) }));
}

const COLLECT_SOURCE = `(() => { const __name = (f) => f; return (${collectPage.toString()})(); })()`;

export async function inventoryPage(context: BrowserContext, pagePath: string): Promise<PageEntry[]> {
  const page = await openNativePage(context, pagePath);
  try {
    return await page.evaluate<PageEntry[]>(COLLECT_SOURCE);
  } finally {
    await page.close();
  }
}

function sorted(values: Iterable<string>): string[] {
  return Array.from(values).sort();
}

function table(rows: (string | number)[][]): string {
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((r) => String(r[i]).length))) ?? [];
  return rows
    .map((r) =>
      r
        .map((cell, i) =>
          typeof cell === 'number' ? String(cell).padStart(widths[i] ?? 0) : cell.padEnd(widths[i] ?? 0),
        )
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: DEFAULT_OUT },
      fixtures: { type: 'string', default: DEFAULT_FIXTURES },
      pages: { type: 'string' },
    },
  });
  const index = JSON.parse(await readFile(values.fixtures, 'utf8')) as {
    pages: Record<string, { path: string; file: string; status: number }>;
  };
  const wanted = values.pages?.split(',').filter((p) => p.length > 0);
  const pageIds = Object.keys(index.pages).filter((id) => !wanted || wanted.includes(id));
  const unknown = wanted?.filter((id) => !(id in index.pages)) ?? [];
  if (unknown.length > 0) throw new Error(`Unknown page ids: ${unknown.join(', ')}`);

  await ensureMirror();
  const browser = await launchOfflineChromium({ channel: 'chromium', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route(CODEFORCES_HOST, (route) => route.abort('blockedbyclient'));

  const results = new Map<string, PageEntry[]>();
  const failedPages: string[] = [];
  const queue = [...pageIds];
  const worker = async (): Promise<void> => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const entry = index.pages[id];
      if (!entry) continue;
      try {
        results.set(id, await inventoryPage(context, entry.path));
      } catch (error) {
        failedPages.push(id);
        console.error(`failed: ${id}: ${error instanceof Error ? error.message.split('\n')[0] : 'unknown error'}`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    await browser.close();
  }

  const signatures = new Map<string, SignatureRecord>();
  const kinds = new Map<string, KindRecord>();
  const regions = new Map<string, Counter>();
  const tags = new Map<string, number>();
  for (const id of pageIds) {
    for (const e of results.get(id) ?? []) {
      const sig = signatures.get(e.signature) ?? {
        ...e,
        regionCounts: {},
        count: 0,
        pages: new Set<string>(),
        inlineProps: new Set<string>(),
        inlineCount: 0,
        visibleCount: 0,
      };
      signatures.set(e.signature, sig);
      sig.count += e.count;
      sig.pages.add(id);
      sig.inlineCount += e.inlineCount;
      sig.visibleCount += e.visibleCount;
      sig.regionCounts[e.region] = (sig.regionCounts[e.region] ?? 0) + e.count;
      for (const p of e.inlineProps) sig.inlineProps.add(p);

      const kind = kinds.get(e.kind) ?? {
        kind: e.kind,
        tag: e.tag,
        id: e.id,
        classes: e.classes,
        type: e.type,
        role: e.role,
        count: 0,
        countOutsideProse: 0,
        pages: new Set<string>(),
        pagesOutsideProse: new Set<string>(),
        pagesWithInlineStyle: new Set<string>(),
        regions: new Set<string>(),
        inlineProps: new Set<string>(),
      };
      kinds.set(e.kind, kind);
      kind.count += e.count;
      kind.pages.add(id);
      kind.regions.add(e.region);
      if (e.region !== 'prose' && !COLLAPSED_REGIONS.has(e.region)) {
        kind.countOutsideProse += e.count;
        kind.pagesOutsideProse.add(id);
      }
      if (e.inlineCount > 0) kind.pagesWithInlineStyle.add(id);
      for (const p of e.inlineProps) kind.inlineProps.add(p);

      const region = regions.get(e.region) ?? { elements: 0, signatures: new Set<string>(), kinds: new Set<string>() };
      regions.set(e.region, region);
      region.elements += e.count;
      region.signatures.add(e.signature);
      region.kinds.add(e.kind);

      tags.set(e.tag, (tags.get(e.tag) ?? 0) + e.count);
    }
  }
  for (const sig of signatures.values()) {
    const [dominant] = Object.entries(sig.regionCounts).sort((a, b) => b[1] - a[1]);
    if (dominant) sig.region = dominant[0];
  }

  const sigList = Array.from(signatures.values()).sort(
    (a, b) => b.count - a.count || a.signature.localeCompare(b.signature),
  );
  const kindList = Array.from(kinds.values()).sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
  const totals = {
    elements: sigList.reduce((n, s) => n + s.count, 0),
    signatures: sigList.length,
    kinds: kindList.length,
    kindsOutsideProse: kindList.filter((k) => k.countOutsideProse > 0).length,
    signaturesWithInlineStyle: sigList.filter((s) => s.inlineCount > 0).length,
    elementsWithInlineStyle: sigList.reduce((n, s) => n + s.inlineCount, 0),
  };
  const byRegion = Object.fromEntries(
    Array.from(regions.entries())
      .sort((a, b) => b[1].elements - a[1].elements)
      .map(([name, r]) => [name, { elements: r.elements, signatures: r.signatures.size, kinds: r.kinds.size }]),
  );

  const output = {
    generatedAt: new Date().toISOString(),
    source: `${labOrigin()}, Codeforces scripts on, no extension`,
    pages: results.size,
    failedPages: failedPages.sort(),
    totals,
    byRegion,
    kinds: kindList.map((k) => ({
      kind: k.kind,
      tag: k.tag,
      id: k.id,
      classes: k.classes,
      type: k.type,
      role: k.role,
      count: k.count,
      countOutsideProse: k.countOutsideProse,
      pages: k.pages.size,
      regions: sorted(k.regions),
      inlineProps: sorted(k.inlineProps),
    })),
    signatures: sigList.map((s) => ({
      signature: s.signature,
      kind: s.kind,
      tag: s.tag,
      id: s.id,
      classes: s.classes,
      type: s.type,
      role: s.role,
      context: s.context,
      region: s.region,
      regionCounts: s.regionCounts,
      count: s.count,
      pages: sorted(s.pages),
      inlineProps: sorted(s.inlineProps),
      inlineCount: s.inlineCount,
      visibleCount: s.visibleCount,
    })),
  };

  const outsideProse = kindList
    .filter((k) => k.countOutsideProse > 0)
    .sort((a, b) => b.countOutsideProse - a.countOutsideProse || a.kind.localeCompare(b.kind))
    .slice(0, 60);
  const inline = kindList
    .filter((k) => k.pagesWithInlineStyle.size > 0)
    .sort((a, b) => b.pagesWithInlineStyle.size - a.pagesWithInlineStyle.size || b.count - a.count)
    .slice(0, 40);
  const tagList = Array.from(tags.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const summary = [
    `Overclock skin inventory, ${output.generatedAt}`,
    `Source: ${output.source}`,
    `Pages loaded: ${output.pages}, failed: ${failedPages.length > 0 ? failedPages.join(', ') : 'none'}`,
    '',
    'Totals',
    table(Object.entries(totals)),
    '',
    'By region (mathjax, svg and ace are collapsed to one record per tag)',
    table([
      ['region', 'elements', 'signatures', 'kinds'],
      ...Object.entries(byRegion).map(([name, r]) => [name, r.elements, r.signatures, r.kinds]),
    ]),
    '',
    'Top 60 kinds outside prose and outside the collapsed mathjax, svg and ace regions (count, pages there)',
    table([
      ['kind', 'count', 'pages'],
      ...outsideProse.map((k) => [k.kind, k.countOutsideProse, k.pagesOutsideProse.size]),
    ]),
    '',
    'Top 40 kinds with inline style by pages (pages with inline style, total count, inline properties)',
    table([
      ['kind', 'pages', 'count', 'properties'],
      ...inline.map((k) => [k.kind, k.pagesWithInlineStyle.size, k.count, sorted(k.inlineProps).join(', ')]),
    ]),
    '',
    `Tags (${tagList.length})`,
    table([['tag', 'count'], ...tagList]),
    '',
  ].join('\n');

  await mkdir(values.out, { recursive: true });
  await writeFile(path.join(values.out, 'inventory.json'), JSON.stringify(output, null, 1) + '\n');
  await writeFile(path.join(values.out, 'inventory-summary.txt'), summary);
  process.stdout.write(JSON.stringify({ pages: output.pages, failedPages: output.failedPages, ...totals }) + '\n');
  if (failedPages.length > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
