/**
 * Checks problem IDs as letter tiles (D179) on the problemset, a contest's problems and My practice, in Overclock Dark
 * and Light: tiles, numbers and heads on one left edge each, a shape per solve state, no style by letter, the ID as text
 * in a copy, nothing in Classic, one form per table, the tokens, hidden ratings and a switch on the open page. With a
 * second build from before the tiles, Plain must also equal that build pixel for pixel, with the same ID cells.
 * Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/problem-id-tile.mts <lab build> [build without tiles] [folder for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { readFixtureIndex } from '../paths';

const THEMES = ['overclock-dark', 'overclock-light'];
const PRACTICE = '/problemset#oc-practice';
const PLACES = { problemset: '/problemset', contest: '/contest/2294', practice: PRACTICE } as const;
const WANTED = [
  ['4B', 'accepted-problem'],
  ['2294A', ''],
  ['1999G2', 'rejected-problem'],
  ['2031D1', 'accepted-problem'],
] as const;
const HANDLE = (readFixtureIndex().vars.handle ?? '').toLowerCase();
/** On the day of three saved solves: 25 minutes leave a problem open, 10 minutes only look at it. */
const TIMERS = {
  [`timer:1999G2:${HANDLE}`]: { spent: 25 * 60_000, startedAt: Date.parse('2026-12-19T12:00:00') },
  [`timer:2031D1:${HANDLE}`]: { spent: 10 * 60_000, startedAt: Date.parse('2026-12-19T12:30:00') },
};

const [build, before, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (out) mkdirSync(out, { recursive: true });

/** Two loads of one build can differ in a pixel on the edge of an icon. A changed ID changes hundreds. */
const NOISE_PIXELS = 3;

const fails: string[] = [];
const expect = (name: string, isRight: boolean, seen: unknown): void => {
  if (!isRight) fails.push(`${name}: ${JSON.stringify(seen).slice(0, 600)}`);
};

/** Sends a message to the bridge of a lab build and waits for its answer. */
const send = (page: Page, message: Record<string, unknown>): Promise<void> =>
  page.evaluate(
    (sent) =>
      new Promise<void>((done) => {
        addEventListener('message', ({ data }: MessageEvent<{ type?: string } | null>) => {
          if (data?.type === `${String(sent.type)}-ok`) setTimeout(done, 300);
        });
        postMessage(sent, '*');
      }),
    message,
  );

/** The page as the mirror sends it, changed by `change` before the browser parses it. */
async function openChanged(context: BrowserContext, path: string, theme: string, change: (html: string) => string) {
  const isPage = (url: URL): boolean => url.pathname === path;
  let isChanged = false;
  // On the context: from the second visit on, a service worker of the site fetches the page.
  await context.route(isPage, async (route) => {
    const response = await route.fetch();
    isChanged = true;
    return route.fulfill({ response, body: change(await response.text()) });
  });
  const { page } = await openLabPage(context, path, theme);
  await context.unroute(isPage);
  if (!isChanged) throw new Error(`${path} was not changed`);
  return page;
}

/** The first problem rows with the IDs and states of {@link WANTED}. */
function withWantedRows(html: string): string {
  let at = 0;
  return html.replace(
    /<tr(?: class="[^"]*")?>(\s*<td class="id">\s*<a href="[^"]*">\s*)(\w+)/g,
    (whole, middle: string) => {
      const wanted = WANTED[at++];
      return wanted ? `<tr class="${wanted[1]}">${middle}${wanted[0]}` : whole;
    },
  );
}

const measure = (page: Page) =>
  page.evaluate(() => {
    const textLeft = (node: Element): number => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return Math.round(range.getBoundingClientRect().left * 10) / 10;
    };
    const practice = document.querySelector('.oc-practice');
    const seen = [...document.querySelectorAll<HTMLElement>('.oc-problem-tile')].filter(
      (tile) => tile.checkVisibility() && !tile.closest('.oc-practice__open') && (!practice || practice.contains(tile)),
    );
    const head = [...document.querySelectorAll('table.problems th:first-child')].find((th) => th.checkVisibility());
    return {
      headLeft: head ? textLeft(head) : null,
      tiles: seen.map((tile) => {
        const box = tile.getBoundingClientRect();
        const style = getComputedStyle(tile);
        const number = tile.parentElement?.querySelector('.oc-problem-tile__number');
        return {
          text: tile.parentElement?.textContent ?? '',
          label: tile.parentElement?.getAttribute('aria-label') ?? '',
          state: tile.dataset.state ?? '',
          left: Math.round(box.left * 10) / 10,
          width: Math.round(box.width * 10) / 10,
          height: box.height,
          numberLeft: number ? textLeft(number) : null,
          look: {
            background: style.backgroundColor,
            ring: style.boxShadow,
            outline: style.outlineStyle,
            color: style.color,
          },
        };
      }),
      plain: [...document.querySelectorAll('td.id > a')].filter((a) => !a.querySelector('.oc-problem-tile')).length,
    };
  });

