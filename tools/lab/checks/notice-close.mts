/**
 * Checks the cross that hides a message (D254): the line of the site on home, with the words of a real one and with a
 * long one, and the note on a changed statement of a problem. In every built-in theme, at 1440 and 360 px: the cross is
 * a round button of 32 px in the vertical middle of its box, no text runs under it, its icon reaches 3:1, the box ends
 * at the edges of the page's content and nothing scrolls sideways. The pointer and the keyboard each change its look,
 * and Enter presses it once. In Classic its place and size are Codeforces' own. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/notice-close.mts <lab build> [--themes a,b] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { launchLab, openLabPage } from '../browser';
import { SITE_NOTICE_WORDS, withSiteNotice } from '../derived-boxes';
import { labOrigin } from '../paths';

const WIDTHS = [1440, 360] as const;
const TABS = 5;
const ICON_FLOOR = 3;
const CASES = [
  { name: 'message', path: '/', cross: '.infobar-close', change: withSiteNotice },
  {
    name: 'long message',
    path: '/',
    cross: '.infobar-close',
    change: (html: string) => withSiteNotice(html).replace(SITE_NOTICE_WORDS, `${SITE_NOTICE_WORDS} `.repeat(3)),
  },
  {
    name: 'changed statement',
    path: '/problemset/problem/4/A',
    cross: '.diff-notifier-close',
    change: (html: string) =>
      html.replace(/style="display: none; (?=[^>]*class="alert alert-info diff-notifier")/, 'style="'),
  },
] as const;
type Case = (typeof CASES)[number];

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, themes: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const themes = options.themes?.split(',') ?? PALETTE_THEMES.map((theme) => theme.id);

const faults: string[] = [];
let judged = 0;

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = (selector: string): string => `(() => {
  const cross = document.querySelector(${JSON.stringify(selector)});
  const box = cross.parentElement;
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const painted = (colors) => {
    for (const color of ['white', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); }
    return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (rgb) => rgb.map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
    .reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
  const at = cross.getBoundingClientRect(), around = box.getBoundingClientRect();
  const ground = [];
  for (let part = box; part; part = part.parentElement) ground.unshift(getComputedStyle(part).backgroundColor);
  const style = getComputedStyle(cross);
  const [low, high] = [light(painted(ground)), light(painted([...ground, style.color]))].sort((a, b) => a - b);
  const words = document.createRange();
  words.selectNodeContents(box);
  words.setEndBefore(cross);
  const content = document.querySelector('#pageContent').getBoundingClientRect();
  return {
    size: [at.width, at.height], radius: parseFloat(style.borderRadius), fontSize: style.fontSize,
    offMiddle: at.top + at.height / 2 - around.top - around.height / 2,
    inset: around.right - at.right,
    under: [...words.getClientRects()].some((line) => line.width > 0 && line.right > at.left && line.left < at.right && line.bottom > at.top && line.top < at.bottom),
    contrast: (high + 0.05) / (low + 0.05),
    leftGap: around.left - content.left,
    sideways: document.documentElement.scrollWidth - innerWidth,
    shadow: getComputedStyle(box.firstElementChild).textShadow,
    ground: style.backgroundColor, outline: style.outlineStyle, name: cross.getAttribute('aria-label'),
  };
})()`;
interface Look {
  readonly size: readonly [number, number];
  readonly radius: number;
  readonly fontSize: string;
  readonly offMiddle: number;
  readonly inset: number;
  readonly under: boolean;
  readonly contrast: number;
  readonly leftGap: number;
  readonly sideways: number;
  readonly shadow: string;
  readonly ground: string;
  readonly outline: string;
  readonly name: string | null;
}
const look = (page: Page, item: Case) => page.evaluate<Look>(LOOK(item.cross));

async function judge(page: Page, theme: string, item: Case): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const seen = await look(page, item);
    const where = `${theme}, ${item.name}, ${String(width)} px`;
    const rule = (holds: boolean, words: string): void => {
      judged += 1;
      if (!holds) faults.push(`${where}: ${words}`);
    };
    rule(
      seen.size.every((side) => Math.abs(side - 32) < 0.5),
      `the cross is ${seen.size.join(' by ')} px, not 32`,
    );
    rule(seen.radius >= 16, 'the cross is not round');
    rule(Math.abs(seen.offMiddle) <= 1, `the cross is ${seen.offMiddle.toFixed(1)} px off the middle`);
    rule(seen.inset >= 6 && seen.inset <= 12, `the cross ends ${seen.inset.toFixed(1)} px from the edge`);
    rule(!seen.under, 'text runs under the cross');
    rule(seen.shadow === 'none', `the words have the shadow ${seen.shadow}`);
    rule(seen.contrast >= ICON_FLOOR, `the icon has ${seen.contrast.toFixed(2)}:1`);
    rule(
      item.path !== '/' || Math.abs(seen.leftGap) <= 1,
      `the box starts ${seen.leftGap.toFixed(1)} px off the content`,
    );
    rule(seen.sideways <= 0, `the page scrolls ${String(seen.sideways)} px sideways`);
    if (out && (width === 360 || theme.startsWith('overclock')))
      await page
        .locator(item.cross)
        .locator('..')
        .screenshot({ path: join(out, `${theme}-${item.name.replaceAll(' ', '-')}-${String(width)}.png`) });
  }
  const rest = await look(page, item);
  const cross = page.locator(item.cross);
  await cross.hover();
  await page.waitForTimeout(250);
  if ((await look(page, item)).ground === rest.ground) faults.push(`${theme}, ${item.name}: no look under the pointer`);
  await page.mouse.move(0, 0);
  await cross.evaluate((element) => {
    element.addEventListener(
      'click',
      (event) => {
        event.stopImmediatePropagation();
        element.dataset['pressed'] = `${element.dataset['pressed'] ?? ''}x`;
      },
      { capture: true },
    );
  });
  await page.keyboard.press('Tab');
  await cross.focus();
  const focused = await look(page, item);
  if (focused.outline === 'none') faults.push(`${theme}, ${item.name}: no ring at the keyboard's focus`);
  if (focused.name !== 'Close message') faults.push(`${theme}, ${item.name}: the cross has no name`);
  await page.keyboard.press('Enter');
  if ((await cross.getAttribute('data-pressed')) !== 'x')
    faults.push(`${theme}, ${item.name}: Enter does not press it once`);
}

const lab = await launchLab({ build, viewport: { width: WIDTHS[0], height: 900 }, scale: 2, keepProfile: false });
const openCase = async (theme: string, item: Case): Promise<Page> => {
  const { page } = await openLabPage(lab.context, item.path, theme, async (tab) => {
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin(),
      async (route) => {
        if (route.request().resourceType() !== 'document' || route.request().frame().parentFrame())
          return route.fallback();
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: item.change(await answer.text()) });
      },
    );
  });
  return page;
};
try {
  const jobs = themes.flatMap((theme) => CASES.map((item) => ({ theme, item })));
  await Promise.all(
    Array.from({ length: TABS }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const page = await openCase(job.theme, job.item);
        await judge(page, job.theme, job.item);
        await page.close();
      }
    }),
  );
  for (const item of CASES) {
    const page = await openCase('classic', item);
    const seen = await look(page, item);
    if (parseFloat(seen.fontSize) < 14 || seen.radius > 0)
      faults.push(`classic, ${item.name}: the cross is not Codeforces' own`);
    await page.close();
  }
} finally {
  await lab.close();
}
console.log(`${String(themes.length)} themes, ${String(judged)} rules judged, ${String(faults.length)} faults`);
for (const fault of faults) console.log(`  ${fault}`);
if (faults.length) process.exitCode = 1;
