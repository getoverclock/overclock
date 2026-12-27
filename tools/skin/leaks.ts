/**
 * Leak check: finds elements whose visible styling does not come from Overclock's stylesheet. For each sampled
 * element and each checked longhand it finds the winning declaration through the Chrome DevTools Protocol and
 * classifies it as overclock (injected by the extension), site (a Codeforces stylesheet or a presentational
 * attribute), inline (a style attribute) or none (only browser defaults). Writes leaks.json and leaks-summary.txt.
 *
 * Usage: pnpm exec tsx tools/skin/leaks.ts --build <lab build> [--build-dir dir] [--theme modern] [--ds id]
 *   [--pages a,b] [--out dir] [--concurrency 3] [--sample 2] [--fixtures index.json]
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { type BrowserContext, type CDPSession } from 'playwright';

import {
  buildDir,
  closeWelcomePage,
  ensureMirror,
  type LabBrowser,
  launchLab,
  launchOfflineChromiumProfile,
  openLabPage,
} from '../lab/browser';
import { type FixtureIndex, LAB_DIR, readFixtureIndex, REPO_DIR } from '../lab/paths';
import { readCatalog } from './compiler/build';

const DEFAULT_OUT = path.join(REPO_DIR, '.local', 'skin-engine');
const DEFAULT_FIXTURES = path.join(LAB_DIR, 'fixtures', 'index.json');
const SKIN_CATALOG = readCatalog(path.join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin')).catalog;
const catalogNames = [...SKIN_CATALOG.values()].map((entry) => [entry.name, entry.selectors.join(', ')] as const);
const componentOf = new Map([...SKIN_CATALOG.values()].map((entry) => [entry.name, entry.component]));
const CODEFORCES_HOST = /^https?:\/\/([\w-]+\.)*codeforces\.com\//;
const MAX_LEAKS = 3000;
const NODE_BATCH = 24;

const GROUPS: Readonly<Record<string, readonly string[]>> = {
  font: ['font-family', 'font-size', 'font-weight', 'line-height'],
  color: ['color'],
  background: ['background-color', 'background-image'],
  border: ['border-top-color', 'border-top-width', 'border-top-style', 'border-left-width'],
  radius: ['border-top-left-radius'],
  padding: ['padding-top', 'padding-left'],
  shadow: ['box-shadow'],
  'text-decoration': ['text-decoration-line'],
};
const PROPERTIES = Object.values(GROUPS).flat();
const GROUP_OF = new Map(Object.entries(GROUPS).flatMap(([group, props]) => props.map((prop) => [prop, group])));
const INHERITED = new Set(['font-family', 'font-size', 'font-weight', 'line-height', 'color']);
const DEFAULT_LEAK_PROPS = new Set([
  'background-color',
  'border-top-width',
  'border-top-style',
  'padding-top',
  'padding-left',
  'font-family',
  'font-size',
]);
const DEFAULT_LEAK_TAGS = new Set([
  'input',
  'button',
  'select',
  'textarea',
  'table',
  'th',
  'td',
  'fieldset',
  'hr',
  'ul',
  'ol',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

/**
 * Runs in the page as a string, so no build helper can leak into it. Groups rendered elements by signature, keeps the
 * first `sample` of each in `window.__ocLeaks` and returns the signature list. `names` is the catalog as
 * [name, selector list] pairs; a signature gets the first name its first element matches.
 */
const COLLECT_SCRIPT = `(sample, names) => {
  const skip = new Set(['head', 'script', 'style', 'link', 'meta', 'br', 'wbr', 'option', 'title', 'noscript', 'template']);
  const norm = (text) => text.replace(/\\d{2,}/g, '#');
  const part = (el) => {
    if (!el) return '';
    const tag = el.tagName.toLowerCase();
    const id = el.id ? '#' + norm(el.id) : '';
    const classes = [...new Set([...el.classList].map(norm))].sort();
    return tag + id + classes.map((c) => '.' + c).join('');
  };
  const nameOf = (el) => {
    for (const [name, selector] of names) {
      try {
        if (el.matches(selector)) return name;
      } catch {
        // A selector this browser cannot parse names nothing.
      }
    }
    return null;
  };
  const sigs = new Map();
  const list = [];
  const els = [];
  const picks = [];
  for (const el of document.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (skip.has(tag)) continue;
    if (el.namespaceURI === 'http://www.w3.org/2000/svg' && tag !== 'svg') continue;
    if (el.closest('.MathJax, .MathJax_Display, .ace_editor')) continue;
    if (el.getClientRects().length === 0) continue;
    const parent = part(el.parentElement);
    const signature = part(el) + ' < ' + parent;
    let entry = sigs.get(signature);
    if (!entry) {
      entry = {
        signature,
        tag,
        classes: [...new Set([...el.classList].map(norm))].sort(),
        id: el.id ? norm(el.id) : null,
        parent,
        name: nameOf(el),
        count: 0,
        index: list.length,
      };
      sigs.set(signature, entry);
      list.push(entry);
    }
    entry.count++;
    if (entry.count <= sample) {
      els.push(el);
      picks.push(entry.index);
    }
  }
  window.__ocLeaks = els;
  return { signatures: list, picks };
}`;

