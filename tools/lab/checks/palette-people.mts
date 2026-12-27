/**
 * Checks the people of the palette with invented friends: a friend is found by the first letters before anybody knows
 * more than the handle, the details then fill the row and no row moves, a typing error still finds the friend, and a
 * star that Codeforces saved is in the friend list and in the people cache at once. This script answers `user.info`,
 * the handle search and the friend request in place of the mirror. Exits with an error when a part fails.
 *
 * pnpm exec tsx tools/lab/checks/palette-people.mts <lab build> [theme] [directory for pictures]
 */
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const [build, theme = 'overclock-dark', pictures] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const FRIENDS = ['Shub.Lab_1', 'Quiet_Owl9', 'aria.stone'];
const [FRIEND = ''] = FRIENDS;
const STRANGERS = ['shub_stranger1', 'shub_stranger2', 'quiet_stranger3'];
const NAME = 'Shubham Kapoor';
/** Codeforces answers in 300 to 900 ms, the mirror in a few. */
const ANSWER_MS = 700;
/** By then the handle search has answered (it leaves 200 ms after the last key) and the details have not. */
const STRANGERS_SHOWN_MS = 550;
const ITEM = '.oc-palette__item';
const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const faults: string[] = [];
const expect = (isTrue: boolean, fault: string): void => {
  if (!isTrue) faults.push(fault);
};

const asked: string[] = [];
let handleSearchMs = 0;
let owner = '';

/**
 * The daily refresh of the friends may run at the same time. It names the owner, the request for the rows does not. The
 * rows take what the refresh brings, so one request is for them and no handle is in two.
 */
function expectOneRequest(when: string): void {
  const forRows = asked.filter((handles) => !handles.toLowerCase().split(';').includes(owner));
  const handles = asked.flatMap((request) => request.split(';'));
  const twice = [...FRIENDS, ...STRANGERS].filter((name) => handles.filter((handle) => handle === name).length > 1);
  expect(
    forRows.length === 1 && twice.length === 0,
    `${when} the details took ${String(forRows.length)} requests: ${asked.join(' | ')}`,
  );
}

async function answerPeople(context: BrowserContext): Promise<void> {
  await context.route(/\/api\/user\.info/, async (route) => {
    const handles = (new URL(route.request().url()).searchParams.get('handles') ?? '').split(';');
    asked.push(handles.join(';'));
    await new Promise((done) => setTimeout(done, ANSWER_MS));
    const result = handles.map((handle) => ({
      handle,
      rating: 1712,
      ...(handle === FRIEND ? { firstName: 'Shubham', lastName: 'Kapoor', avatar: PICTURE } : {}),
    }));
    await route.fulfill({ json: { status: 'OK', result } });
  });
  await context.route(/\/data\/handles/, async (route) => {
    await new Promise((done) => setTimeout(done, handleSearchMs));
    const typed = (new URL(route.request().url()).searchParams.get('q') ?? '').toLowerCase();
    const found = [...FRIENDS, ...STRANGERS].filter((handle) => handle.toLowerCase().includes(typed));
    await route.fulfill({
      contentType: 'text/plain',
      body: found
        .map(
          (handle) =>
            `${handle}|${handle}|<span title="Expert ${handle}" class="rated-user user-blue">${handle}</span>`,
        )
        .join('\n'),
    });
  });
  await context.route(/\/data\/friend\b/, (route) => route.fulfill({ json: { success: 'true' } }));
}

/** What `storage.local` holds under `key`. */
async function stored(context: BrowserContext, key: string): Promise<unknown> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return worker.evaluate(async (name) => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { local: { get(key: string): Promise<Record<string, unknown>> } } };
    };
    return (await chrome.storage.local.get(name))[name];
  }, key);
}

interface DrawnRow {
  readonly text: string;
  readonly box: string;
  readonly hasPicture: boolean;
}

const readRows = (page: Page): Promise<DrawnRow[]> =>
  page.locator(ITEM).evaluateAll((rows) =>
    rows.map((row) => {
      const { x, y, width, height } = row.getBoundingClientRect();
      return {
        text: row.textContent.trim(),
        box: [x, y, width, height].map(Math.round).join(' '),
        hasPicture: row.querySelector('.oc-palette__tile.is-person img') !== null,
      };
    }),
  );

const rowOf = (rows: readonly DrawnRow[], handle: string): DrawnRow | undefined =>
  rows.find(({ text }) => text.includes(handle));

async function type(page: Page, text: string): Promise<void> {
  const field = page.locator('.oc-palette input');
  await field.fill('');
  await field.pressSequentially(text, { delay: 30 });
}

