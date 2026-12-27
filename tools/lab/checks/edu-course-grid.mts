/**
 * Checks the lesson cards of an Edu course (D191). At eight widths: how many cards share the first row, that no step
 * takes a second line, that the numbers, bars and links of a card each start on one x, that every link has the address
 * Codeforces gave it, and that the page never scrolls sideways. Then it loads the course and the list of courses at
 * full speed, with a processor 4 and 6 times slower, and in pieces, and fails on any layout shift. In pieces the answer
 * stops at every place where a paint would show a half page, so a layout that is right only on a fast run fails each
 * time. The cards are judged on the saved course and on one made from it, with nine lessons, a finished step and a
 * finished lesson. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/edu-course-grid.mts <lab build> [folder for pictures]
 *   [--loads-only] [--runs 1] [--load '<pattern for page, theme, width and load, such as 360 px.*in pieces>']
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage, screenshot } from '../browser';
import { labOrigin } from '../paths';

const COURSE = '/edu/course/2';
const COURSES = '/edu/courses';
const WIDTHS = [360, 390, 600, 768, 1024, 1280, 1440, 1920];
const THEMES = ['overclock-dark', 'overclock-light'];
const LOADS = [
  { name: 'full speed', cpu: 1, inPieces: false },
  { name: 'processor 4 times slower', cpu: 4, inPieces: false },
  { name: 'processor 6 times slower', cpu: 6, inPieces: false },
  { name: 'in pieces', cpu: 1, inPieces: true },
  { name: 'in pieces, processor 4 times slower', cpu: 4, inPieces: true },
  { name: 'in pieces, processor 6 times slower', cpu: 6, inPieces: true },
] as const;
const SHIFT_WIDTHS = [1440, 1024, 360];

/** The answer stops before each of these: after the aside, inside the content, between a part and what follows it. */
const STOPS: Readonly<Record<string, readonly RegExp[]>> = {
  [COURSE]: [
    /<div id="pageContent"/,
    /<div class="_EduCourseLandingPage_content"/,
    /<ul class="_EduCourseContentsStudyFrame_contests"/,
    /, *\s*<a class="_EduCourseContentsStudyFrame_practiceLink"/,
    /ractice<\/a>/,
    /<span class="_EduCourseContentsStudyFrame_eduLesson">/g,
    /<div class="comments"/,
    /<div id="footer"/,
  ],
  [COURSES]: [
    /<div id="pageContent"/,
    /<table class="_EduCoursesViewPage_courses"/,
    /<h5>/g,
    /<td class="smaller">/g,
    /<\/table>/,
    /<div id="footer"/,
  ],
};
/** Long enough for a frame with the processor 6 times slower. */
const STOP_MS = 250;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'loads-only': { type: 'boolean', default: false },
    runs: { type: 'string', default: '1' },
    load: { type: 'string', default: '' },
  },
});
const [build, out] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

