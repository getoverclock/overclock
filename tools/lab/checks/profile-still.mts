/**
 * No block of a profile moves while its sections load (D108r). Every answer of the API is held until the page stands
 * with its loading shapes, then all come, and every block must keep its place to 1 px while the page fills. The cases:
 * the own profile and other people, with many, a few, one and no rated contests; the default order and three others;
 * 1440, 1024 and 390 px; Dark, Light and Classic. A case fails too when no section was loading at the start or when
 * one never got its data.
 *
 * pnpm exec tsx tools/lab/checks/profile-still.mts <lab build> [--only <text in the name of a case>] [--heights] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page, Route } from 'playwright';

import { ensureMirror, gotoLabPage, launchLab, STORED_PINS, storeAddressPins } from '../browser';
import { labOrigin, readFixtureIndex } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string' }, heights: { type: 'boolean' }, out: { type: 'string' } },
});
const [build] = positionals;
if (options.out) mkdirSync(options.out, { recursive: true });
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const own = readFixtureIndex().vars?.['handle'] ?? '';
if (!own) throw new Error('the fixtures name no own handle');

interface Person {
  readonly name: string;
  readonly handle: string;
  /** The profile and the API answer keep only this many of the last rated contests. */
  readonly contests?: number;
  /** The person never sent a solution. */
  readonly idle?: boolean;
  /** A handle of 24 letters, the longest that Codeforces allows. */
  readonly longHandle?: boolean;
}
const PEOPLE: readonly Person[] = [
  { name: 'own', handle: own },
  { name: 'own-3', handle: own, contests: 3 },
  { name: 'own-0', handle: own, contests: 0 },
  { name: 'own-new', handle: own, contests: 0, idle: true },
  { name: 'many', handle: 'tourist' },
  { name: 'last-60', handle: 'tourist', contests: 60 },
  { name: 'last-12', handle: 'tourist', contests: 12 },
  { name: 'last-1', handle: 'tourist', contests: 1 },
  { name: 'none', handle: 'oc_lab_unrated' },
  { name: 'some', handle: 'Ne_Zha' },
  { name: 'long-handle', handle: 'tourist', longHandle: true },
];
const ORDERS: Readonly<Record<string, string>> = {
  default: '',
  'strengths-first': 'strengths,rating,activity,contests,solved',
  'strengths-third': 'rating,activity,strengths,contests,solved',
  'strengths-last': 'rating,activity,contests,solved,strengths',
};
const WIDTHS = [1440, 1024, 390];

interface Case {
  readonly name: string;
  readonly person: Person;
  readonly order: string;
  readonly width: number;
  readonly theme: string;
}
const CASES: readonly Case[] = WIDTHS.flatMap((width) =>
  PEOPLE.flatMap((person, i) => {
    // The order changes no height, so each person has two of the four orders and each order has five people.
    const orders = Object.entries(ORDERS).filter((_, at) => at % 2 === i % 2);
    const themes = person.name === 'many' || person.name === 'own' ? ['overclock-light', 'classic'] : [];
    return [
      ...orders.map(([name, order]) => ({ name, order, theme: 'overclock-dark' })),
      ...themes.map((theme) => ({ name: 'default', order: '', theme })),
    ].map(({ name, order, theme }) => ({
      name: [person.name, name, String(width), theme].join(' '),
      person,
      order,
      width,
      theme,
    }));
  }),
).filter(({ name }) => name.includes(options.only ?? ''));

/**
 * The saved page or answer of a person under a handle of this case only, because Overclock keeps what it read about a
 * handle. Both places of the rating history, the page and the API, are cut to the same contests.
 */