const shoot = async (page: Page, name: string): Promise<void> => {
  if (pictures) await page.screenshot({ path: join(pictures, `${theme}-${name}.png`) });
};

async function checkSearch(page: Page): Promise<void> {
  owner = await page.evaluate((handles) => {
    const link = document.querySelector('.lang-chooser a[href^="/profile/"]');
    const name = (link?.textContent ?? '').trim().toLowerCase();
    localStorage.setItem('oc-friend-list', JSON.stringify({ owner: name, readAt: Date.now(), handles }));
    return name;
  }, FRIENDS);
  await page.reload();
  await page.waitForTimeout(1500);

  await page.keyboard.press('Control+k');
  await page.waitForSelector('.oc-palette input');
  await page.waitForTimeout(1500);
  asked.length = 0;
  await type(page, 'shub');
  await page.waitForTimeout(80);
  const early = rowOf(await readRows(page), FRIEND);
  expect(early !== undefined, '"shub" does not show the friend at once');
  expect(early?.text.includes('Friend') ?? false, 'the row does not say Friend');
  expect(asked.length === 0, 'a request left before the typing stopped');
  await shoot(page, '1-at-once');

  await page.waitForTimeout(STRANGERS_SHOWN_MS);
  const before = await readRows(page);
  await page
    .waitForFunction((name) => document.querySelector('.oc-palette')?.textContent.includes(name), NAME, {
      timeout: 5000,
    })
    .catch(() => undefined);
  const after = await readRows(page);
  const filled = rowOf(after, FRIEND);
  expect(filled?.text.includes(NAME) ?? false, 'the real name did not come');
  expect(filled?.hasPicture ?? false, 'the picture did not come');
  expect(
    before.map(({ box }) => box).join() === after.map(({ box }) => box).join(),
    'a row moved when the details came',
  );
  expectOneRequest('at the first search');
  await shoot(page, '2-filled');

  // A handle search slower than the first details: friend and stranger still go into one request.
  handleSearchMs = 900;
  asked.length = 0;
  await type(page, 'quie');
  await page.waitForTimeout(4500);
  expect(asked.join().includes('quiet_stranger3'), 'the stranger of a slow handle search has no details');
  expectOneRequest('with a slow handle search');
  handleSearchMs = 0;

  await type(page, 'shbu.lab');
  await page.waitForTimeout(400);
  expect(rowOf(await readRows(page), FRIEND) !== undefined, 'a typing error hides the friend');
  await shoot(page, '3-typing-error');
  if (!pictures) return;
  await page.setViewportSize({ width: 360, height: 740 });
  await type(page, 'shub');
  await page.waitForTimeout(1500);
  await shoot(page, '4-narrow');
}

async function checkStar(context: BrowserContext, page: Page): Promise<void> {
  await page.waitForTimeout(1500);
  const star = await page.evaluate(() => {
    const shown = [...document.querySelectorAll<HTMLImageElement>('.userbox img.friendStar')].find(
      (image) => image.style.display !== 'none',
    );
    const handle = (document.querySelector('.userbox a.rated-user')?.textContent ?? '').trim();
    const adds = shown?.classList.contains('addFriend') ?? false;
    shown?.click();
    return { handle, adds, wasShown: shown !== undefined };
  });
  expect(star.wasShown && star.handle !== '', 'the profile has no star, so nothing was checked');
  await page.waitForTimeout(1200);
  const list = await page.evaluate(() => localStorage.getItem('oc-friend-list') ?? '');
  const isListed = list.toLowerCase().includes(`"${star.handle.toLowerCase()}"`);
  expect(isListed === star.adds, 'the star did not change the friend list at once');
  const saved = (await stored(context, 'people')) as
    { readonly people: Readonly<Record<string, { readonly sources: readonly string[] }>> } | undefined;
  const person = saved?.people[star.handle.toLowerCase()];
  expect(person?.sources.includes('visited') ?? false, 'the open profile is not in the people cache');
  expect((person?.sources.includes('friend') ?? false) === star.adds, 'the star did not reach the people cache');
  expect(saved?.people[FRIEND.toLowerCase()] !== undefined, 'the details that came were not kept');
}

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
try {
  await answerPeople(lab.context);
  const { page } = await openLabPage(lab.context, '/problemset', theme);
  await checkSearch(page);
  await page.close();
  const { page: profile } = await openLabPage(lab.context, '/profile/tourist', theme);
  await checkStar(lab.context, profile);
} finally {
  await lab.close();
}

for (const fault of faults) console.log(`FAULT ${fault}`);
console.log(`${build}, ${theme}: ${String(faults.length)} faults`);
if (faults.length) process.exitCode = 1;
