/**
 * Checks the card at the top of the ratings of an organization (D227). The pages of other organizations are the lab
 * page of one organization with another option chosen. For each one: which parts the card has, no empty part, no part
 * past its edge, the list and the card at one height in every frame, and at 1440 x 900 at least 8 people on the first
 * screen. The page of a school has no picture, people, count, map or "Nearby". Then the switch of Customize gives the
 * plain head, and the group opens the box with its members. Exits with an error when a rule breaks.
 *
 * It needs `pnpm lab derive-friends` and `pnpm lab derive-ratings` once.
 *
 * pnpm exec tsx tools/lab/checks/organization-card.mts <lab build> [--widths <px,px>] [--themes <ids>] [--only <ids>]
 *   [--cpu <rate>] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { saveSettings } from '../bar-style';
import { launchLab, openLabPage } from '../browser';
import { labOrigin, readFixtureIndex } from '../paths';

interface Card {
  readonly id: string;
  /** The option of Codeforces; one that the page does not have is added to it. */
  readonly name: string;
  readonly people?: number;
  readonly type: string | null;
  readonly line: boolean;
  /** The labels of the rows, in their order. */
  readonly rows: readonly string[];
  readonly photo: boolean;
  readonly school?: boolean;
}

const STUDIED = 'Studied here';
const MADE = 'Made here';
const FINALS = 'ICPC World Finals';
const CARDS: readonly Card[] = [
  { id: 'full', name: 'IIT Delhi', type: 'Technical university', line: true, rows: [STUDIED], photo: true },
  { id: 'itmo', name: 'ITMO University', type: 'University', line: true, rows: [FINALS], photo: true },
  { id: 'company', name: 'Google', type: 'Tech company', line: true, rows: ['Founded by', MADE], photo: false },
  {
    id: 'most',
    name: 'Moscow State University',
    type: 'University',
    line: true,
    rows: [FINALS, STUDIED, MADE],
    photo: true,
  },
  { id: 'half', name: 'Telkom University', type: 'University', line: false, rows: [], photo: true },
  {
    id: 'side-photo',
    name: 'Indian Institute of Technology Madras',
    type: 'Technical university',
    line: true,
    rows: [STUDIED, MADE],
    photo: true,
  },
  { id: 'no-photo', name: 'KCST Kuwait', type: 'College', line: false, rows: [], photo: false },
  { id: 'only-name', name: 'Riverside Coding Club', people: 3, type: null, line: false, rows: [], photo: false },
  {
    id: 'long-name',
    name: 'VNR VJIET',
    type: 'Technical university',
    line: false,
    rows: [],
    photo: true,
  },
  {
    id: 'school',
    name: 'Nanjing Foreign Language School',
    type: 'School',
    line: false,
    rows: [],
    photo: false,
    school: true,
  },
  { id: 'school-line', name: 'USACO', people: 12, type: 'Olympiad', line: true, rows: [], photo: false, school: true },
];

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    widths: { type: 'string', default: '1440,1024,390' },
    themes: { type: 'string', default: 'overclock-dark,overclock-light' },
    only: { type: 'string' },
    cpu: { type: 'string', default: '1' },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const only = options.only?.split(',');
const themes = options.themes.split(',');
const widths = options.widths.split(',').map(Number);
const cards = CARDS.filter(({ id }) => !only || only.includes(id));
const faults: string[] = [];
const measured: Record<string, string> = {};
let judged = 0;

const { vars } = readFixtureIndex();
const LAB_PAGE = `/ratings/organization/${String(vars.organization)}`;
const pathOf = ({ id }: Card): string => `/ratings/organization/oc-${id}`;

