import type { Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

/** A part of one piece of reading. `inside` is smaller text, which ends before the edge once its line is long enough. */
interface ReadingPart {
  readonly name: string;
  readonly selector: string;
  readonly edges?: 'inside';
}

const POST: readonly ReadingPart[] = [
  { name: 'post', selector: '#pageContent .topic' },
  { name: 'title', selector: '#pageContent .topic > .title' },
  { name: 'byline', selector: '#pageContent .topic > .info' },
  { name: 'text', selector: '#pageContent .topic > .content > .ttypography' },
  { name: 'paragraph', selector: '#pageContent .topic > .content > .ttypography :is(p, ol)' },
  { name: 'foot', selector: '#pageContent .topic > .meta' },
];
const COMMENTS: readonly ReadingPart[] = [
  { name: 'comments', selector: '#pageContent .comments' },
  { name: 'comment text', selector: '#pageContent .comments .comment .ttypography > p', edges: 'inside' },
];
const STATEMENT: readonly ReadingPart[] = [
  { name: 'statement', selector: '.problem-statement' },
  { name: 'title', selector: '.problem-statement > .header > .title' },
  { name: 'paragraph', selector: '.problem-statement > div:not([class]) > p' },
  { name: 'samples', selector: '.problem-statement > .sample-tests' },
  { name: 'code box', selector: '#pageContent .oc-editor-card' },
];

/** The parts of every page whose text the narrow reading width limits. */
const READING_PARTS: Readonly<Record<string, readonly ReadingPart[]>> = {
  home: POST,
  'blog-entry': [...POST, ...COMMENTS],
  'blog-tutorial': [...POST, ...COMMENTS],
  top: POST,
  help: POST,
  problem: STATEMENT,
  'contest-problem': STATEMENT,
  'api-help': [
    { name: 'text', selector: '#pageContent > .ttypography' },
    { name: 'title', selector: '#pageContent > .ttypography > h1' },
    { name: 'paragraph', selector: '#pageContent > .ttypography > p' },
    { name: 'list', selector: '#pageContent > .ttypography > ul' },
  ],
  'edu-course': [
    { name: 'introduction', selector: '[class*="EduCourseLandingPage_description"]' },
    { name: 'paragraph', selector: '[class*="EduCourseLandingPage_description"] p', edges: 'inside' },
    { name: 'lessons', selector: '[class*="EduCourseContentsStudyFrame_contests"]' },
  ],
  catalog: [
    { name: 'list', selector: '#pageContent > ._CatalogViewFrame_catalog' },
    { name: 'folder', selector: '#pageContent > ._CatalogViewFrame_catalog ul' },
  ],
  'recent-actions': [
    { name: 'entry', selector: '#pageContent > [data-oc-recent-action]' },
    { name: 'comment text', selector: '#pageContent > [data-oc-recent-action] .ttypography > p', edges: 'inside' },
  ],
};
export const READING_CHECK_PAGES = Object.keys(READING_PARTS);
export const READING_CHECK_WIDTHS = [1920, 1440, 1337, 1120, 360] as const;

/** On a phone the tools in the title row of a problem pass the edge at both reading widths, so a statement is not judged there. */
const NARROWEST_STATEMENT = 500;

const SAME_EDGE_PX = 1;

/** The longest line of the narrow width, and the mean width of a character in shares of the text size. */
const LONGEST_LINE = 88;
const CHARACTER = 0.44;

export interface Span {
  readonly left: number;
  readonly right: number;
}

/** One page in one window: where each part stands, null for a part the page does not have. */
export interface ReadingColumn {
  readonly page: string;
  readonly width: number;
  readonly aside: string;
  /** The room beside the aside, or the whole column of the site when the aside is below or away. */
  readonly area: Span;
  /** The measure token of this kind of page, in px. */
  readonly measure: number;
  readonly parts: readonly {
    readonly name: string;
    readonly edges?: 'inside';
    readonly span: Span | null;
    /** The size of its text, in px. */
    readonly text?: number;
  }[];
  /** What ends right of the column and does not scroll inside it. */
  readonly wide: readonly string[];
}

const show = ({ left, right }: Span): string => `${left.toFixed(1)} to ${right.toFixed(1)}`;

/**
 * Lists every part that is not on the edges of its column, every column that is not in the middle of its content area,
 * and every column that is not as wide as its measure, or as its area when that is narrower (D199).
 */
export function readingFaults(columns: readonly ReadingColumn[]): string[] {
  return columns.flatMap(({ page, width, aside, area, measure, parts, wide }) => {
    const where = `${page} at ${String(width)} px (${aside})`;
    const frame = parts[0]?.span;
    if (!frame) return [`${where}: no ${parts[0]?.name ?? 'part'} to judge`];
    const faults = parts.slice(1).flatMap(({ name, edges, span, text = 0 }) => {
      if (!span) return [`${where}: no ${name} to judge`];
      const isOff =
        edges === 'inside'
          ? span.right > frame.right + SAME_EDGE_PX || span.left < frame.left - SAME_EDGE_PX
          : Math.abs(span.right - frame.right) > SAME_EDGE_PX || Math.abs(span.left - frame.left) > SAME_EDGE_PX;
      const line = (span.right - span.left) / (text * CHARACTER);
      return [
        ...(isOff ? [`${where}: ${name} is at ${show(span)}, the column at ${show(frame)}`] : []),
        ...(edges === 'inside' && line > LONGEST_LINE + 1
          ? [`${where}: a line of ${name} holds ${line.toFixed(0)} characters, over ${String(LONGEST_LINE)}`]
          : []),
      ];
    });
    const offCenter = (frame.left + frame.right - area.left - area.right) / 2;
    if (Math.abs(offCenter) > SAME_EDGE_PX)
      faults.push(`${where}: the column is ${offCenter.toFixed(1)} px off the middle of ${show(area)}`);
    const px = frame.right - frame.left;
    const wanted = Math.min(measure, area.right - area.left);
    if (!(Math.abs(px - wanted) <= SAME_EDGE_PX))
      faults.push(`${where}: the column is ${px.toFixed(1)} px wide, not ${wanted.toFixed(1)} px`);
    return [...faults, ...wide.map((part) => `${where}: ${part}`)];
  });
}

function readColumn({
  parts,
  token,
}: {
  parts: readonly ReadingPart[];
  token: string;
}): Pick<ReadingColumn, 'area' | 'measure' | 'parts' | 'wide'> {
  if (document.documentElement.dataset.ocReading !== 'narrow') throw new Error('the page is not at the narrow width');
  const body = document.querySelector('#body');
  const content = document.querySelector('#pageContent');
  if (!body || !content) throw new Error('the page has no content column');
  const ruler = document.createElement('div');
  ruler.style.cssText = `position:absolute;width:var(${token})`;
  document.documentElement.append(ruler);
  const measure = ruler.getBoundingClientRect().width;
  ruler.remove();
  const box = body.getBoundingClientRect();
  const { paddingLeft, paddingRight } = getComputedStyle(body);
  const aside = document.querySelector('#sidebar')?.getBoundingClientRect();
  const main = content.getBoundingClientRect();
  const isAsideBeside = aside !== undefined && aside.width > 0 && aside.left >= main.right;
  const spans = parts.map(({ name, selector, edges }) => {
    const part = [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length > 0);
    const rect = part?.getBoundingClientRect();
    const text = part ? parseFloat(getComputedStyle(part).fontSize) : 0;
    return { name, ...(edges ? { edges } : {}), span: rect ? { left: rect.left, right: rect.right } : null, text };
  });
  const frames = parts[0] ? [...document.querySelectorAll(parts[0].selector)] : [];
  const wide = frames.flatMap((frame) => {
    const { right } = frame.getBoundingClientRect();
    return [...frame.querySelectorAll('*')].filter((element) => {
      if (element.getBoundingClientRect().right <= right + 1) return false;
      // The last button hangs out by its padding, so that its label ends on the edge.
      if (element.closest('.oc-problem-head__tools')) return false;
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
      for (let at: Element | null = element; at && at !== frame; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.clipPath !== 'none') return false;
        if (at !== element && style.overflowX !== 'visible') return false;
      }
      return true;
    });
  });
  return {
    area: {
      left: box.left + parseFloat(paddingLeft),
      right: isAsideBeside ? main.right : box.right - parseFloat(paddingRight),
    },
    measure,
    parts: spans,
    wide: wide.slice(0, 3).map((element) => {
      const name = element.getAttribute('class')?.split(' ')[0];
      const { right } = element.getBoundingClientRect();
      return `${element.localName}${name ? `.${name}` : ''} ends at ${right.toFixed(1)} px, past the column`;
    }),
  };
}