type Measured = Awaited<ReturnType<typeof measure>>;

/** Every tile, number and head on its one edge, and one look per state, whatever the letter. */
function checkRail(name: string, { tiles, headLeft, plain }: Measured, hasHead: boolean): void {
  const distinct = (values: readonly unknown[]): unknown[] => [
    ...new Set(values.map((value) => (typeof value === 'object' ? JSON.stringify(value) : value))),
  ];
  expect(`${name}, tiles are drawn`, tiles.length > 2 && plain === 0, [tiles.length, plain]);
  expect(`${name}, one left edge of tiles`, distinct(tiles.map(({ left }) => left)).length === 1, tiles);
  expect(`${name}, one width of tiles`, distinct(tiles.map(({ width }) => width)).join() === '28', tiles);
  expect(`${name}, one height of tiles`, distinct(tiles.map(({ height }) => height)).join() === '20', tiles);
  expect(`${name}, one left edge of numbers`, distinct(tiles.map(({ numberLeft }) => numberLeft)).length === 1, tiles);
  if (hasHead) expect(`${name}, head over tiles`, Math.abs((headLeft ?? 0) - (tiles[0]?.left ?? -9)) <= 1, headLeft);
  for (const state of distinct(tiles.map((tile) => tile.state)))
    expect(
      `${name}, one look for every ${String(state)} letter`,
      distinct(tiles.filter((tile) => tile.state === state).map(({ look }) => look)).length === 1,
      tiles,
    );
  const isClear = (color: string): boolean => /(?:, 0\)|\/ 0\))$/.test(color);
  const isOpaque = (color: string): boolean => /^rgb\(/.test(color) || !/[,/] [\d.]+\)$/.test(color);
  for (const { state, look } of tiles) {
    const shape = [
      isClear(look.background) ? 'no fill' : isOpaque(look.background) ? 'full fill' : 'soft fill',
      look.ring === 'none' ? 'no ring' : 'ring',
      look.outline,
    ].join(', ');
    const wanted = {
      solved: 'full fill, no ring, none',
      tried: 'no fill, ring, none',
      untried: 'soft fill, no ring, none',
      unsent: 'no fill, no ring, dashed',
    }[state];
    expect(`${name}, the shape of ${state}`, shape === wanted, [shape, look]);
  }
}

const shoot = async (page: Page, name: string): Promise<Buffer> => {
  await page.mouse.move(0, 0);
  return page.screenshot({ animations: 'disabled', ...(out && { path: join(out, `${name}.png`) }) });
};

const setProblemId = (page: Page, problemId: 'tile' | 'plain'): Promise<void> =>
  send(page, { type: 'oc-dev-settings', patch: { problemId } });

const idCells = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...document.querySelectorAll('td.id')].map((cell) => cell.outerHTML));