/** Nine lessons as on the real site today: the first is finished, and so is the first step of the second. */
function withProgress(html: string): string {
  const from = html.indexOf('<ul class="_EduCourseContentsStudyFrame_contests">', html.indexOf('id="pageContent"'));
  const to = html.indexOf('class="comments"', from);
  const list = html.slice(from, to);
  const lessons = list.split(/(?=<li>\s*<span class="_EduCourseContentsStudyFrame_eduLesson">)/);
  const [open = '', first = '', second = '', ...others] = lessons;
  const last = others.pop() ?? '';
  const end = last.lastIndexOf('</ul>');
  const [lastLesson, close] = [last.slice(0, end), last.slice(end)];
  const more = [others[0], others[1], others[2]].map((lesson = '', index) =>
    lesson
      .replaceAll(/lesson\/\d+/g, `lesson/${String(20 + index)}`)
      .replace(
        /(eduLesson">\s*<a[^>]*>)[^<]*/,
        `$1${['Hashing', 'Dynamic Programming on Trees', 'Flows'][index] ?? ''}`,
      ),
  );
  const finished = first.replaceAll(/\b0 of (\d+)/g, '$1 of $1');
  const begun = second.replace(/\b0 of (\d+)/, '$1 of $1');
  return html.slice(0, from) + [open, finished, begun, ...others, lastLesson, ...more, close].join('') + html.slice(to);
}

/** What is wrong at the width the window has now. */
const faultsOf = (page: Page, cards: 'one' | 'three' | null): Promise<string[]> =>
  page.evaluate(async (wanted) => {
    const faults: string[] = [];
    const frame = '_EduCourseContentsStudyFrame_';
    const lessons = [...document.querySelectorAll(`#pageContent ul.${frame}contests > li`)];
    const box = (element: Element): DOMRect => element.getBoundingClientRect();
    const firstTop = lessons[0] ? box(lessons[0]).top : NaN;
    const inFirstRow = lessons.filter((lesson) => Math.abs(box(lesson).top - firstTop) < 1);
    if (wanted === 'three' && inFirstRow.length < 3) faults.push(`${inFirstRow.length} cards in the first row, not 3`);
    if (wanted === 'one' && inFirstRow.length !== 1) faults.push(`${inFirstRow.length} cards in the first row, not 1`);
    if (document.documentElement.scrollWidth > innerWidth) faults.push('the page scrolls sideways');
    for (const lesson of lessons) {
      const link = lesson.querySelector(`span.${frame}eduLesson > a`);
      const name = link?.textContent.trim() ?? 'a lesson without a name';
      const parts = {
        number: '[data-oc-edu-step-name]',
        bar: '[data-oc-edu-step-progress]',
        Theory: `a.${frame}theoryLink`,
        Practice: `a.${frame}practiceLink`,
      };
      const rows = [...lesson.querySelectorAll(`ul.${frame}progresses > li:has(a.${frame}theoryLink)`)];
      if (!rows.length) faults.push(`${name}: no steps`);
      for (const [part, selector] of Object.entries(parts)) {
        const found = rows.map((row) => row.querySelector(selector));
        if (found.includes(null)) faults.push(`${name}: a step has no ${part}`);
        const lefts = new Set(found.flatMap((element) => (element ? Math.round(box(element).left * 2) / 2 : [])));
        if (lefts.size > 1) faults.push(`${name}: ${part} starts at ${[...lefts].join(' and ')} px`);
        if (part === 'number' && link && [...lefts].some((left) => left < box(link).left - 0.5))
          faults.push(`${name}: a step starts left of the title`);
      }
      for (const row of rows) {
        const cells = Object.values(parts).flatMap((selector) => row.querySelector(selector) ?? []);
        const middles = cells.map((cell) => (box(cell).top + box(cell).bottom) / 2);
        if (Math.max(...middles) - Math.min(...middles) > 1.5 || box(row).height > 40)
          faults.push(`${name}: a step takes a second line`);
        for (const [index, cell] of cells.entries()) {
          const next = cells[index + 1];
          if (box(cell).right > (next ? box(next).left : box(lesson).right) + 0.5)
            faults.push(`${name}: two parts of a step share space`);
        }
      }
    }
    const target = document.querySelector('.oc-edu-summary__target');
    if (!target) faults.push('no button to go on with the course');
    else if (target.scrollWidth > target.clientWidth) faults.push('the text of the button is cut');
    const feet = inFirstRow.map((lesson) => lesson.querySelector(`a.${frame}practiceResultsLink`));
    if (new Set(feet.map((foot) => foot && Math.round(box(foot).top))).size > 1)
      faults.push('the Practice results links of the first row do not stand on one line');
    const addresses = (root: ParentNode): string =>
      [...root.querySelectorAll(`#pageContent ul.${frame}contests a`)].map((a) => a.getAttribute('href')).join(' ');
    const raw = await (await fetch(location.href)).text();
    if (addresses(document) !== addresses(new DOMParser().parseFromString(raw, 'text/html')))
      faults.push('a link has another address than Codeforces gave it, or another place');
    return [...new Set(faults)];
  }, cards);

/** The answer for a page, cut at its stops. Only the content is cut: the head of the page draws nothing. */
function piecesOf(path: string, html: string): string[] {
  const body = html.indexOf('id="pageContent"') - '<div '.length;
  const cuts = (STOPS[path] ?? []).flatMap((stop) =>
    [...html.matchAll(new RegExp(stop.source, 'g'))]
      .map(({ index }) => index)
      .filter((index) => index >= body)
      .slice(0, stop.global ? undefined : 1),
  );
  const ends = [...new Set(cuts)].sort((a, b) => a - b);
  if (ends.length < 5) throw new Error(`${path} has ${String(ends.length)} of its stops, so nothing would be tested`);
  return [...ends, html.length].map((end, index) => html.slice(index === 0 ? 0 : ends[index - 1], end));
}

/** Sends the pages of the mirror in pieces. The browser asks it in place of the mirror, so the address stays the same. */
async function startPieces(): Promise<{ readonly origin: string; close: () => void }> {
  const server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', labOrigin());
      const html = await (await fetch(url)).text();
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      for (const piece of piecesOf(url.pathname, html)) {
        response.write(piece);
        await pause(STOP_MS);
      }
      response.end();
    })().catch((error: unknown) => {
      console.error(error);
      response.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () => server.close(),
  };
}

/** Runs before the page's own scripts and keeps every layout shift with the elements that moved. */
const RECORD_SHIFTS = `(() => {
  if (window !== top) return;
  window.ocShifts = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.hadRecentInput || entry.value < 0.0001) continue;
      // The site's script writes the time zone into its line at the bottom, so the site's own "(f1)." behind it moves.
      const isTextBehindServerTime = ({ node }) => node?.nodeType === 3 && /^\\s*\\(\\w+\\)\\.\\s*$/.test(node.data) && node.parentElement?.closest('#footer') && /^\\s*Server time/.test(node.parentElement.textContent);
      if (entry.sources.length > 0 && entry.sources.every(isTextBehindServerTime)) continue;
      const inBar = entry.sources.length > 0 && entry.sources.every(({ node }) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.oc-nav'));
      window.ocShifts.push((inBar ? 'top bar ' : '') + entry.value.toFixed(4) + ' at ' + Math.round(entry.startTime) + ' ms: ' + entry.sources.map(({ node, previousRect, currentRect }) =>
        ((node?.id || node?.className || (node?.nodeName + ' in ' + (node?.parentElement?.id || node?.parentElement?.className || node?.parentElement?.nodeName))) ?? '?') + ' ' + [previousRect, currentRect].map((r) => [r.left, r.top, r.width, r.height].map(Math.round).join(' ')).join(' to ')).join(', '));
    }
  }).observe({ type: 'layout-shift', buffered: true });
})();`;

