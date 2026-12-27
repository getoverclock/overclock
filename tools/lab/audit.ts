import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type Page } from 'playwright';

import { ensureMirror, type LabAuditReport, launchLab, type LaunchOptions, openLabPage, readAudit } from './browser';
import { resolvePagePath, selectLabPages } from './pages';
import { readFixtureIndex } from './paths';

/** An intended exception: findings of `rule` (or every rule for `*`) whose signature matches `signature`. */
interface AllowEntry {
  readonly rule: string;
  readonly signature: string;
  readonly reason: string;
}

type Finding = LabAuditReport['findings'][number];

interface PageResult {
  page: string;
  theme: string;
  path: string;
  system: string;
  counts: Record<string, number>;
  allowed: number;
  findings: (Finding & { capture?: string })[];
  error?: string;
}

const ALLOWLIST_FILE = join(import.meta.dirname, 'audit-allowlist.json');
const MARGIN = 24;
const CAPTURES_PER_PAGE = 40;

function readAllowlist(): { entry: AllowEntry; pattern: RegExp }[] {
  const entries = JSON.parse(readFileSync(ALLOWLIST_FILE, 'utf8')) as AllowEntry[];
  return entries.map((entry) => ({ entry, pattern: new RegExp(entry.signature) }));
}

function slug(text: string): string {
  return text.replace(/[^\w-]+/g, '_').slice(0, 60);
}

/** Saves the sample rectangle with a margin, outlined in red, so a person can see the defect. */
async function capture(page: Page, finding: Finding, file: string): Promise<void> {
  const { x, y, w, h } = finding.sample;
  const size = await page.evaluate(
    ({ x, y, w, h }) => {
      const mark = document.createElement('div');
      mark.className = 'oc-audit-mark';
      Object.assign(mark.style, {
        position: 'absolute',
        left: `${x - 2}px`,
        top: `${y - 2}px`,
        width: `${w + 4}px`,
        height: `${h + 4}px`,
        outline: '2px solid #ff2d55',
        zIndex: '2147483647',
        pointerEvents: 'none',
      });
      document.body.append(mark);
      return { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
    },
    { x, y, w, h },
  );
  const left = Math.max(0, x - MARGIN);
  const top = Math.max(0, y - MARGIN);
  const clip = {
    x: left,
    y: top,
    width: Math.max(8, Math.min(w + 2 * MARGIN, 1440, size.width - left)),
    height: Math.max(8, Math.min(h + 2 * MARGIN, 640, size.height - top)),
  };
  await page.screenshot({ path: file, fullPage: true, clip });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('.oc-audit-mark')) el.remove();
  });
}

function pad(text: string | number, width: number): string {
  return String(text).padEnd(width);
}

function summaryText(results: PageResult[], themes: string[], top: ReturnType<typeof topSignatures>): string {
  const rules = [...new Set(results.flatMap((r) => Object.keys(r.counts)))].sort();
  const lines: string[] = [];
  for (const theme of themes) {
    lines.push(`FINDINGS PER RULE, ${theme}`, '');
    lines.push(pad('page', 20) + rules.map((rule) => pad(rule, Math.max(8, rule.length + 2))).join('') + 'total');
    const totals: Record<string, number> = {};
    for (const result of results.filter((r) => r.theme === theme)) {
      let sum = 0;
      const cells = rules.map((rule) => {
        const count = result.counts[rule] ?? 0;
        totals[rule] = (totals[rule] ?? 0) + count;
        sum += count;
        return pad(count || '.', Math.max(8, rule.length + 2));
      });
      lines.push(pad(result.page, 20) + cells.join('') + (result.error ? 'ERROR' : String(sum)));
    }
    const grand = rules.reduce((sum, rule) => sum + (totals[rule] ?? 0), 0);
    lines.push(
      pad('all', 20) +
        rules.map((rule) => pad(totals[rule] ?? 0, Math.max(8, rule.length + 2))).join('') +
        String(grand),
      '',
    );
  }
  lines.push('TOP SIGNATURES (all pages and themes)', '');
  top.forEach((item, i) => {
    lines.push(`${String(i + 1).padStart(2)}. ${item.rule}  x${item.count}  ${item.signature}`);
    lines.push(`    values ${item.values.join(', ')}; pages ${item.pages.join(' ')}; themes ${item.themes.join(' ')}`);
    lines.push(`    sample "${item.sample.text}"  capture ${item.capture ?? 'none'}`);
  });
  return `${lines.join('\n')}\n`;
}