async function checkTiles(context: BrowserContext, theme: string): Promise<void> {
  const page = await openChanged(context, PLACES.problemset, theme, withWantedRows);
  const problemset = await measure(page);
  checkRail(`problemset, ${theme}`, problemset, true);
  const first = problemset.tiles.slice(0, WANTED.length);
  expect(
    `problemset, ${theme}, the text of an ID`,
    first.map(({ text }) => text).join() === WANTED.map(([id]) => id).join(),
    first,
  );
  const words = '4B, solved|2294A|1999G2, tried, not solved|2031D1, solved';
  expect(`problemset, ${theme}, the accessible name`, first.map(({ label }) => label).join('|') === words, first);
  const copied = await page.evaluate(() => {
    const row = document.querySelectorAll('table.problems tr:has(> td.id)')[1];
    if (row) getSelection()?.selectAllChildren(row);
    const text = getSelection()?.toString() ?? '';
    getSelection()?.removeAllRanges();
    return text;
  });
  expect(`problemset, ${theme}, a copied row`, /^\s*2294A\s/.test(copied), copied);
  await shoot(page, `states-${theme}`);

  const withTokens = await page.evaluate(() => {
    const { style } = document.documentElement;
    style.setProperty('--oc-problem-tile-radius', '1px');
    style.setProperty('--oc-problem-tile-width', '40px');
    const tile = document.querySelector('.oc-problem-tile');
    const seen = tile && [getComputedStyle(tile).borderTopLeftRadius, tile.getBoundingClientRect().width];
    style.removeProperty('--oc-problem-tile-radius');
    style.removeProperty('--oc-problem-tile-width');
    return seen;
  });
  expect(`problemset, ${theme}, tokens of a design system`, withTokens?.join() === '1px,40', withTokens);

  const tiled = await idCells(page);
  await send(page, { type: 'oc-dev-settings', patch: { ratingDisplay: 'shown' } });
  const withRatings = await openChanged(context, PLACES.problemset, theme, withWantedRows);
  const shown = await idCells(withRatings);
  await withRatings.close();
  await send(page, { type: 'oc-dev-settings', patch: { ratingDisplay: 'hidden' } });
  expect(`problemset, ${theme}, an ID says nothing of its rating`, shown.join() === tiled.join(), shown[0]);

  await setProblemId(page, 'plain');
  const plain = await idCells(page);
  const isPlain = plain.every((cell) =>
    /^<td class="id[^"]*" data-oc-col="id">\s*<a href="[^"]*">\s*\w+\s*<\/a>\s*<\/td>$/.test(cell),
  );
  expect(`problemset, ${theme}, a switch to Plain on the open page`, isPlain, plain[0]);
  await setProblemId(page, 'tile');
  expect(
    `problemset, ${theme}, a switch back`,
    (await idCells(page)).join() === tiled.join(),
    (await idCells(page))[0],
  );
  await page.close();

  const mixed = await openChanged(context, PLACES.problemset, theme, (html) => {
    let at = 0;
    return html.replace(/(<td class="id">\s*<a href="[^"]*">\s*)\w+/g, (whole, start: string) =>
      at++ === 20 ? `${start}100` : whole,
    );
  });
  const { tiles } = await measure(mixed);
  const glyphRoom = await mixed.evaluate(() => {
    const cell = document.querySelector('td.id');
    return cell && getComputedStyle(cell).paddingLeft;
  });
  expect(`a table with an ID without a letter, ${theme}`, tiles.length === 0 && glyphRoom === '40px', [
    tiles.length,
    glyphRoom,
  ]);
  await mixed.close();

  const lefts = [];
  for (const [name, change] of [
    ['with states', (html: string) => html],
    ['without states', (html: string) => html.replaceAll(/(?:accepted|rejected)-problem/g, '')],
  ] as const) {
    const contest = await openChanged(context, PLACES.contest, theme, change);
    const seen = await measure(contest);
    checkRail(`contest ${name}, ${theme}`, seen, true);
    lefts.push(seen.tiles[0]?.left);
    await contest.close();
  }
  expect(`contest, ${theme}, one edge with and without states`, lefts[0] === lefts[1], lefts);

  const { page: practice } = await openLabPage(context, PLACES.practice, theme);
  const log = await measure(practice);
  checkRail(`practice, ${theme}`, log, false);
  const states = new Set(log.tiles.map(({ state }) => state));
  expect(
    `practice, ${theme}, its states`,
    ['solved', 'unsent', 'untried'].every((state) => states.has(state)),
    [...states],
  );
  const eyes = await practice.evaluate(() =>
    [...document.querySelectorAll('.oc-practice__row[data-tile]')].map(
      (row) => row.getAttribute('data-state') === 'looked' && row.querySelector('.oc-practice__looked') !== null,
    ),
  );
  expect(`practice, ${theme}, an eye on the looked at row alone`, eyes.filter(Boolean).length === 1, eyes);
  await shoot(practice, `practice-states-${theme}`);
  await practice.close();
}

