/**
 * Checks which boxes the aside shows to a new user (D208): default settings, on pages as other accounts get them, with
 * "Find user" and with or without "Pay attention". It fails when "Find user" is drawn in any frame while Ctrl K finds
 * people, when a box that Codeforces repeats on many pages shows on a page it does not belong to, when the first box
 * has a hairline over it, and when the aside keeps a column with no box. Then it switches the palette off by the
 * setting and by its flag: the box must show on home, with the label, the field and the button in one row. In Classic it must
 * show and carry no mark of Overclock. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/aside-boxes.mts <lab build> [--pages <ids>] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, type LaunchOptions, launchLab, openLabPage } from '../browser';
import { withFindUser, withoutPayAttention } from '../derived-sidebar';
import { resolvePagePath, selectLabPages } from '../pages';
import { labOrigin, readFixtureIndex } from '../paths';

const PAGES = [
  'home',
  'profile',
  'profile-other',
  'problemset',
  'ratings',
  'contests',
  'blog-entry',
  'blog',
  'help',
  'groups',
  'friends',
  'top',
  'search',
  'recent-actions',
  'settings',
  'gyms',
  'talks',
  'favourites',
];
const THEMES = ['overclock-dark', 'overclock-light'];

/** The repeated boxes the Focused aside keeps, by page. A page that is not named keeps none. */
const REPEATED = ['Pay attention', 'Contests', 'Top rated', 'Top contributors', 'Find user', 'Recent actions'];
const KEPT: Readonly<Record<string, readonly string[]>> = {
  home: ['Contests', 'Top rated', 'Top contributors', 'Recent actions'],
  contests: ['Contests'],
  'blog-entry': ['Recent actions'],
  blog: ['Recent actions'],
};

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { pages: { type: 'string' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const { vars } = readFixtureIndex();
const pages = selectLabPages(options.pages?.split(',') ?? PAGES);
const faults: string[] = [];
let judged = 0;

const LAUNCH: LaunchOptions = {
  build,
  viewport: { width: 1536, height: 864 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
  pageScrollbars: true,
};

/** Saves `settings` over the defaults, as the only settings of the profile. */
async function save(context: BrowserContext, settings: Record<string, unknown>): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(async (next) => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { sync: { set(items: object): Promise<void> } } };
    };
    await chrome.storage.sync.set({ settings: next });
  }, settings);
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const NOTE_FIND_USER = `(function look() {
  const form = document.querySelector('#sidebar .handleForm');
  if (form && form.checkVisibility({ visibilityProperty: true })) document.documentElement.dataset.labFindUser = 'drawn';
  requestAnimationFrame(look);
})()`;

/** Opens a page with the boxes of another account and notes whether "Find user" was drawn in any frame. */
async function open(
  context: BrowserContext,
  path: string,
  theme: string,
  change: (html: string) => string,
): Promise<Page> {
  const { page } = await openLabPage(context, path, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin(),
      async (route) => {
        if (route.request().resourceType() !== 'document' || route.request().frame().parentFrame())
          return route.fallback();
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: change(await answer.text()) });
      },
    );
    await tab.addInitScript({ content: NOTE_FIND_USER });
  });
  return page;
}

const asideOf = (page: Page) =>
  page.evaluate(() => {
    const aside = document.querySelector<HTMLElement>('#sidebar');
    const boxes = [...document.querySelectorAll<HTMLElement>('#sidebar > .sidebox')]
      .filter((box) => box.checkVisibility({ visibilityProperty: true }))
      .map((box) => ({
        title: (box.querySelector('.caption')?.firstChild?.textContent ?? '').replace('\u2192', '').trim(),
        top: box.getBoundingClientRect().top,
        line: parseFloat(getComputedStyle(box).borderTopWidth),
      }))
      .sort((a, b) => a.top - b.top);
    return {
      boxes,
      hasColumn: aside !== null && aside.getBoundingClientRect().width > 0 && aside.checkVisibility(),
      hasOwnPart: aside?.querySelector(':scope > .oc') !== null,
      isUnderOwnPart: [...(aside?.querySelectorAll<HTMLElement>(':scope > .oc') ?? [])].some(
        (part) => part.checkVisibility() && part.getBoundingClientRect().top < (boxes[0]?.top ?? 0),
      ),
      wasDrawn: document.documentElement.dataset.labFindUser === 'drawn',
    };
  });

