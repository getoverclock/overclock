/**
 * "Friend of" and "My friends" on the user's own profile: two tiles in the place of one, in every card that shows them.
 * Opens the own profile with long and short numbers, in Dark and Light, with and without a photo, an organization and
 * the "Friend of" line, and once with a friend list that is not known. It fails when a label or a number is cut or
 * runs past its tile, when the two tiles are not of equal size, when the card is higher than without the second tile
 * while the pair fits on one row, when a click in a corner of the tile is not on the link to /friends, when an unknown
 * list shows a number, and when the profile of another person has the tile.
 *
 * pnpm exec tsx tools/lab/checks/profile-friends.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { labOrigin, readFixtureIndex } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const WIDTHS = [1440, 1280, 1024, 768, 390, 360];
const VARIANTS = ['standard', 'quiet', 'compact', 'player'] as const;
const PERSON = 'lab_person';
const PHOTO =
  'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22225%22 height=%22300%22%3E%3Crect width=%22225%22 height=%22300%22 fill=%22%23789%22/%3E%3C/svg%3E';
const handle = readFixtureIndex().vars?.['handle'] ?? '';
if (!handle) throw new Error('the fixtures name no own handle');

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

interface Case {
  readonly name: string;
  readonly friendOf: string | null;
  /** `null`: the list is not known. */
  readonly friends: number | null;
  readonly photo?: boolean;
  readonly organization?: boolean;
  /** Without a rating the card has no "Contests", so the pair starts a row. */
  readonly rated?: boolean;
}
const CASES: readonly Case[] = [
  { name: 'usual', friendOf: '253', friends: 234 },
  { name: 'long', friendOf: '12345', friends: 12_345 },
  { name: 'unknown', friendOf: '253', friends: null },
  { name: 'none', friendOf: '253', friends: 0 },
  { name: 'no-friend-of', friendOf: null, friends: 234 },
  { name: 'no-photo', friendOf: '12345', friends: 12_345, photo: false },
  { name: 'bare', friendOf: '12345', friends: 12_345, photo: false, organization: false },
  { name: 'unrated', friendOf: '253', friends: 234, rated: false },
];

