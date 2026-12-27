/**
 * Checks the list of talks, `/usertalk` (D272), with invented rows. A click never leaves the page: it is written down.
 *
 * Work (once, in Overclock Dark): a press anywhere in a row opens its message, the picture, the handle, a link in the
 * text and the star keep their own press, Tab reaches each of them with a name and a visible ring, Enter and Space
 * press the star once, the search finds a person, and a list with a hidden column shows its heads on a phone too.
 * "Dialogues" takes none of the row styles.
 * Looks (every theme of `--themes`): at 1440, 1024, 390 and 360 px each text reaches 4.5:1, nothing leaves the page or
 * lies over another part, the star, Reply and the time stand at one place in all rows, and the search of a phone shares
 * the line of the tabs where it fits.
 *
 * pnpm exec tsx tools/lab/checks/talks-list.mts <lab build> [--themes a,b | --themes none] [--no-work]
 */
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { serveTalksList, TALKS, type TalksListRequests } from '../talks-list-page.mts';

const THEME = 'overclock-dark';
const WIDTHS = [1440, 1024, 390, 360];
const PHONE = 390;
const ROW = '.usertalks tr[data-oc-talk-row]';
const STAR = 'td > span[data-oc-icon]';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' }, 'no-work': { type: 'boolean' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes === 'none' ? [] : (options.themes?.split(',') ?? PALETTE_THEMES.map(({ id }) => id));

const faults: string[] = [];
let judged = 0;
function rule(holds: boolean, words: string): void {
  judged += 1;
  if (!holds) faults.push(words);
}

interface Desk extends TalksListRequests {
  readonly page: Page;
}

async function open(context: BrowserContext, path: string, theme: string, width: number): Promise<Desk> {
  let requests: TalksListRequests = { opened: [], posts: [] };
  const { page } = await openLabPage(context, path, theme, async (tab) => {
    await tab.setViewportSize({ width, height: 844 });
    requests = await serveTalksList(tab);
  });
  return { page, ...requests };
}

/** What `act` opened, after the time a page load needs to start. */
async function openedBy({ page, opened }: Desk, act: () => Promise<void>): Promise<string> {
  opened.length = 0;
  await act();
  await page.waitForTimeout(250);
  return opened.join(', ');
}

async function pressesOfTheStar(page: Page): Promise<number> {
  return page.evaluate(() => Number(document.body.dataset.checkStarPresses ?? 0));
}

async function pointer(context: BrowserContext, width: number): Promise<void> {
  const desk = await open(context, '/usertalk', THEME, width);
  const { page } = desk;
  await page.evaluate(() => {
    for (const star of document.querySelectorAll('img.starredUserTalk'))
      star.addEventListener('click', () => {
        document.body.dataset.checkStarPresses = String(Number(document.body.dataset.checkStarPresses ?? 0) + 1);
      });
  });
  const row = page.locator(ROW).nth(0);
  rule((await page.locator(ROW).count()) === TALKS.length, `${width}: not every talk is a row of the list`);
  const at = async (words: string, x: number, y: number, goal: string): Promise<void> => {
    const got = await openedBy(desk, () => row.click({ position: { x, y } }));
    rule(got === goal, `${width}: a press ${words} opens "${got}"`);
  };
  const box = await row.boundingBox();
  if (!box) throw new Error('the row has no box');
  await at('beside the message', box.width * 0.6, box.height - 12, '/usertalk?talk=1');
  await at('at the left end', 3, box.height / 2, '/usertalk?talk=1');
  await at('at the right end', box.width - 3, box.height - 4, '/usertalk?talk=1');
  const parts: readonly (readonly [words: string, selector: string, goal: string])[] = [
    ['on the picture', '[data-oc-col=author] .avatar > a img', '/profile/lab_friend'],
    ['on the handle', '[data-oc-col=author] a.rated-user', '/profile/lab_friend'],
    ['on a link in the message', '.talk-text a', '/contest/4/submission/1'],
    ['on Reply', "a[href^='?talk=']", '/usertalk?talk=1'],
  ];
  for (const [words, selector, goal] of parts) {
    const got = await openedBy(desk, () => row.locator(selector).click());
    rule(got === goal, `${width}: a press ${words} opens "${got}"`);
  }
  const got = await openedBy(desk, () => row.locator(STAR).click());
  rule(got === '', `${width}: a press on the star opens "${got}"`);
  rule((await pressesOfTheStar(page)) === 1, `${width}: the star got ${await pressesOfTheStar(page)} presses, not 1`);

  const phoneHead = page.locator('.usertalks tr[data-oc-talk-head]');
  const headBox = await phoneHead.boundingBox();
  rule(
    width === PHONE ? headBox !== null && headBox.height <= 1 : (headBox?.height ?? 0) > 20,
    `${width}: the head row is ${headBox?.height} px high`,
  );
  await page.locator('.usertalks img.closed, .usertalks [data-oc-icon=search]').locator('visible=true').first().click();
  const field = page.locator('.usertalks .filter input');
  await field.pressSequentially('setter');
  await page.waitForTimeout(500);
  const shown = await page.locator(`${ROW}:visible`).count();
  rule(shown === 2, `${width}: the search for "setter" shows ${shown} rows, not 2`);
  const fieldBox = await field.boundingBox();
  rule(
    !!fieldBox && fieldBox.x >= 0 && fieldBox.x + fieldBox.width <= width,
    `${width}: the search field leaves the page`,
  );
  await page.close();
}