interface CssProperty {
  readonly name: string;
  readonly important?: boolean;
  readonly disabled?: boolean;
  readonly parsedOk?: boolean;
}

interface CssStyle {
  readonly cssProperties: readonly CssProperty[];
}

interface RuleMatch {
  readonly rule: {
    readonly origin: string;
    readonly styleSheetId?: string;
    readonly selectorList: { readonly text: string };
    readonly style: CssStyle;
  };
}

interface SheetHeader {
  readonly styleSheetId: string;
  readonly sourceURL: string;
  readonly isInline: boolean;
  readonly ownerNode?: number;
}

type Winner = 'overclock' | 'site' | 'inline' | 'none';

interface Verdict {
  readonly winner: Winner;
  readonly from: string;
  readonly selector: string;
}

interface PageSignature {
  readonly signature: string;
  readonly tag: string;
  readonly classes: string[];
  readonly id: string | null;
  readonly parent: string;
  /** The first catalog name the signature's first element matches, or null. */
  readonly name: string | null;
  readonly count: number;
}

interface PageResult {
  readonly page: string;
  readonly signatures: PageSignature[];
  /** Leaking longhands per signature index. */
  readonly leaks: Map<number, Map<string, Verdict>>;
}

interface LeakRecord {
  signature: string;
  name: string | null;
  tag: string;
  classes: string[];
  id: string | null;
  parent: string;
  pages: string[];
  elements: number;
  properties: Record<string, Verdict>;
}

type Found = { kind: 'author'; verdict: Verdict } | { kind: 'ua' } | null;

function declaration(style: CssStyle | undefined, prop: string): { important: boolean } | null {
  if (!style) return null;
  let found: { important: boolean } | null = null;
  for (const entry of style.cssProperties) {
    if (entry.name !== prop || entry.disabled === true || entry.parsedOk === false) continue;
    const important = entry.important === true;
    if (found?.important && !important) continue;
    found = { important };
  }
  return found;
}

class SheetNames {
  private readonly headers = new Map<string, SheetHeader>();
  private readonly owners = new Map<number, string>();

  constructor(private readonly cdp: CDPSession) {}

  add(header: SheetHeader): void {
    this.headers.set(header.styleSheetId, header);
  }

  /** Resolves owner descriptions of style elements without a URL, using only their id and class. */
  async resolveOwners(): Promise<void> {
    for (const header of this.headers.values()) {
      if (header.ownerNode === undefined || this.owners.has(header.ownerNode)) continue;
      const described = await this.cdp.send('DOM.describeNode', { backendNodeId: header.ownerNode }).catch(() => null);
      const attributes = described?.node.attributes ?? [];
      let label = described?.node.localName ?? 'style';
      for (let index = 0; index < attributes.length - 1; index += 2) {
        const value = attributes[index + 1] ?? '';
        if (attributes[index] === 'id') label += `#${value}`;
        if (attributes[index] === 'class')
          label += value
            .split(/\s+/)
            .map((name) => `.${name}`)
            .join('');
      }
      this.owners.set(header.ownerNode, label);
    }
  }

