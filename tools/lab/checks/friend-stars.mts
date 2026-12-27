/**
 * Checks the friend list on a first visit (D309): three tabs that open at once ask for it once, before the page has asked
 * all of its own requests, and a star that comes 3 seconds late moves no name. In Classic it moves nothing at all.
 * Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/friend-stars.mts <lab build> [folder for pictures]
 */
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';

import { launchLab } from '../browser';
import { labOrigin } from '../paths';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const PATHS = ['/', '/contests', '/contest/2294/standings', '/contest/2294/status', '/blog/entry/159436', '/ratings'];
const WIDTHS = [1440, 360];
const THEMES = ['classic', 'overclock-dark', 'overclock-light'];
const LATE_MS = 3000;
/** This page makes six API calls, 2 seconds apart, so a list that waits for them is late. */
const BUSY_PATH = '/profile/tourist';
const TABS = 3;
const fails: string[] = [];

type Places = Record<string, readonly [x: number, y: number, words: string, isName: boolean]>;

/** The place of every element that is not a star. A string, because tsx wraps named functions in a helper. */
const PLACES = `(() => {
  const places = {};
  for (const element of document.querySelectorAll('body *')) {
    if (element.closest('oc-friend-mark')) continue;
    element.ocId ??= window.ocLastId = (window.ocLastId ?? 0) + 1;
    const { x, y, width, height } = element.getBoundingClientRect();
    if (!width || !height) continue;
    const words = element.localName + ' "' + element.textContent.trim().replace(/\\s+/g, ' ').slice(0, 30) + '"';
    places[element.ocId] = [x + scrollX, y + scrollY, words, element.matches('.rated-user, [data-oc-user]')];
  }
  return places;
})()`;

/** Late stars that a box cuts although the name before them is whole. A name as wide as its table cell leaves no room. */
const CUT_STARS = `(() => [...document.querySelectorAll('oc-friend-mark[data-oc-late] > svg')].flatMap((star) => {
  const name = star.parentElement.previousElementSibling;
  if (!star.checkVisibility() || !name) return [];
  const right = star.getBoundingClientRect().right;
  const end = name.getBoundingClientRect().right;
  for (let box = star.parentElement.parentElement; box; box = box.parentElement) {
    if (!/hidden|clip/.test(getComputedStyle(box).overflowX) || box.localName === 'td') continue;
    const edge = box.getBoundingClientRect().right;
    if (end <= edge + 0.5 && right > edge + 0.5) return [name.textContent + ' in ' + box.localName + '.' + box.className];
  }
  return [];
}))()`;

const urlOf = (path: string, theme: string): string => {
  const url = new URL(path, labOrigin());
  url.searchParams.set('oc-theme', theme);
  return url.href;
};

/** Answers the friends page with every second person of `page`, once `isDue` resolves. */
async function answerFriends(page: Page, isDue: Promise<void>, onAsked: () => void): Promise<void> {
  await page.route(
    ({ pathname }) => pathname === '/friends',
    async (route) => {
      onAsked();
      await isDue;
      const handles: string[] = await page.evaluate(
        `[...new Set([...document.querySelectorAll('a.rated-user')].map((link) => link.textContent.trim()))]`,
      );
      const rows = handles
        .filter((_, at) => at % 2 === 0)
        .map((handle) => `<tr><td><a class="rated-user">${handle}</a></td></tr>`);
      await route.fulfill({
        contentType: 'text/html',
        body: `<div id="pageContent"><table class="datatable">${rows.join('')}</table></div>`,
      });
    },
  );
}

const forgetFriends = (page: Page): Promise<void> =>
  page.evaluate(() => {
    localStorage.removeItem('oc-friend-list');
  });

async function lateStar(context: BrowserContext, theme: string, width: number, path: string): Promise<number> {
  const name = `${theme} ${width} ${path}`;
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 900 });
  const answer = Promise.withResolvers<undefined>();
  const asked = Promise.withResolvers<undefined>();
  await answerFriends(page, answer.promise, () => {
    asked.resolve(undefined);
  });
  await page.goto(urlOf(path, theme));
  await asked.promise;
  await page.waitForTimeout(LATE_MS);
  const before: Places = await page.evaluate(PLACES);
  answer.resolve(undefined);
  await page.waitForFunction(() => document.querySelector('oc-friend-mark'), undefined, { timeout: 10_000 });
  await page.waitForTimeout(700);
  const after: Places = await page.evaluate(PLACES);
  const moved = Object.entries(before).flatMap(([id, [x, y, words, isName]]) => {
    const now = after[id];
    if (!now || (theme !== 'classic' && !isName)) return [];
    const [right, down] = [now[0] - x, now[1] - y];
    return Math.abs(right) > 0.5 || Math.abs(down) > 0.5 ? [`${words} ${right.toFixed(1)}, ${down.toFixed(1)}`] : [];
  });
  const cut: string[] = theme === 'classic' ? [] : await page.evaluate(CUT_STARS);
  if (cut.length) fails.push(`${name}: ${cut.length} late stars are cut: ${[...new Set(cut)].slice(0, 5).join(' | ')}`);
  if (moved.length) fails.push(`${name}: a late star moves ${moved.length} parts: ${moved.slice(0, 4).join(' | ')}`);
  if (out) await page.screenshot({ path: join(out, `${name.replace(/\W+/g, '-')}.png`) });
  await forgetFriends(page);
  await page.close();
  return Object.values(before).filter(([, , , isName]) => isName).length;
}

async function tabsAtOnce(context: BrowserContext): Promise<void> {
  /** For each time the friends were asked: how many API calls the tab had made before. */
  const asked: number[] = [];
  const pages = await Promise.all(Array.from({ length: TABS }, () => context.newPage()));
  for (const page of pages) {
    let calls = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) calls++;
    });
    await answerFriends(page, Promise.resolve(), () => {
      asked.push(calls);
    });
  }
  await Promise.all(pages.map((page) => page.goto(urlOf(BUSY_PATH, 'overclock-dark'), { waitUntil: 'commit' })));
  await pages[0]?.waitForTimeout(20_000);
  console.log(`${TABS} tabs at once: friends asked after ${asked.join(', ')} API calls of the tab`);
  if (asked.length !== 1) fails.push(`${TABS} tabs that open at once ask for the friends ${asked.length} times`);
  if ((asked[0] ?? Infinity) > 1) fails.push(`the first friend list waits for ${asked[0]} API calls of the page`);
  await Promise.all(pages.map((page) => page.close()));
}

const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
try {
  await tabsAtOnce(lab.context);
  const page = await lab.context.newPage();
  await page.goto(urlOf('/problemset', 'classic'));
  await forgetFriends(page);
  await page.close();
  let names = 0;
  for (const theme of THEMES)
    for (const width of WIDTHS) for (const path of PATHS) names += await lateStar(lab.context, theme, width, path);
  console.log(`${names} names judged on ${THEMES.length * WIDTHS.length * PATHS.length} pages`);
} finally {
  await lab.close();
}
for (const fail of fails) console.log(`FAULT ${fail}`);
console.log(`${fails.length} faults`);
if (fails.length) process.exitCode = 1;
