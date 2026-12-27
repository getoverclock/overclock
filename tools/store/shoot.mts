/**
 * Takes the parts of the product that the store pictures show from a lab build, with invented people
 * (./invented-people.ts) and our own problem (./invented-site.ts). Each one is `<out>/<id>.png`, cut at the edges of
 * the part itself, so a page that moved needs no new numbers; `compose.mts` puts them into the pictures. The lab cannot
 * run the store build, which works on codeforces.com only, so the build is a lab build with the home marks of the store.
 *
 *   OC_LAB_PORT=8825 pnpm lab build store-pack --store-logo
 *   OC_LAB_PORT=8825 pnpm exec tsx tools/store/shoot.mts store-pack <out> [id ...]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Locator, Page } from 'playwright';

import { launchLab, openLabPage, openPopup } from '../lab/browser';
import { REPO_DIR } from '../lab/paths';
import { friendList, NEW_RANK, OWNER, replacePeople } from './invented-people';
import {
  CODE,
  LAB_CONTEST,
  PROBLEM_NAME,
  realNamesIn,
  SHOWN_INSTEAD,
  withInventedNames,
  withLaterContests,
  withOwnStatement,
} from './invented-site';

const [build, out, ...only] = process.argv.slice(2);
if (!build || !out) throw new Error('Usage: shoot.mts <lab build> <folder for pictures> [id ...]');

const CONTEST_PROBLEM = `/contest/${String(LAB_CONTEST)}/problem/A`;
const SUBMISSION = 412_860_731;

interface Judging {
  passed: number;
  verdict: 'TESTING' | 'OK';
}

/** Codeforces' answers to a submission, as the site gives them. */
async function answerSubmit(context: BrowserContext, judging: Judging): Promise<void> {
  await context.route(new RegExp(String.raw`/contest/${String(LAB_CONTEST)}/my`), (route) =>
    // The submit box reads the list before it submits too, and a submission that it knew already is not the new one.
    judging.passed === 0
      ? route.fallback()
      : route.fulfill({
          contentType: 'text/html',
          body: `<table><tr data-submission-id="${String(SUBMISSION)}"><td></td></tr></table>`,
        }),
  );
  // Overclock asks for the newest submissions of the person first, and for those of the contest when it is not there.
  await context.route(/\/api\/user\.status/, (route) => route.fulfill({ json: { status: 'OK', result: [] } }));
  // The box follows a submission that it had to look for only when that holds the sent code.
  await context.route('**/data/submitSource', (route) => route.fulfill({ json: { source: CODE } }));
  await context.route(/\/api\/contest\.status/, (route) =>
    route.fulfill({
      json: {
        status: 'OK',
        result: [
          {
            id: SUBMISSION,
            contestId: LAB_CONTEST,
            creationTimeSeconds: Math.floor(Date.now() / 1000),
            problem: { contestId: LAB_CONTEST, index: 'A', name: PROBLEM_NAME },
            author: { members: [{ handle: OWNER.handle }], participantType: 'PRACTICE' },
            programmingLanguage: 'C++23 (GCC 14-64, msys2)',
            verdict: judging.verdict,
            passedTestCount: judging.passed,
            timeConsumedMillis: 46,
            memoryConsumedBytes: 102_400,
          },
        ],
      },
    }),
  );
}

const ownPage = (path: string, html: string): string => {
  const site = path === '/contests' ? withLaterContests(html) : html;
  const page = withInventedNames(path.startsWith(CONTEST_PROBLEM) ? withOwnStatement(site) : site);
  // Rounds with the name of a company. A store picture shows no mark of another company.
  return page.replaceAll(/<tr[^>]*data-contestId="(?:2291|2299)"[^>]*>[\s\S]*?<\/tr>/gi, '');
};

/** Saves the theme as a person who picked it has it, so the page gets the stylesheets of that theme from the start. */
async function saveTheme(context: BrowserContext, theme: string): Promise<void> {
  const { page } = await openPopup(context, theme, 'light');
  await page.waitForTimeout(1000);
  await page.close();
}