/** Serves the lab page of an organization under the address of a card, with the option of that card chosen. */
async function serveCards(context: BrowserContext): Promise<void> {
  const page = await (await fetch(`${labOrigin()}${LAB_PAGE}`)).text();
  await context.route(
    ({ pathname }) => pathname.startsWith('/ratings/organization/oc-'),
    async (route) => {
      const card = CARDS.find((candidate) => pathOf(candidate) === new URL(route.request().url()).pathname);
      const start = page.indexOf('<select name="organizationId"');
      const end = page.indexOf('</select>', start);
      const list = page.slice(start, end).replace(/ selected(?:="[^"]*")?/u, '');
      const name = card?.name ?? '';
      const option = new RegExp(`<option value="(\\d+)"([^>]*)>(\\s*${name}\\s*, \\d+)`, 'u');
      const chosen = option.test(list)
        ? list.replace(option, '<option value="$1"$2 selected="selected">$3')
        : `${list}<option value="999999" selected="selected">${name}, ${String(card?.people ?? 1)}</option>`;
      await route.fulfill({
        body: page.slice(0, start) + chosen + page.slice(end),
        contentType: 'text/html; charset=utf-8',
      });
    },
  );
}

/** Notes in every frame how high the card is and where the list starts. */
const NOTE_FRAMES = `(() => {
  globalThis.__name = (named) => named;
  globalThis.__cardFrames = [];
  const note = () => {
    const card = document.querySelector('.oc-org-card');
    const list = document.querySelector('.ratingsDatatable');
    if (card && list && card.checkVisibility({ visibilityProperty: true }) && getComputedStyle(card.firstElementChild).display === 'flex' && getComputedStyle(card).borderRadius !== '0px')
      globalThis.__cardFrames.push([card.getBoundingClientRect().height, list.getBoundingClientRect().top + scrollY,
        card.querySelector('.oc-place-head__title').getBoundingClientRect().top + scrollY].map(Math.round).join(' '));
    requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
})()`;

const look = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('.oc-org-card');
    if (!card) return null;
    const shown = (selector: string): HTMLElement[] =>
      [...card.querySelectorAll<HTMLElement>(selector)].filter((part) => part.checkVisibility());
    const box = card.getBoundingClientRect();
    const parts = shown('.oc-place-head__title, .oc-place-head__fact, .oc-org-card__line, .oc-org-card__row');
    // A person who does not fit into the line of a row stands under it, where the row hides them.
    const isHiddenByRow = (part: HTMLElement): boolean => {
      const row = part.closest('dd')?.getBoundingClientRect();
      return row !== undefined && part.getBoundingClientRect().top >= row.bottom;
    };
    // The smallest distance from a line of text to the upper and the lower edge.
    const range = document.createRange();
    const inner = shown('.oc-loc-value-name, .oc-place-head__fact, .oc-org-card__line, .oc-org-card__item')
      .filter((part) => !isHiddenByRow(part))
      .flatMap((part) => {
        range.selectNodeContents(part);
        const text = range.getBoundingClientRect();
        return [text.top - box.top, box.bottom - text.bottom];
      });
    const rows = [...document.querySelectorAll('.ratingsDatatable tr')].filter(
      (row) => row.querySelector('.rated-user') && row.getBoundingClientRect().bottom <= innerHeight,
    );
    return {
      height: Math.round(box.height),
      inner: Math.round(Math.min(...inner)),
      facts: shown('.oc-place-head__fact').map((part) => part.textContent.trim()),
      line: shown('.oc-org-card__line')[0]?.textContent ?? null,
      rows: shown('.oc-org-card__row > dt').map((part) => part.textContent),
      photo: shown('.oc-place-picture').length > 0,
      empty: shown('.oc-place-head__fact, .oc-org-card__body *:not(br)').filter((part) => !part.textContent.trim())
        .length,
      past: parts.filter((part) => part.getBoundingClientRect().right > box.right).map((part) => part.textContent),
      peopleInView: rows.length,
      boxes: [...document.querySelectorAll<HTMLElement>('[data-oc-place-box]')].map((part) => part.dataset.ocPlaceBox),
      sideways: shown('.oc-org-card__top, .oc-org-card__body, .oc-place-head__main').filter(
        (part) => part.scrollWidth > part.clientWidth + 1,
      ).length,
      frames: (globalThis as unknown as { __cardFrames: string[] }).__cardFrames,
    };
  });

async function open(context: BrowserContext, card: Card, theme: string) {
  const loaded = await openLabPage(context, pathOf(card), theme, async (tab) => {
    await tab.addInitScript({ content: NOTE_FRAMES });
    const session = await context.newCDPSession(tab);
    await session.send('Emulation.setCPUThrottlingRate', { rate: Number(options.cpu) });
  });
  await loaded.page.waitForTimeout(300);
  return loaded;
}