async function shiftsOf(
  context: BrowserContext,
  path: string,
  theme: string,
  width: number,
  cpu: number,
  piecesOrigin: string | null,
): Promise<string[]> {
  const { page } = await openLabPage(context, path, theme, async (blank) => {
    await blank.setViewportSize({ width, height: 900 });
    await blank.addInitScript(RECORD_SHIFTS);
    const session = await context.newCDPSession(blank);
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    // The service worker of Codeforces answers from the second load on, and a page route never sees what it fetches.
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    if (piecesOrigin !== null)
      await blank.route(
        (url) => url.pathname === path,
        (route) => route.continue({ url: route.request().url().replace(labOrigin(), piecesOrigin) }),
      );
  });
  const shifts = (await page.evaluate('window.ocShifts')) as string[];
  const drawn = await page.evaluate(() =>
    [...document.querySelectorAll('ul._EduCourseContentsStudyFrame_contests, table._EduCoursesViewPage_courses')].some(
      (part) => part.getBoundingClientRect().height > 0,
    ),
  );
  if (!drawn) throw new Error(`${path} shows no course at ${String(width)} px, so the load proves nothing`);
  const answerMs = await page.evaluate(() => {
    const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return load ? load.responseEnd - load.responseStart : 0;
  });
  if (piecesOrigin !== null && answerMs < 4 * STOP_MS)
    throw new Error(
      `${path} came in ${String(Math.round(answerMs))} ms, so not in pieces, and the load proves nothing`,
    );
  await page.close();
  return shifts;
}

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
const fails: string[] = [];
const pieces = await startPieces();
/** Loads with a shift, of all loads of that kind. */
const loads: Record<string, string> = {};
/** Moves inside the top bar. They are the same on every page of the site, so they say nothing about the Edu pages. */
const barMoves = new Set<string>();
try {
  // Names of functions that a build step adds to code sent to the page.
  await lab.context.addInitScript('globalThis.__name = (f) => f');
  for (const course of options['loads-only'] ? [] : (['saved', 'nine lessons'] as const)) {
    if (course === 'nine lessons')
      await lab.context.route(`**${COURSE}**`, async (route) => {
        const answer = await route.fetch();
        await route.fulfill({ response: answer, body: withProgress(await answer.text()) });
      });
    for (const theme of THEMES) {
      const { page } = await openLabPage(lab.context, COURSE, theme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(200);
        const faults = await faultsOf(page, width === 360 ? 'one' : width >= 1440 ? 'three' : null);
        fails.push(...faults.map((fault) => `${course}, ${theme}, ${String(width)} px: ${fault}`));
        if (out && [360, 1024, 1440].includes(width))
          await screenshot(page, join(out, `${course.replace(' ', '-')}-${theme}-${String(width)}.png`), {
            full: true,
          });
      }
      await page.close();
    }
  }
  await lab.context.unroute(`**${COURSE}**`);
  for (const load of LOADS)
    for (const path of [COURSE, COURSES])
      for (const theme of THEMES)
        for (const width of SHIFT_WIDTHS) {
          const name = `${path}, ${theme}, ${String(width)} px, ${load.name}`;
          if (!new RegExp(options.load).test(name)) continue;
          const runs = Number(options.runs);
          let moved = 0;
          for (let run = 0; run < runs; run += 1) {
            const shifts = await shiftsOf(
              lab.context,
              path,
              theme,
              width,
              load.cpu,
              load.inPieces ? pieces.origin : null,
            );
            for (const shift of shifts.filter((entry) => entry.startsWith('top bar ')))
              barMoves.add(`${String(width)} px: ${shift.replace(/ at \d+ ms/, '')}`);
            const ofPage = shifts.filter((entry) => !entry.startsWith('top bar '));
            if (ofPage.length > 0) moved += 1;
            fails.push(...ofPage.map((shift) => `${name}: layout shift ${shift}`));
          }
          loads[name] = `${String(moved)} of ${String(runs)}`;
        }
} finally {
  pieces.close();
  await lab.close();
}
console.log(
  JSON.stringify(
    {
      ok: fails.length === 0,
      build,
      loadsThatMoved: loads,
      movesInTheTopBar: [...barMoves],
      fails: [...new Set(fails)],
    },
    null,
    1,
  ),
);
process.exit(fails.length ? 1 : 0);