async function judge(context: BrowserContext, theme: string, aside: 'focused' | 'all'): Promise<void> {
  for (const lab of pages) {
    for (const account of ['with contests ahead', 'with none ahead'] as const) {
      const change = (html: string): string =>
        withFindUser(account === 'with none ahead' ? withoutPayAttention(html) : html);
      const page = await open(context, resolvePagePath(lab, vars), theme, change);
      const { boxes, hasColumn, hasOwnPart, isUnderOwnPart, wasDrawn } = await asideOf(page);
      const where = `${lab.id}, ${theme}, ${aside} aside, ${account}`;
      const titles = boxes.map(({ title }) => title);
      judged++;
      if (titles.includes('Find user')) faults.push(`${where}: "Find user" shows`);
      else if (wasDrawn) faults.push(`${where}: "Find user" was drawn while the page loaded`);
      if (aside === 'focused')
        for (const title of titles)
          if (title !== 'Find user' && REPEATED.includes(title) && !KEPT[lab.id]?.includes(title))
            faults.push(`${where}: "${title}" shows, and belongs to other pages`);
      if (boxes[0] && boxes[0].line > 0 && !isUnderOwnPart)
        faults.push(`${where}: a hairline stands over the first box`);
      if (hasColumn && boxes.length === 0 && !hasOwnPart) faults.push(`${where}: an empty column`);
      if (out && account === 'with none ahead')
        await page.screenshot({ path: join(out, `${lab.id}-${theme}-${aside}.png`) });
      await page.close();
    }
  }
}

/** What is wrong with the box where it stays: it must be drawn, in one row, with parts that do not touch. */
const rowFaults = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const form = document.querySelector<HTMLElement>('#sidebar .handleForm');
    const label = form?.querySelector('label');
    const field = form?.querySelector('input.handleBox')?.getBoundingClientRect();
    const button = form?.querySelector('input[type="submit"]')?.getBoundingClientRect();
    if (!form?.checkVisibility({ visibilityProperty: true }) || !label || !field || !button) return ['does not show'];
    const text = document.createRange();
    text.selectNode(label.firstChild ?? label);
    const words = text.getBoundingClientRect();
    const middles = [field, button, words].map((box) => (box.top + box.bottom) / 2);
    const found: string[] = [];
    if (field.left - words.right < 6) found.push('the label touches the field');
    if (button.left - field.right < 6) found.push('the button touches the field');
    if (Math.max(...middles) - Math.min(...middles) > 2) found.push('the parts are not in one row');
    if (Math.abs(field.height - button.height) > 0.5) found.push('the field and the button have other heights');
    if (field.width < 100) found.push(`the field is ${String(Math.round(field.width))} px wide`);
    if (button.right > form.getBoundingClientRect().right + 0.5) found.push('the button ends past the box');
    return found;
  });

async function judgeKept(context: BrowserContext, theme: string, why: string): Promise<void> {
  const page = await open(context, '/', theme, withFindUser);
  for (const width of [1536, 1100, 360]) {
    await page.setViewportSize({ width, height: 864 });
    await page.waitForTimeout(200);
    judged++;
    for (const fault of await rowFaults(page)) faults.push(`home, ${theme}, ${why}, ${String(width)} px: ${fault}`);
    if (out)
      await page
        .locator('#sidebar .sidebox:has(.handleForm)')
        .screenshot({ path: join(out, `kept-${theme}-${why.replaceAll(' ', '-')}-${String(width)}.png`) })
        .catch(() => undefined);
  }
  await page.close();
}

await ensureMirror();
for (const theme of THEMES) {
  const lab = await launchLab(LAUNCH);
  try {
    await save(lab.context, { theme });
    await judge(lab.context, theme, 'focused');
    await save(lab.context, { theme, asideBlocks: 'all' });
    await judge(lab.context, theme, 'all');

    // An open page follows the switch, both ways, and the next one has it from its first frame.
    const page = await open(lab.context, '/', theme, withFindUser);
    for (const palette of [false, true]) {
      await save(lab.context, { theme, palette });
      const isRight = await page
        .waitForFunction(
          (shown) => document.querySelector('#sidebar .handleForm')?.checkVisibility() === shown,
          !palette,
          { timeout: 5000 },
        )
        .then(() => true)
        .catch(() => false);
      judged++;
      if (!isRight)
        faults.push(`home, ${theme}: an open page does not follow the palette switched ${palette ? 'on' : 'off'}`);
    }
    await page.close();
    await save(lab.context, { theme, palette: false });
    await judgeKept(lab.context, theme, 'palette off');
  } finally {
    await lab.close();
  }
  const flagged = await launchLab({ ...LAUNCH, flags: { off: ['feature:command-palette'], theme } });
  try {
    await judgeKept(flagged.context, theme, 'palette flagged off');
  } finally {
    await flagged.close();
  }
}

const classic = await launchLab(LAUNCH);
try {
  await save(classic.context, { theme: 'classic' });
  const page = await open(classic.context, '/', 'classic', withFindUser);
  judged++;
  const isNative = await page.evaluate(() => {
    const box = document.querySelector('#sidebar .handleForm')?.closest('.sidebox');
    return box?.checkVisibility() && ![...box.attributes].some(({ name }) => name.startsWith('data-oc'));
  });
  if (!isNative) faults.push('home, Classic: "Find user" is not as Codeforces draws it');
  await page.close();
} finally {
  await classic.close();
}

for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