function topSignatures(results: PageResult[], limit: number) {
  const groups = new Map<string, Finding & { pages: string[]; themes: string[]; capture?: string; best: number }>();
  for (const result of results) {
    for (const finding of result.findings) {
      const key = `${finding.rule}\u0000${finding.signature}`;
      const group = groups.get(key) ?? { ...finding, count: 0, values: [], pages: [], themes: [], best: 0 };
      group.count += finding.count;
      for (const value of finding.values)
        if (group.values.length < 5 && !group.values.includes(value)) group.values.push(value);
      if (!group.pages.includes(result.page)) group.pages.push(result.page);
      if (!group.themes.includes(result.theme)) group.themes.push(result.theme);
      if (finding.capture && finding.count > group.best) {
        group.capture = finding.capture;
        group.sample = finding.sample;
        group.best = finding.count;
      }
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

export interface AuditSweepOptions {
  readonly launch: LaunchOptions;
  readonly out: string;
  readonly themes: readonly string[];
  readonly pages?: readonly string[];
  readonly concurrency: number;
  /** Runs on each page after it settles and before its audit, for example to open a panel. */
  readonly prepare?: (page: Page) => Promise<unknown>;
}

/**
 * Runs the design audit on every page and theme: `<theme>/<page>.json` per page, a cropped capture of the first
 * sample of each rule and signature in `captures/<theme>/`, and `summary.txt` and `summary.json` with findings per
 * rule per page per theme and the top 30 signatures. Findings that match `audit-allowlist.json` are left out.
 */
export async function auditSweep(options: AuditSweepOptions): Promise<Record<string, unknown>> {
  const allowlist = readAllowlist();
  const vars = readFixtureIndex().vars;
  const pages = selectLabPages(options.pages);
  const tasks = pages.flatMap((page) => options.themes.map((theme) => ({ page, theme })));
  const started = Date.now();
  const captured = new Set<string>();
  const results: PageResult[] = [];
  await ensureMirror();
  const worker = async (): Promise<void> => {
    const lab = await launchLab({ ...options.launch, scale: 1, viewport: { width: 1440, height: 900 } });
    try {
      for (let task = tasks.shift(); task; task = tasks.shift()) {
        const path = resolvePagePath(task.page, vars);
        const result: PageResult = {
          page: task.page.id,
          theme: task.theme,
          path,
          system: '',
          counts: {},
          allowed: 0,
          findings: [],
        };
        try {
          const load = await openLabPage(lab.context, path, task.theme);
          await options.prepare?.(load.page);
          const report = await readAudit(load.page);
          if (!report) throw new Error('the dev bridge did not answer');
          result.system = report.system;
          for (const finding of report.findings) {
            if (
              allowlist.some(
                ({ entry, pattern }) =>
                  (entry.rule === '*' || entry.rule === finding.rule) && pattern.test(finding.signature),
              )
            ) {
              result.allowed += finding.count;
              continue;
            }
            result.counts[finding.rule] = (result.counts[finding.rule] ?? 0) + finding.count;
            result.findings.push(finding);
          }
          const dir = join(options.out, 'captures', task.theme);
          mkdirSync(dir, { recursive: true });
          let shots = 0;
          for (const finding of result.findings) {
            const key = `${task.theme}|${finding.rule}|${finding.signature}`;
            if (captured.has(key) || shots >= CAPTURES_PER_PAGE) continue;
            captured.add(key);
            const file = join(dir, `${finding.rule}-${slug(finding.signature)}-${task.page.id}.png`);
            await capture(load.page, finding, file).then(
              () => {
                Object.assign(finding, { capture: file });
                shots++;
              },
              () => undefined,
            );
          }
          await load.page.close();
        } catch (error) {
          result.error = String(error).slice(0, 300);
        }
        mkdirSync(join(options.out, task.theme), { recursive: true });
        writeFileSync(join(options.out, task.theme, `${task.page.id}.json`), JSON.stringify(result, null, 2));
        results.push(result);
      }
    } finally {
      await lab.close();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));
  const order = (r: PageResult): number => pages.findIndex((page) => page.id === r.page);
  results.sort((a, b) => order(a) - order(b) || options.themes.indexOf(a.theme) - options.themes.indexOf(b.theme));
  const top = topSignatures(results, 30);
  const summary = join(options.out, 'summary.txt');
  writeFileSync(summary, summaryText(results, [...options.themes], top));
  writeFileSync(
    join(options.out, 'summary.json'),
    JSON.stringify(
      {
        themes: options.themes,
        pages: results.map(({ page, theme, counts, allowed, error }) => ({ page, theme, counts, allowed, error })),
        top,
      },
      null,
      2,
    ),
  );
  const failed = Object.fromEntries(results.filter((r) => r.error).map((r) => [`${r.page}/${r.theme}`, r.error]));
  return {
    ok: Object.keys(failed).length === 0,
    out: options.out,
    summary,
    findings: results.reduce((sum, r) => sum + Object.values(r.counts).reduce((a, b) => a + b, 0), 0),
    allowed: results.reduce((sum, r) => sum + r.allowed, 0),
    captures: captured.size,
    failed,
    seconds: (Date.now() - started) / 1000,
  };
}