async function answer(route: Route, { handle, contests = Infinity, idle }: Person, alias: string): Promise<void> {
  const url = new URL(route.request().url());
  const response = await route.fetch({ url: url.href.replace(alias, handle) });
  const text = (await response.text()).replaceAll(handle, alias);
  const cut = (rows: string): string =>
    JSON.stringify(contests ? (JSON.parse(rows) as unknown[]).slice(-contests) : []).replaceAll('</', '<\\/');
  let body = text;
  if (url.pathname.startsWith('/profile/')) body = text.replace(/(?<=data\.push\()\[\s*\[[\s\S]*?\](?=\s*\);)/, cut);
  else if (url.pathname === '/api/user.rating') body = text.replace(/(?<="result":)\[[\s\S]*\]/, cut);
  else if (idle && url.pathname === '/api/user.status') body = '{"status":"OK","result":[]}';
  await route.fulfill({ response, body });
}

interface Blocks {
  readonly tops: Record<string, number>;
  readonly heights: Record<string, number>;
  readonly waiting: string[];
}
const read = (page: Page): Promise<Blocks> =>
  page.evaluate(() => {
    const blocks = [
      ...document.querySelectorAll<HTMLElement>(
        '.oc-profile-hero, .roundbox:has(#usersRatingGraphPlaceholder), ._UserActivityFrame_frame, .oc-pi [data-sec], .oc-pi-bar',
      ),
    ].filter((node) => node.getClientRects().length > 0);
    const named = (value: (box: DOMRect) => number): Record<string, number> =>
      Object.fromEntries(
        blocks.map((node) => [
          node.dataset['sec'] ?? (node.id || (node.classList[0] ?? '')),
          Math.round(value(node.getBoundingClientRect())),
        ]),
      );
    return {
      tops: named((box) => box.top + window.scrollY),
      heights: named((box) => box.height),
      waiting: [...document.querySelectorAll<HTMLElement>('.oc-pi [data-sec]:has(.oc-skeleton)')].map(
        (node) => node.dataset['sec'] ?? '',
      ),
    };
  });

/** What is wrong with a case; nothing when every block kept its place. */
async function faultsOf(context: BrowserContext, lab: Case): Promise<string[]> {
  let letGo = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  const { person, order } = lab;
  const alias = `still_${String(CASES.indexOf(lab))}`.padEnd(person.longHandle ? 24 : 10, '_long_handle');
  const page = await context.newPage();
  await page.setViewportSize({ width: lab.width, height: 900 });
  const session = await context.newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.setBypassServiceWorker', { bypass: true });
  await page.route(
    ({ origin, pathname }) =>
      origin === labOrigin() && (pathname.startsWith('/api/') || pathname === `/profile/${alias}`),
    async (route) => {
      if (route.request().url().includes('/api/')) await released;
      await answer(route, person, alias).catch(() => undefined);
    },
  );
  await page.addInitScript(storeAddressPins, STORED_PINS);
  await gotoLabPage(
    page,
    new URL(`/profile/${alias}?oc-theme=${lab.theme}${order ? `#oc-po=${order}` : ''}`, labOrigin()),
  );
  await page.waitForSelector('.oc-pi-bar');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const start = await read(page);
  letGo();
  const worst = new Map<string, number>();
  let last = start;
  for (let still = 0, tries = 0; still < 8 && tries < 100; tries++) {
    await page.waitForTimeout(100);
    last = await read(page);
    still = last.waiting.length ? 0 : still + 1;
    for (const [name, top] of Object.entries(last.tops)) {
      const by = top - (start.tops[name] ?? top);
      if (Math.abs(by) > Math.abs(worst.get(name) ?? 1)) worst.set(name, by);
    }
  }
  if (options.heights) {
    const sections = Object.keys(start.heights).map(
      (name) => `${name} ${String(start.heights[name])}>${String(last.heights[name])}`,
    );
    console.log(`${lab.name}: ${sections.join(', ')}`);
  }
  if (options.out)
    await page.screenshot({ path: join(options.out, `${lab.name.replaceAll(' ', '-')}.png`), fullPage: true });
  await page.close();
  return [
    ...[...worst].map(([name, by]) => `${name} moved ${String(by)} px`),
    ...(start.waiting.length ? [] : ['no section was loading at the start']),
    ...last.waiting.map((name) => `${name} never got its data`),
  ];
}

await ensureMirror();
const faults: Record<string, string[]> = {};
const queue = [...CASES];
const began = performance.now();
/** All tabs of a browser share one API limit (D278), so each browser has one page at a time, as a person has. */
const BROWSERS = 3;
await Promise.all(
  Array.from({ length: BROWSERS }, async () => {
    const browser = await launchLab({
      build,
      viewport: { width: 1440, height: 900 },
      scale: 1,
      keepProfile: false,
      userSettings: false,
    });
    await browser.context.addInitScript('globalThis.__name = (f) => f');
    for (let next = queue.shift(); next; next = queue.shift()) {
      const found = await faultsOf(browser.context, next);
      if (found.length) faults[next.name] = found;
    }
    await browser.close();
  }),
);
const failed = Object.keys(faults).length;
console.log(
  JSON.stringify(
    { ok: failed === 0, cases: CASES.length, failed, seconds: Math.round((performance.now() - began) / 1000), faults },
    null,
    1,
  ),
);
process.exitCode = failed ? 1 : 0;