const box = (page: Page): Locator => page.locator('.oc-submit').first();

async function writeCode(page: Page, textSize: number): Promise<void> {
  const size = box(page).locator('button', { hasText: /^\d\d$/ });
  while (Number(await size.first().innerText()) < textSize) {
    await box(page).getByText('A+', { exact: true }).click();
    await page.waitForTimeout(80);
  }
  await box(page).locator('textarea').first().fill(CODE);
  await page.waitForTimeout(800);
}

/** Presses Submit and lets the judge pass 22 tests, then all of them. */
async function submitCode(page: Page, judging: Judging): Promise<void> {
  await writeCode(page, 16);
  judging.passed = 22;
  await box(page)
    .getByRole('button', { name: /^Submit/ })
    .first()
    .click();
  await box(page).getByText('Running on test 23').waitFor({ timeout: 40_000 });
  Object.assign(judging, { passed: 41, verdict: 'OK' });
  await page.locator('.oc-result').getByText('Accepted').waitFor({ timeout: 40_000 });
  await page.waitForTimeout(3500);
}

async function searchLantern(page: Page): Promise<void> {
  await page.evaluate((list) => {
    localStorage.setItem('oc-friend-list', list);
  }, friendList());
  await page.reload();
  await page.waitForTimeout(6000);
  await page.keyboard.press('Control+k');
  await page.locator('.oc-palette input').waitFor();
  await page.waitForTimeout(3000);
  await page.locator('.oc-palette input').pressSequentially('lantern', { delay: 40 });
  await page.locator('.oc-palette').getByText('Theo Marlow').waitFor();
  await page.locator('.oc-palette').getByText('Lanterns on the Pier').waitFor();
  await page.waitForTimeout(1500);
}

/** Plays the moment of a new rank from the button on the profile, and waits until it stands still. */
async function playNewRank(page: Page): Promise<void> {
  const context = page.context();
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  // Shown already, so it does not open by itself while the page loads.
  const record = { ...NEW_RANK, last: { ...NEW_RANK.last, shownAt: Date.now() } };
  await worker.evaluate(`chrome.storage.sync.set(${JSON.stringify({ [`rankRecord:${OWNER.handle}`]: record })})`);
  await page.reload();
  // This page learns of the rank, and the card of the next one has the button.
  await page.waitForFunction(() => localStorage.getItem('oc-replay-button-until') !== null);
  await page.reload();
  await page.locator('.oc-pc-relive').getByRole('button').click();
  await page.locator('dialog.oc-rank-up').waitFor();
  await page.waitForTimeout(9000);
}

interface Shot {
  /** The files that this page gives, each with the part of the page that it shows and the space to keep around it,
   * or to leave out when it is below zero. */
  readonly parts: Readonly<Record<string, { readonly selector: string; readonly around?: number }>>;
  readonly path: string;
  readonly theme?: string;
  /** Width and height of the page in CSS pixels. The largest part has to fit in. */
  readonly width: number;
  readonly height: number;
  readonly act?: (page: Page, judging: Judging) => Promise<void>;
}

/** The submit box in one theme, for the picture with three looks. */
const look = (theme: string): Shot => ({
  parts: { [`code-${theme}`]: { selector: '.oc-submit' } },
  path: `${CONTEST_PROBLEM}#oc-layout=column`,
  theme,
  width: 620,
  height: 900,
  act: (page) => writeCode(page, 16),
});