async function keys(context: BrowserContext): Promise<void> {
  const desk = await open(context, '/usertalk', THEME, 1440);
  const { page } = desk;
  await page.evaluate(() => {
    for (const star of document.querySelectorAll('img.starredUserTalk'))
      star.addEventListener('click', () => {
        document.body.dataset.checkStarPresses = String(Number(document.body.dataset.checkStarPresses ?? 0) + 1);
      });
  });
  await page.locator(`${ROW} .avatar a`).first().focus();
  await page.keyboard.press('Shift+Tab');
  const stops: string[] = [];
  for (let stop = 0; stop < 5; stop += 1) {
    await page.keyboard.press('Tab');
    const { name, ring } = await page.evaluate(() => {
      const part = document.activeElement as HTMLElement;
      return {
        name: part.getAttribute('aria-label') ?? (part.textContent.trim() || (part.getAttribute('href') ?? '')),
        ring: [getComputedStyle(part), getComputedStyle(part, '::after')].some(
          (style) =>
            (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none',
        ),
      };
    });
    stops.push(name);
    rule(ring, `Tab: "${name}" shows no focus`);
    if (name === 'Star') {
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      const presses = await pressesOfTheStar(page);
      rule(presses === 2, `Enter and Space press the star ${presses} times, not 2`);
    }
    if (name === 'Reply') {
      const got = await openedBy(desk, () => page.keyboard.press('Enter'));
      rule(got === '/usertalk?talk=1', `Enter on Reply opens "${got}"`);
    }
  }
  const goal = ['/profile/lab_friend', 'lab_friend', 'this submission', 'Star', 'Reply'];
  rule(stops.join() === goal.join(), `Tab goes ${stops.join(', ')}`);
  await page.close();
}

/** Codeforces hides a column by a click with Ctrl and Alt on its head. */
async function hiddenColumn(context: BrowserContext): Promise<void> {
  const { page } = await open(context, '/usertalk', THEME, 1440);
  // The event itself: on a Mac a click with Ctrl held opens the context menu.
  await page
    .locator('.usertalks th[data-oc-col=message]')
    .dispatchEvent('click', { bubbles: true, ctrlKey: true, altKey: true });
  await page.waitForTimeout(400);
  rule(!(await page.locator(`${ROW} .talk-text`).first().isVisible()), 'the message column does not hide');
  await page.setViewportSize({ width: PHONE, height: 844 });
  await page.waitForTimeout(400);
  const height = (await page.locator('.usertalks tr[data-oc-talk-head]').boundingBox())?.height ?? 0;
  rule(height > 20, `with a hidden column the head row of a phone is ${height} px high`);
  await page.close();
}

async function dialogues(context: BrowserContext, width: number): Promise<void> {
  const { page } = await open(context, '/usertalks', THEME, width);
  const state = await page.evaluate(() => ({
    rows: document.querySelectorAll('.usertalks td.talk-text').length,
    marks: document.querySelectorAll('.usertalks [data-oc-talk-row], .usertalks [data-oc-talk-head]').length,
    pictures: [...document.querySelectorAll('.usertalks .avatar img')].filter((image) => image.checkVisibility())
      .length,
    raised: [...document.querySelectorAll('.usertalks td a')].filter((link) => getComputedStyle(link).zIndex !== 'auto')
      .length,
    padded: [...document.querySelectorAll('.usertalks .avatar')].filter((part) =>
      parseFloat(getComputedStyle(part).paddingLeft),
    ).length,
    own: [...document.querySelectorAll('.usertalks td.talk-text')].filter((cell) =>
      getComputedStyle(cell, '::before').content.includes('You'),
    ).length,
  }));
  rule(state.rows === TALKS.length, `Dialogues, ${width}: ${state.rows} rows`);
  const { marks, pictures, raised, padded, own } = state;
  rule(
    marks + pictures + raised + padded + own === 0,
    `Dialogues, ${width}: row styles leak, ${JSON.stringify(state)}`,
  );
  await page.close();
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = `(() => {
  const faults = []; let judged = 0;
  const rule = (holds, words) => { judged += 1; if (!holds) faults.push(words); };
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (colors) => { for (const color of ['white', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = (rgb) => rgb.map((p) => p / 255).map((p) => (p <= 0.04045 ? p / 12.92 : ((p + 0.055) / 1.055) ** 2.4)).reduce((sum, p, i) => sum + p * [0.2126, 0.7152, 0.0722][i], 0);
  const groundOf = (el) => { const list = []; for (let part = el; part; part = part.parentElement) list.unshift(getComputedStyle(part).backgroundColor); return list; };
  const contrast = (ground, color) => { const a = light(paint(ground)), b = light(paint([...ground, color])); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const root = document.querySelector('.usertalks');
  const name = (el) => el.tagName + ' "' + el.textContent.trim().slice(0, 30) + '"';
  for (const el of root.querySelectorAll('*')) {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.closest('tr[data-oc-talk-head]')?.getBoundingClientRect().height <= 1) continue;
    const isWritten = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
    if (!isWritten || parseFloat(getComputedStyle(el).fontSize) === 0) continue;
    const ratio = contrast(groundOf(el), getComputedStyle(el).webkitTextFillColor);
    rule(ratio >= 4.5, name(el) + ' has ' + ratio.toFixed(2) + ':1');
  }
  const rows = [...root.querySelectorAll('tr[data-oc-talk-row]')];
  const boxes = (selector) => rows.map((row) => row.querySelector(selector).getBoundingClientRect());
  const isOne = (list) => Math.max(...list) - Math.min(...list) <= 0.5;
  const stars = boxes('td > span[data-oc-icon]'), replies = boxes("a[href^='?talk=']"), times = boxes('[data-oc-talk-status] > span');
  rule(isOne(stars.map((box) => box.left)), 'the stars stand at different places');
  rule(isOne(replies.map((box) => box.left)), 'the Reply buttons stand at different places');
  rule(isOne(rows.map((row) => row.querySelector('td:not([data-oc-talk-self]) > .avatar > div > a').getBoundingClientRect().left)), 'the handles start at different places');
  rule(isOne(times.map((box) => box.right)), 'the times end at different places');
  rows.forEach((row, at) => {
    const edge = row.getBoundingClientRect();
    const person = row.querySelector('td:not([data-oc-talk-self]) > .avatar');
    const picture = person.querySelector('img').getBoundingClientRect(), handle = person.querySelector(':scope > div > a').getBoundingClientRect();
    rule(picture.width === 40 && picture.height === 40 && picture.top >= edge.top && picture.bottom <= edge.bottom, 'the picture of row ' + at + ' is not whole');
    rule(document.elementFromPoint(picture.x + 20, picture.bottom - 3)?.closest('.avatar') === person, 'the picture of row ' + at + ' is covered');
    rule(handle.left >= picture.right + 4 && handle.right <= stars[at].left, 'the handle of row ' + at + ' lies over another part');
    rule(stars[at].right <= replies[at].left + 0.5 && replies[at].right <= times[at].left + 0.5, 'the star, Reply and the time of row ' + at + ' lie over each other');
    const dot = getComputedStyle(person, '::before'), isMarked = row.hasAttribute('data-oc-talk-unread');
    rule((dot.display !== 'none') === isMarked && (!isMarked || dot.width === '8px' && dot.height === '8px'), 'row ' + at + ' has the wrong dot');
    // The star begins 4.7 px inside its button.
    rule(!isMarked || stars[at].left + 4.7 - handle.right - 16 >= 8, 'the dot of row ' + at + ' has less room before the star than after the handle');
    const text = row.querySelector('.talk-text').getBoundingClientRect();
    rule(text.right <= stars[at].left || text.top >= stars[at].bottom - 4, 'the message of row ' + at + ' lies over the star');
    rule(edge.left >= 0 && edge.right <= innerWidth, 'row ' + at + ' leaves the page');
  });
  if (innerWidth < 480) {
    const search = [...root.querySelectorAll('[data-oc-icon=search], img.closed')].find((el) => el.checkVisibility())?.getBoundingClientRect();
    const tabs = [...document.querySelectorAll('.oc-head .oc-tab')].map((tab) => tab.getBoundingClientRect());
    const last = tabs.at(-1);
    rule(!!search && Math.abs(search.y + search.height / 2 - last.y - last.height / 2) <= 2, 'the search is not in the line of the tabs');
    rule(!!search && search.left >= last.right && search.right <= innerWidth, 'the search lies over a tab');
  }
  rule(document.documentElement.scrollWidth <= innerWidth, 'the page scrolls sideways');
  return { faults: [...new Set(faults)], judged };
})()`;

async function looks(context: BrowserContext, theme: string): Promise<void> {
  const { page } = await open(context, '/usertalk', theme, WIDTHS[0] ?? 1440);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(350);
    const state: { faults: string[]; judged: number } = await page.evaluate(LOOK);
    judged += state.judged;
    faults.push(...state.faults.map((words) => `${theme}, ${width}: ${words}`));
  }
  await page.close();
}

await ensureMirror();
const start = Date.now();
const lab = await launchLab({
  ...{ build, viewport: { width: 1440, height: 844 }, scale: 1, keepProfile: false, userSettings: false },
});
const { context } = lab;
async function run(name: string, job: () => Promise<void>): Promise<void> {
  await job().catch((error: unknown) => {
    faults.push(`${name} stopped: ${String(error).split('\n').slice(0, 3).join(' ')}`);
  });
}
try {
  if (!options['no-work']) {
    await run('pointer, 1440', () => pointer(context, 1440));
    await run('pointer, phone', () => pointer(context, PHONE));
    await run('keys', () => keys(context));
    await run('a hidden column', () => hiddenColumn(context));
    await run('Dialogues, 1440', () => dialogues(context, 1440));
    await run('Dialogues, phone', () => dialogues(context, PHONE));
  }
  for (const theme of themes) await run(theme, () => looks(context, theme));
} finally {
  await lab.close();
}
console.log(
  `${themes.length} themes, ${judged} rules judged, ${faults.length} faults, ${Math.round((Date.now() - start) / 1000)} s`,
);
for (const words of faults) console.error(words);
if (faults.length) process.exitCode = 1;