/** Adds code, a table and a picture that are wider than the column to the first post, since few saved posts hold them. */
function addWideBlocks(): void {
  const text = document.querySelector('#pageContent .topic > .content > .ttypography');
  if (!text) throw new Error('the page has no post to add blocks to');
  const code = document.createElement('pre');
  code.textContent = 'x'.repeat(400);
  const table = document.createElement('table');
  table.className = 'bordertable';
  const row = table.createTBody().insertRow();
  for (let cell = 0; cell < 40; cell++) row.insertCell().textContent = '1000000007';
  const picture = document.createElement('img');
  picture.width = 1600;
  picture.height = 100;
  picture.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="100"><rect width="1600" height="100" fill="teal"/></svg>')}`;
  text.append(code, table, picture);
}

/** `lab reading`: every page of reading at the narrow width, with the chosen boxes of the aside and with all of them. */
export async function readingColumnCheck(options: {
  readonly launch: LaunchOptions;
  readonly theme: string;
  readonly pages?: readonly string[] | undefined;
  readonly widths?: readonly number[] | undefined;
}): Promise<Record<string, unknown>> {
  const pages = selectLabPages(options.pages ?? READING_CHECK_PAGES);
  const unknown = pages.filter(({ id }) => !READING_PARTS[id]);
  if (unknown.length > 0) throw new Error(`no reading parts are known for ${unknown.map(({ id }) => id).join(', ')}`);
  await ensureMirror();
  const { vars } = readFixtureIndex();
  const columns: ReadingColumn[] = [];
  const lab = await launchLab({ ...options.launch, pageScrollbars: true });
  const read = async (page: Page, id: string, aside: string): Promise<void> => {
    const parts = READING_PARTS[id] ?? [];
    const token = parts === STATEMENT ? '--oc-statement-measure' : '--oc-prose-measure';
    for (const width of options.widths ?? READING_CHECK_WIDTHS) {
      if (parts === STATEMENT && width < NARROWEST_STATEMENT) continue;
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      columns.push({ page: id, width, aside, ...(await page.evaluate(readColumn, { parts, token })) });
    }
  };
  try {
    for (const target of pages) {
      const { page } = await openLabPage(
        lab.context,
        `${resolvePagePath(target, vars)}#oc-reading=narrow`,
        options.theme,
      );
      if (READING_PARTS[target.id]?.[0] === POST[0]) await page.evaluate(addWideBlocks);
      await read(page, target.id, 'focused aside');
      await page.evaluate(() => {
        document.documentElement.classList.add('oc-aside-all');
      });
      await read(page, target.id, 'whole aside');
      await page.close();
    }
  } finally {
    await lab.close();
  }
  const faults = readingFaults(columns);
  return { ok: faults.length === 0, theme: options.theme, checked: columns.length, faults, columns };
}