  isOverclock(styleSheetId: string | undefined): boolean {
    const header = styleSheetId === undefined ? undefined : this.headers.get(styleSheetId);
    if (!header) return false;
    if (header.sourceURL.startsWith('chrome-extension://')) return true;
    const owner = header.ownerNode === undefined ? '' : (this.owners.get(header.ownerNode) ?? '');
    return /[#.]oc-/.test(owner);
  }

  name(styleSheetId: string | undefined): string {
    const header = styleSheetId === undefined ? undefined : this.headers.get(styleSheetId);
    if (!header) return 'unknown';
    const owner = header.ownerNode === undefined ? 'constructed' : (this.owners.get(header.ownerNode) ?? 'style');
    if (header.isInline || header.sourceURL === '') return `<${owner}>`;
    return path.basename(new URL(header.sourceURL).pathname);
  }
}

function ruleVerdict(match: RuleMatch, sheets: SheetNames): Verdict {
  const selector = match.rule.selectorList.text.slice(0, 120);
  if (match.rule.origin === 'injected') return { winner: 'overclock', from: 'overclock', selector };
  const winner: Winner = sheets.isOverclock(match.rule.styleSheetId) ? 'overclock' : 'site';
  const from = match.rule.origin === 'regular' ? sheets.name(match.rule.styleSheetId) : match.rule.origin;
  return { winner, from, selector };
}

/** Finds the declaration that wins for one element among its inline style and its own matched rules. */
function ownWinner(
  inline: CssStyle | undefined,
  rules: readonly RuleMatch[],
  prop: string,
  sheets: SheetNames,
  attributes?: CssStyle,
): Found {
  let normal: RuleMatch | null = null;
  let important: RuleMatch | null = null;
  let userAgent = false;
  for (const match of rules) {
    const found = declaration(match.rule.style, prop);
    if (!found) continue;
    if (match.rule.origin === 'user-agent') {
      userAgent = true;
      continue;
    }
    if (found.important) important = match;
    else normal = match;
  }
  const inlineDeclaration = declaration(inline, prop);
  const inlineVerdict: Verdict = { winner: 'inline', from: 'inline', selector: 'style attribute' };
  if (inlineDeclaration?.important) return { kind: 'author', verdict: inlineVerdict };
  if (important) return { kind: 'author', verdict: ruleVerdict(important, sheets) };
  if (inlineDeclaration) return { kind: 'author', verdict: inlineVerdict };
  if (normal) return { kind: 'author', verdict: ruleVerdict(normal, sheets) };
  if (declaration(attributes, prop)) {
    return {
      kind: 'author',
      verdict: { winner: 'site', from: 'html-attribute', selector: 'presentational attribute' },
    };
  }
  return userAgent ? { kind: 'ua' } : null;
}

interface MatchedStyles {
  readonly inlineStyle?: CssStyle;
  readonly attributesStyle?: CssStyle;
  readonly matchedCSSRules?: readonly RuleMatch[];
  readonly inherited?: readonly { readonly inlineStyle?: CssStyle; readonly matchedCSSRules: readonly RuleMatch[] }[];
}

const NONE_UA: Verdict = { winner: 'none', from: 'user-agent', selector: '' };
const NONE_AT_ALL: Verdict = { winner: 'none', from: 'none', selector: '' };

function verdictFor(matched: MatchedStyles, prop: string, sheets: SheetNames): Verdict {
  const own = ownWinner(matched.inlineStyle, matched.matchedCSSRules ?? [], prop, sheets, matched.attributesStyle);
  if (own?.kind === 'author') return own.verdict;
  if (own?.kind === 'ua' || !INHERITED.has(prop)) return own ? NONE_UA : NONE_AT_ALL;
  for (const ancestor of matched.inherited ?? []) {
    const found = ownWinner(ancestor.inlineStyle, ancestor.matchedCSSRules, prop, sheets);
    if (found?.kind === 'author') return found.verdict;
    if (found?.kind === 'ua') return NONE_UA;
  }
  return NONE_AT_ALL;
}

function isLeak(verdict: Verdict, prop: string, tag: string): boolean {
  if (verdict.winner === 'site' || verdict.winner === 'inline') return true;
  return verdict.winner === 'none' && DEFAULT_LEAK_PROPS.has(prop) && DEFAULT_LEAK_TAGS.has(tag);
}

async function checkPage(
  context: BrowserContext,
  id: string,
  pagePath: string,
  theme: string,
  sample: number,
): Promise<PageResult> {
  const { page } = await openLabPage(context, pagePath, theme);
  try {
    const cdp = await context.newCDPSession(page);
    const sheets = new SheetNames(cdp);
    cdp.on('CSS.styleSheetAdded', (event) => {
      sheets.add(event.header);
    });
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    await cdp.send('DOM.getDocument', { depth: 0 });
    await sheets.resolveOwners();
    const collected = await cdp.send('Runtime.evaluate', {
      expression: `(${COLLECT_SCRIPT})(${String(sample)}, ${JSON.stringify(catalogNames)})`,
      returnByValue: true,
    });
    const { signatures, picks } = collected.result.value as { signatures: PageSignature[]; picks: number[] };
    const handle = await cdp.send('Runtime.evaluate', { expression: 'window.__ocLeaks' });
    const listId = handle.result.objectId;
    if (listId === undefined) throw new Error('the sampled element list did not arrive');
    const props = await cdp.send('Runtime.getProperties', { objectId: listId, ownProperties: true });
    const objectIds: (string | undefined)[] = picks.map(() => undefined);
    for (const prop of props.result) {
      const index = Number(prop.name);
      if (Number.isInteger(index) && index >= 0 && index < picks.length) objectIds[index] = prop.value?.objectId;
    }
    const leaks = new Map<number, Map<string, Verdict>>();
    for (let start = 0; start < picks.length; start += NODE_BATCH) {
      const batch = picks.slice(start, start + NODE_BATCH).map((sigIndex, offset) => ({
        sigIndex,
        objectId: objectIds[start + offset],
      }));
      await Promise.all(
        batch.map(async ({ sigIndex, objectId }) => {
          if (objectId === undefined) return;
          const signature = signatures[sigIndex];
          if (!signature) return;
          const { nodeId } = await cdp.send('DOM.requestNode', { objectId });
          const matched: MatchedStyles = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
          for (const prop of PROPERTIES) {
            const verdict = verdictFor(matched, prop, sheets);
            if (!isLeak(verdict, prop, signature.tag)) continue;
            const map = leaks.get(sigIndex) ?? new Map<string, Verdict>();
            if (!map.has(prop)) map.set(prop, verdict);
            leaks.set(sigIndex, map);
          }
        }),
      );
    }
    await cdp.detach();
    return { page: id, signatures, leaks };
  } finally {
    await page.close();
  }
}

/** Starts Chromium with an unpacked build folder, for builds that live outside this checkout's `.output/lab`. */
async function launchDir(extension: string): Promise<LabBrowser> {
  if (!existsSync(path.join(extension, 'manifest.json'))) throw new Error(`no extension build at ${extension}`);
  const profile = path.join(LAB_DIR, 'profiles', `leaks-${randomUUID().slice(0, 8)}`);
  mkdirSync(profile, { recursive: true });
  const context = await launchOfflineChromiumProfile(profile, extension, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 900 },
  });
  await context.route(CODEFORCES_HOST, (route) => route.abort('blockedbyclient'));
  await closeWelcomePage(context, extension);
  return {
    context,
    async close() {
      await context.close();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

function loadFixtures(file: string): FixtureIndex {
  if (existsSync(path.join(LAB_DIR, 'fixtures', 'index.json'))) return readFixtureIndex();
  return JSON.parse(readFileSync(file, 'utf8')) as FixtureIndex;
}

function bump(record: Record<string, number>, key: string, amount: number): void {
  record[key] = (record[key] ?? 0) + amount;
}

function pad(text: string | number, width: number): string {
  return String(text).padEnd(width);
}

/** The verdict of a run: a page that could not be checked fails it. */
export function leaksVerdict(failed: Readonly<Record<string, string>>): {
  ok: boolean;
  failed: Readonly<Record<string, string>>;
} {
  return { ok: Object.keys(failed).length === 0, failed };
}

async function main(): Promise<void> {
  const started = Date.now();
  const { values } = parseArgs({
    options: {
      build: { type: 'string' },
      'build-dir': { type: 'string' },
      theme: { type: 'string', default: 'modern' },
      ds: { type: 'string' },
      pages: { type: 'string' },
      out: { type: 'string', default: DEFAULT_OUT },
      concurrency: { type: 'string', default: '3' },
      sample: { type: 'string', default: '2' },
      fixtures: { type: 'string', default: DEFAULT_FIXTURES },
    },
  });
  const buildName = values.build;
  const extensionDir = values['build-dir'];
  if (buildName === undefined && extensionDir === undefined) throw new Error('--build <lab build name> is required');
  if (extensionDir === undefined && buildName !== undefined) {
    const dir = buildDir(buildName);
    if (!existsSync(path.join(dir, 'manifest.json'))) {
      throw new Error(`no lab build at ${dir}; run: pnpm lab build ${buildName}`);
    }
  }
  const index = loadFixtures(values.fixtures);
  const wanted = values.pages?.split(',').filter(Boolean);
  const pageIds = Object.keys(index.pages).filter((id) => !wanted || wanted.includes(id));
  if (pageIds.length === 0) throw new Error('no pages selected');
  const concurrency = Math.max(1, Number(values.concurrency));
  const sample = Math.max(1, Number(values.sample));

  await ensureMirror();
  const lab =
    extensionDir === undefined
      ? await launchLab({
          build: buildName ?? '',
          viewport: { width: 1440, height: 900 },
          scale: 1,
          keepProfile: false,
        })
      : await launchDir(extensionDir);

  const results: PageResult[] = [];
  const failed: Record<string, string> = {};
  const queue = [...pageIds];
  if (values.ds !== undefined) {
    // The development pin lives in sessionStorage, so the page address stays the one the mirror has a fixture for.
    await lab.context.addInitScript((id) => {
      try {
        sessionStorage.setItem('oc-dev-ds', id);
      } catch {
        // Storage is blocked on this frame; the saved design system applies.
      }
    }, values.ds);
  }
  const worker = async (): Promise<void> => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const entry = index.pages[id];
      if (!entry) continue;
      try {
        results.push(await checkPage(lab.context, id, entry.path, values.theme, sample));
      } catch (error) {
        failed[id] = (error instanceof Error ? error.message : String(error)).slice(0, 200);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: concurrency }, worker));
  } finally {
    await lab.close();
  }

  const byWinner: Record<string, number> = { site: 0, inline: 0, none: 0 };
  const byGroup: Record<string, number> = Object.fromEntries(Object.keys(GROUPS).map((group) => [group, 0]));
  const byProperty: Record<string, number> = {};
  /** Per catalog component: signatures checked, signatures that leak, elements and leaks. */
  const byComponent: Record<string, { signatures: number; leaking: number; elements: number; leaks: number }> = {};
  const perPage: Record<
    string,
    { signaturesChecked: number; signaturesWithLeak: number; elementsWithLeak: number; leakCount: number }
  > = {};
  const records = new Map<string, LeakRecord>();
  const checked = new Set<string>();
  const siteSelectors = new Map<string, { selector: string; from: string; count: number; elements: number }>();
  let elementsRepresented = 0;
  let elementsWithLeak = 0;
  let leakCount = 0;

  results.sort((a, b) => a.page.localeCompare(b.page));
  for (const result of results) {
    const stats = {
      signaturesChecked: result.signatures.length,
      signaturesWithLeak: 0,
      elementsWithLeak: 0,
      leakCount: 0,
    };
    result.signatures.forEach((signature, sigIndex) => {
      checked.add(signature.signature);
      elementsRepresented += signature.count;
      const component = componentOf.get(signature.name ?? '') ?? 'unnamed';
      const usage = (byComponent[component] ??= { signatures: 0, leaking: 0, elements: 0, leaks: 0 });
      usage.signatures++;
      usage.elements += signature.count;
      const leaks = result.leaks.get(sigIndex);
      if (!leaks) return;
      usage.leaking++;
      usage.leaks += signature.count * leaks.size;
      stats.signaturesWithLeak++;
      stats.elementsWithLeak += signature.count;
      stats.leakCount += signature.count * leaks.size;
      const record = records.get(signature.signature) ?? {
        signature: signature.signature,
        name: signature.name,
        tag: signature.tag,
        classes: signature.classes,
        id: signature.id,
        parent: signature.parent,
        pages: [],
        elements: 0,
        properties: {},
      };
      record.pages.push(result.page);
      record.elements += signature.count;
      for (const [prop, verdict] of leaks) {
        record.properties[prop] ??= verdict;
        bump(byWinner, verdict.winner, signature.count);
        bump(byGroup, GROUP_OF.get(prop) ?? 'other', signature.count);
        bump(byProperty, prop, signature.count);
        if (verdict.winner === 'site') {
          const key = `${verdict.selector}\u0000${verdict.from}`;
          const entry = siteSelectors.get(key) ?? {
            selector: verdict.selector,
            from: verdict.from,
            count: 0,
            elements: 0,
          };
          entry.count++;
          entry.elements += signature.count;
          siteSelectors.set(key, entry);
        }
      }
      records.set(signature.signature, record);
    });
    elementsWithLeak += stats.elementsWithLeak;
    leakCount += stats.leakCount;
    perPage[result.page] = stats;
  }

  const leaks = [...records.values()].sort((a, b) => b.elements - a.elements);
  const totals = {
    signaturesChecked: checked.size,
    signaturesWithLeak: records.size,
    elementsRepresented,
    elementsWithLeak,
    leakCount,
    byWinner,
    byGroup,
    byProperty: Object.fromEntries(Object.entries(byProperty).sort((a, b) => b[1] - a[1])),
    byComponent: Object.fromEntries(Object.entries(byComponent).sort((a, b) => b[1].leaks - a[1].leaks)),
  };
  const report = {
    generatedAt: new Date().toISOString(),
    build: buildName ?? extensionDir,
    theme: values.theme,
    ds: values.ds ?? null,
    pages: results.length,
    sample,
    failed,
    totals,
    perPage,
    leaks: leaks.slice(0, MAX_LEAKS),
  };

  const lines: string[] = [];
  lines.push(
    `leaks: build ${String(report.build)}, theme ${values.theme}, ds ${values.ds ?? 'none'}, pages ${String(results.length)}, sample ${String(sample)} per signature`,
  );
  lines.push(`signatures checked ${String(totals.signaturesChecked)}, with leak ${String(totals.signaturesWithLeak)}`);
  lines.push(
    `elements represented ${String(elementsRepresented)}, with leak ${String(elementsWithLeak)}, leak count ${String(leakCount)}`,
  );
  lines.push(`by winner: ${JSON.stringify(byWinner)}`);
  lines.push(`by group: ${JSON.stringify(byGroup)}`);
  lines.push(`by property: ${JSON.stringify(totals.byProperty)}`);
  if (Object.keys(failed).length > 0) lines.push(`failed pages: ${JSON.stringify(failed)}`);
  lines.push('', 'per component (by leak count)');
  lines.push(`${pad('component', 24)}${pad('sigs', 8)}${pad('leaky', 8)}${pad('elements', 10)}leaks`);
  for (const [component, usage] of Object.entries(totals.byComponent)) {
    lines.push(
      `${pad(component, 24)}${pad(usage.signatures, 8)}${pad(usage.leaking, 8)}${pad(usage.elements, 10)}${String(usage.leaks)}`,
    );
  }
  lines.push('', 'per page (by leak count)');
  lines.push(`${pad('page', 24)}${pad('sigs', 8)}${pad('leaky', 8)}${pad('elements', 10)}leaks`);
  for (const [page, stats] of Object.entries(perPage).sort((a, b) => b[1].leakCount - a[1].leakCount)) {
    lines.push(
      `${pad(page, 24)}${pad(stats.signaturesChecked, 8)}${pad(stats.signaturesWithLeak, 8)}${pad(stats.elementsWithLeak, 10)}${String(stats.leakCount)}`,
    );
  }
  lines.push('', 'top 50 signatures by leaking elements');
  for (const record of leaks.slice(0, 50)) {
    lines.push(`${String(record.elements)}  ${record.signature}  (${String(record.pages.length)} pages)`);
    for (const [prop, verdict] of Object.entries(record.properties)) {
      lines.push(`    ${pad(prop, 22)}${pad(verdict.winner, 7)}${verdict.from}  ${verdict.selector}`);
    }
  }
  lines.push('', 'top 30 winning site selectors (signature x property count, weighted elements)');
  const topSelectors = [...siteSelectors.values()].sort((a, b) => b.count - a.count || b.elements - a.elements);
  for (const entry of topSelectors.slice(0, 30)) {
    lines.push(`${pad(entry.count, 6)}${pad(entry.elements, 8)}${pad(entry.from, 18)}${entry.selector}`);
  }

  await mkdir(values.out, { recursive: true });
  await writeFile(path.join(values.out, 'leaks.json'), `${JSON.stringify(report, null, 1)}\n`);
  await writeFile(path.join(values.out, 'leaks-summary.txt'), `${lines.join('\n')}\n`);
  const shortTotals: Partial<typeof totals> = { ...totals };
  delete shortTotals.byProperty;
  const verdict = leaksVerdict(failed);
  console.log(
    JSON.stringify({
      ...verdict,
      pages: results.length,
      seconds: Math.round((Date.now() - started) / 1000),
      ...shortTotals,
      out: values.out,
    }),
  );
  if (!verdict.ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