async function checkClassic(context: BrowserContext): Promise<void> {
  const { page } = await openLabPage(context, PLACES.problemset, 'classic');
  const seen = await page.evaluate(() => ({
    attribute: document.documentElement.hasAttribute('data-oc-problem-id'),
    marked: document.querySelectorAll('td.id .oc-problem-tile, td.id [aria-label], [data-oc-plain-ids]').length,
    rows: document.querySelectorAll('td.id').length,
  }));
  expect('Classic with Tile saved', !seen.attribute && !seen.marked && seen.rows > 0, seen);
  await page.close();
}

interface PlainView {
  readonly picture: Buffer;
  readonly cells: string;
}

/** Every place in Plain. The build from before the tiles knows no such setting and drops it. */
async function plainViews(name: string, folder: string): Promise<Map<string, PlainView>> {
  const views = new Map<string, PlainView>();
  await withLab(name, async (context) => {
    const { page: first } = await openLabPage(context, PLACES.problemset, 'overclock-dark');
    await setProblemId(first, 'plain');
    await first.close();
    for (const theme of THEMES) {
      for (const [place, path] of Object.entries(PLACES)) {
        const { page } = await openLabPage(context, path, theme);
        views.set(`${place}, ${theme}`, {
          picture: await shoot(page, `${folder}-${place}-${theme}`),
          cells: place === 'practice' ? '' : (await idCells(page)).join('\n'),
        });
        await page.close();
      }
    }
  });
  return views;
}

async function withLab(name: string, use: (context: BrowserContext) => Promise<void>): Promise<void> {
  const lab = await launchLab({ build: name, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
  try {
    // Names of functions that a build step adds to code sent to the page.
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    const { page } = await openLabPage(lab.context, PLACES.problemset, 'overclock-dark');
    await send(page, { type: 'oc-dev-import', local: TIMERS });
    await page.close();
    await use(lab.context);
  } finally {
    await lab.close();
  }
}

function changedPixels(a: Buffer, b: Buffer): number {
  const [one, two] = [PNG.sync.read(a), PNG.sync.read(b)];
  if (one.width !== two.width || one.height !== two.height) return Infinity;
  let changed = 0;
  for (let at = 0; at < one.data.length; at += 4)
    if (one.data.readUInt32BE(at) !== two.data.readUInt32BE(at)) changed++;
  return changed;
}

await ensureMirror();
await withLab(build, async (context) => {
  for (const theme of THEMES) await checkTiles(context, theme);
  await checkClassic(context);
});
const compared: Record<string, number> = {};
if (before) {
  const [now, then] = [await plainViews(build, 'plain'), await plainViews(before, 'before')];
  for (const [view, { picture, cells }] of now) {
    const old = then.get(view);
    if (!old) continue;
    compared[view] = changedPixels(picture, old.picture);
    expect(`Plain, ${view}, pixels unlike the build before`, (compared[view] ?? 0) <= NOISE_PIXELS, compared[view]);
    expect(`Plain, ${view}, ID cells unlike the build before`, cells === old.cells, cells.slice(0, 200));
  }
}
console.log(JSON.stringify({ ok: fails.length === 0, build, before, plainPixelsChanged: compared, fails }, null, 1));
process.exit(fails.length ? 1 : 0);