/** The saved own profile as an invented person. */
function invented(html: string, { friendOf, photo = true, organization = true, rated = true }: Case): string {
  const box = html.indexOf('class="userbox"');
  if (box < 0) throw new Error('the saved profile has no user box');
  let page = html.replaceAll(handle, PERSON);
  page = page.replace(/(<div class="title-photo">[\s\S]*?<img[^>]*?src=')[^']*/, (_, start: string) =>
    photo ? start + PHOTO : `${start}/no-title.jpg`,
  );
  if (!rated) page = page.replace(/<li>\s*<img[^>]*rating-24x24[\s\S]*?<\/li>/, '');
  page = page.replace(/(class="main-info [\s\S]*?<div style="font-size: 0\.8em; color: #777;">)[^,<]*/, '$1Lab Person');
  page = organization
    ? page.replace(/(\/ratings\/organization\/\d+">)[^<]*/, '$1Lab University')
    : page.replace(/<div[^>]*>\s*From <a href="\/ratings\/organization\/[\s\S]*?<\/div>/, '');
  return page.replace(/<li>\s*<img[^>]*star_yellow_24[\s\S]*?<\/li>/, (line) =>
    friendOf === null ? '' : line.replace(/\d+(?=\s*users?)/, friendOf),
  );
}

async function open(context: BrowserContext, theme: string, variant: string, lab: Case): Promise<Page> {
  const path = `/profile/${handle}`;
  const { page } = await openLabPage(context, `${path}#oc-pc=${variant}`, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.addInitScript(
      ({ owner, count }) => {
        const list = { owner, readAt: count === null ? 0 : Date.now(), failedAt: Date.now() };
        const handles = Array.from({ length: count ?? 0 }, (_, index) => `friend_${String(index)}`);
        localStorage.setItem('oc-friend-list', JSON.stringify({ ...list, handles }));
      },
      { owner: PERSON, count: lab.friends },
    );
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === path,
      async (route) => {
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: invented(await answer.text(), lab) });
      },
    );
  });
  return page;
}

const read = (page: Page) =>
  page.evaluate(() => {
    const hero = document.querySelector<HTMLElement>('#oc-profile-hero');
    const boxes = [...(hero?.querySelectorAll<HTMLElement>('.oc-my-friends') ?? [])];
    const box = boxes.find((node) => node.checkVisibility());
    const card = box?.closest('.oc-stat-tiles, .oc-card-cells') ? box : undefined;
    const before = card?.previousElementSibling;
    const friendOf = before?.textContent.startsWith('Friend of') ? before : null;
    const sizeOf = (node: Element | null | undefined) => {
      const rect = node?.getBoundingClientRect();
      return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
    };
    /** The text of a tile past the padding of its tile. */
    const cut = [friendOf, card].flatMap((tile) => {
      if (!tile) return [];
      const style = getComputedStyle(tile);
      const right = tile.getBoundingClientRect().right - parseFloat(style.paddingRight) + 0.5;
      const range = document.createRange();
      range.selectNodeContents(tile);
      return Math.max(...[...range.getClientRects()].map((rect) => rect.right)) > right ? [tile.textContent] : [];
    });
    const link = card?.querySelector('a');
    card?.scrollIntoView({ block: 'center' });
    const at = card?.getBoundingClientRect();
    const corners = at
      ? [
          [at.left + 6, at.top + 6],
          [at.right - 6, at.bottom - 6],
        ].map(([x = 0, y = 0]) => document.elementFromPoint(x, y) === link)
      : [];
    window.scrollTo(0, 0);
    const list = card?.parentElement;
    const height = hero?.offsetHeight ?? 0;
    let alone = height;
    if (card && list && friendOf) {
      const classes = list.className;
      card.remove();
      list.classList.remove('oc-stat-tiles-own');
      alone = hero?.offsetHeight ?? 0;
      list.className = classes;
      friendOf.after(card);
    }
    return {
      count: boxes.length,
      number: boxes[0]?.querySelector('[data-oc-late="my-friends"]')?.textContent.trim() ?? null,
      hrefs: boxes.map((node) => node.querySelector('a')?.getAttribute('href')),
      card: sizeOf(card),
      tile: sizeOf(card?.closest('dl')?.firstElementChild),
      friendOf: sizeOf(friendOf),
      cut,
      corners,
      height,
      alone,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

async function judge(context: BrowserContext, theme: string): Promise<void> {
  for (const variant of VARIANTS)
    for (const lab of CASES) {
      if (lab.name !== 'usual' && variant !== 'standard' && !(variant === 'quiet' && lab.name === 'long')) continue;
      const page = await open(context, theme, variant, lab);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(250);
        const look = await read(page);
        const where = `${variant}, ${lab.name}, ${theme}, ${String(width)} px`;
        const number = lab.friends === null ? '' : lab.friends.toLocaleString('en-US');
        expect(look.count > 0, `${where}: no link to the friend list`);
        expect(look.number === number, `${where}: the number is "${String(look.number)}"`);
        expect(
          look.hrefs.every((href) => href === '/friends'),
          `${where}: a link goes to ${String(look.hrefs)}`,
        );
        expect(!look.cut.length, `${where}: cut: ${look.cut.join(', ')}`);
        expect(look.corners.every(Boolean), `${where}: a corner of the tile is not the link`);
        expect(look.sideways <= 0, `${where}: the page scrolls sideways by ${String(look.sideways)} px`);
        if (look.card && look.friendOf) {
          const { card, friendOf } = look;
          expect(
            Math.abs(card.width - friendOf.width) < 1 && Math.abs(card.height - friendOf.height) < 1,
            `${where}: the two tiles are ${friendOf.width.toFixed(0)}x${friendOf.height.toFixed(0)} and ${card.width.toFixed(0)}x${card.height.toFixed(0)} px`,
          );
          const other = look.tile?.width ?? 0;
          expect(Math.abs(card.y - friendOf.y) < 1, `${where}: the two tiles stand on two rows`);
          // The pair shares the place of one tile, or stands in a row of its own where half a tile is too narrow.
          if (card.width < other - 1)
            expect(
              look.height === look.alone,
              `${where}: the card is ${String(look.height)} px high, not ${String(look.alone)}`,
            );
        }
        if (out)
          await page
            .locator('#oc-profile-hero')
            .screenshot({ path: join(out, `${variant}-${lab.name}-${theme}-${String(width)}.png`) });
      }
      await page.close();
    }
  const { page: other } = await openLabPage(context, '/profile/tourist', theme);
  expect((await read(other)).count === 0, `the profile of another person, ${theme}: it has "My friends"`);
  await other.close();
}

await ensureMirror();
await Promise.all(
  ['overclock-dark', 'overclock-light'].map(async (theme) => {
    const lab = await launchLab({
      build,
      viewport: { width: 1440, height: 900 },
      scale: 1,
      keepProfile: false,
      userSettings: false,
      pageScrollbars: true,
    });
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    try {
      await judge(lab.context, theme);
    } finally {
      await lab.close();
    }
  }),
);
for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