async function judge(context: BrowserContext, card: Card, theme: string, width: number): Promise<void> {
  const fault = (text: string): void => {
    faults.push(`${card.id}, ${theme}, ${String(width)} px: ${text}`);
  };
  const { page, pageErrors } = await open(context, card, theme);
  const seen = await look(page);
  judged++;
  // A script of Codeforces itself now and then fails on a lab page, without Overclock too.
  for (const error of pageErrors.filter((text) => !text.includes('/js/codeforces.js')))
    fault(`an error on the page: ${error}`);
  if (!seen) {
    fault('there is no card');
    await page.close();
    return;
  }
  measured[`${card.id} ${String(width)}`] =
    `${String(seen.height)} px high, text ${String(seen.inner)} px from the edge, ${String(seen.peopleInView)} people in view`;
  if (card.type !== null && seen.facts[0] !== card.type) fault(`the first fact is ${String(seen.facts[0])}`);
  if ((seen.line !== null) !== card.line) fault(`the line is ${seen.line === null ? 'missing' : 'there'}`);
  if (seen.rows.join() !== card.rows.join()) fault(`has the rows ${seen.rows.join(', ') || 'none'}`);
  // A phone has no room for a photo at the side.
  const hasPhoto = card.photo && !(card.id === 'side-photo' && width < 640);
  if (seen.photo !== hasPhoto) fault(`the photo is ${seen.photo ? '' : 'not '}there`);
  if (seen.inner < 12) fault(`text is ${String(seen.inner)} px from the edge of the card`);
  if (seen.empty > 0) fault(`${String(seen.empty)} parts are empty`);
  if (seen.past.length > 0) fault(`past the edge: ${seen.past.join(', ')}`);
  if (seen.sideways > 0) fault(`${String(seen.sideways)} parts are wider than the card`);
  if (width >= 1440 && seen.peopleInView < 8) fault(`only ${String(seen.peopleInView)} people are on the first screen`);
  // One order on every page, whether the boxes come from the last visit or from the list.
  const order = ['friends', 'ranks', 'map', 'nearby', 'family'];
  const boxes = seen.boxes.map((name) => order.indexOf(name ?? ''));
  if (boxes.some((at, index) => at < (boxes[index - 1] ?? 0))) fault(`the side has the order ${seen.boxes.join(', ')}`);
  if (card.school) {
    if (seen.facts.some((text) => /people$|^Since/u.test(text))) fault(`says ${seen.facts.join(', ')}`);
    if (seen.boxes.some((name) => name === 'map' || name === 'nearby' || name === 'family'))
      fault(`has the boxes ${seen.boxes.join(', ')}`);
  }
  if (new Set(seen.frames).size !== 1) fault(`moves: ${[...new Set(seen.frames)].join(' then ') || 'no frame'}`);
  if (out)
    await page.screenshot({ path: join(out, `${card.id}-${theme.replace('overclock-', '')}-${String(width)}.png`) });
  await page.close();
}

/** Off: the plain head with the place and the counts. The open page follows the switch at once. */
async function judgeSwitch(context: BrowserContext, theme: string): Promise<void> {
  const [card] = CARDS;
  if (!card) return;
  const fault = (text: string): void => {
    faults.push(`switch, ${theme}: ${text}`);
  };
  judged++;
  await saveSettings(context, { organizationCard: false });
  // The first page tells the site's own storage, which the next one reads before its first paint.
  await (await open(context, card, theme)).page.close();
  const { page } = await open(context, card, theme);
  const off = await look(page);
  if (off?.photo !== false || off.line !== null || off.rows.length > 0) fault('the card keeps its parts');
  if ((off?.height ?? 0) > 70) fault(`the plain head is ${String(off?.height)} px high`);
  if (new Set(off?.frames).size !== 1) fault(`moves: ${[...new Set(off?.frames)].join(' then ')}`);
  if (out) await page.screenshot({ path: join(out, `off-${theme.replace('overclock-', '')}.png`) });
  await saveSettings(context, { organizationCard: true });
  await page.waitForTimeout(500);
  if (!(await look(page))?.photo) fault('the open page does not get its photo back');
  await page.close();
}

/** The group of the card opens the box with its members. */
async function judgeGroup(context: BrowserContext, theme: string): Promise<void> {
  judged++;
  for (const card of CARDS.filter(({ id }) => id === 'full' || id === 'company')) {
    const { page } = await open(context, card, theme);
    await page.locator('.oc-org-card__group').click({ timeout: 3000 });
    const box = page.locator("[data-oc-place-box='family']");
    await box.waitFor({ timeout: 5000 }).catch(() => undefined);
    const rows = await box.locator('.oc-place-row').count();
    if (rows <= 5) faults.push(`group of ${card.id}, ${theme}: shows ${String(rows)} members`);
    if (out) await page.screenshot({ path: join(out, `group-${card.id}-${theme.replace('overclock-', '')}.png`) });
    await page.close();
  }
}

for (const width of widths) {
  const lab = await launchLab({
    build,
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    await serveCards(lab.context);
    for (const theme of themes) {
      for (const card of cards) await judge(lab.context, card, theme, width);
      if (width >= 1024 && width === Math.max(...widths) && !only) {
        await judgeGroup(lab.context, theme);
        await judgeSwitch(lab.context, theme);
      }
    }
  } finally {
    await lab.close();
  }
}

const ok = faults.length === 0 && judged > 0;
console.log(JSON.stringify({ ok, judged, measured, faults }, null, 2));
process.exit(ok ? 0 : 1);