const SHOTS: readonly Shot[] = [
  {
    parts: { submit: { selector: '.oc-submit' }, verdict: { selector: '.oc-result', around: 10 } },
    path: `${CONTEST_PROBLEM}#oc-layout=column`,
    width: 620,
    height: 900,
    act: submitCode,
  },
  {
    parts: { palette: { selector: '.oc-palette', around: -1 } },
    path: '/problemset',
    width: 900,
    height: 700,
    act: searchLantern,
  },
  {
    parts: { contests: { selector: '.oc-contest-mosaic' } },
    path: '/contests#oc-contests=board',
    width: 760,
    height: 900,
    // The large card is the contest that is rated for this person. The first page learns the rating, the next one knows it.
    act: async (page) => {
      await page.reload();
      await page.locator('.oc-contest-mosaic').getByText('Rated for you').first().waitFor();
      await page.waitForTimeout(2500);
    },
  },
  {
    parts: { moment: { selector: 'dialog.oc-rank-up' } },
    path: `/profile/${OWNER.handle}`,
    width: 1152,
    height: 720,
    act: playNewRank,
  },
  look('synthwave-84'),
  look('solarized-light'),
  look('night-owl'),
];

/** Handles of the people who come with the extension itself, which no answer of the mirror holds. */
const packaged = [
  ...readFileSync(join(REPO_DIR, 'src/platforms/codeforces/people/top-people.json'), 'utf8').matchAll(
    /"([\w.-]{3,})"/g,
  ),
].map(([, handle = '']) => handle);

/** Only the visible text: with another name in the data, the extension would sort these rounds as practice. */
async function hideRealRounds(page: Page): Promise<void> {
  await page.evaluate((swaps) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      for (const [real, own] of swaps)
        if (node.nodeValue?.includes(real)) node.nodeValue = node.nodeValue.replaceAll(real, own);
    }
  }, SHOWN_INSTEAD);
}

mkdirSync(out, { recursive: true });
for (const shot of SHOTS) {
  const { parts, path, theme = 'overclock-dark', width, height, act } = shot;
  if (only.length > 0 && !Object.keys(parts).some((id) => only.includes(id))) continue;
  const lab = await launchLab({
    build,
    viewport: { width, height },
    scale: 3,
    keepProfile: false,
    userSettings: false,
  });
  try {
    const realHandles = await replacePeople(lab.context, ownPage);
    await lab.context.route(/\/api\/problemset\.problems/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: withInventedNames(await response.text()) });
    });
    const judging: Judging = { passed: 0, verdict: 'TESTING' };
    await answerSubmit(lab.context, judging);
    await saveTheme(lab.context, theme);
    const { page } = await openLabPage(lab.context, path, theme);
    // Codeforces draws snow behind its pages in December only, and the picture stays all year.
    await page.addStyleTag({
      content: 'html, body { background-image: none !important; } * { caret-color: transparent !important; }',
    });
    await act?.(page, judging);
    await page.mouse.move(0, 0);
    await hideRealRounds(page);
    for (const [id, { selector, around = 0 }] of Object.entries(parts)) {
      const part = page.locator(selector).first();
      await part.evaluate((element) => {
        element.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
      await page.waitForTimeout(500);
      const text = await part.innerText().catch(async () => (await part.textContent()) ?? '');
      const words = text.split(/[^\w.-]+/);
      const handles = [...realHandles(), ...packaged].filter((handle) => words.includes(handle));
      const names = realNamesIn(text);
      const mails = text.match(/[\w.+-]+@[\w-]+\.\w+/g) ?? [];
      const edges = await part.boundingBox();
      if (!edges) throw new Error(`${id}: ${selector} is not on the page`);
      const clip = {
        x: edges.x - around,
        y: edges.y - around,
        width: edges.width + 2 * around,
        height: edges.height + 2 * around,
      };
      await page.screenshot({ path: join(out, `${id}.png`), clip });
      console.log(
        `${id} ${theme} ${String(clip.width)}x${String(clip.height)} | real handles: ${handles.join(' ') || 'none'} | real names: ${names.join(', ') || 'none'} | mail: ${mails.join(' ') || 'none'}`,
      );
      if (handles.length + names.length + mails.length > 0) process.exitCode = 1;
    }
  } finally {
    await lab.close();
  }
}
