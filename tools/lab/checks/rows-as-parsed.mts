/**
 * Checks that the rows of a long table of submissions are painted in their last form while the page is still parsed.
 * The parser is stopped twice inside the table, as a slow computer or connection does: after a language, and after a
 * row further down. Everything painted then must be there: the words of the heads, the short languages, and the "Show
 * test" button of each failed verdict, which must open its test. No painted row may change its height or place until
 * the page is complete. The standings of a finished and of a running round, with hacks written into some rows, are
 * stopped in a row with hacks: no column or row may move after its first paint, the hacks stand whole under the score
 * in the first frame of their row, and a copied row has them once. At the end the check writes hack cells itself, as a
 * live refresh would. Codeforces has no such refresh in the pages we saved. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/rows-as-parsed.mts <lab build> [folder for pictures]
 */
import { join } from 'node:path';

import { ensureMirror, launchLab } from '../browser';
import { withHacks, withRoundRunning } from '../derived-round';
import { labOrigin } from '../paths';
import { saveLook } from './saved-look.mts';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const PATH = '/contest/2294/status';
const STANDINGS_PATH = '/contest/2294/standings';
const STOPS = ['language', 'row'] as const;
const CPU_RATE = 6;
const fails: string[] = [];

/** Puts a script that the server holds back into the language cell of the eighth row and after the twentieth row. */
function withStops(html: string): string {
  const rows = html.split(/(?=<tr data-submission-id=)/);
  const stop = (name: string): string => `<script src="/oc-stop-${name}.js"></script>`;
  rows[8] = (rows[8] ?? '').replace(/(\([^()]*msys2\)|C\+\+\d+ \([^()]*\))/, `$1${stop('language')}`);
  rows[20] = (rows[20] ?? '').replace(/<\/tr>/, `</tr>${stop('row')}`);
  const page = rows.join('');
  for (const name of STOPS) if (!page.includes(stop(name))) throw new Error(`No place for the stop "${name}"`);
  return page;
}

/** A string, because tsx wraps named functions in a helper that the page does not have. */
const WATCH = `(() => {
  if (window !== top) return;
  const seen = (window.ocRows = { bare: 0, long: 0, frames: 0, moves: [], places: {}, heads: [] });
  const watch = () => {
    const rows = [...document.querySelectorAll('.status-frame-datatable tr[data-submission-id]')];
    if (rows.length && rows[0].checkVisibility()) {
      seen.frames++;
      const heads = [...rows[0].closest('table').rows[0].cells].map((cell) => cell.innerText.trim()).join(', ');
      if (seen.heads.at(-1) !== heads) seen.heads.push(heads);
      for (const row of rows) {
        const wrapper = row.querySelector('.submissionVerdictWrapper');
        if (wrapper && /^(?!.*pretest).* on test \\d+\\s*$/s.test(wrapper.textContent) && !row.querySelector('.oc-show-test')) seen.bare++;
        const language = row.querySelector('td[data-oc-col="lang"]');
        if (language && /\\(/.test(language.textContent) && !language.hasAttribute('data-oc-short-language')) seen.long++;
      }
      // The last painted row may still get cells, so it is measured once another one follows it.
      for (const row of rows.slice(0, -1)) {
        const box = row.getBoundingClientRect();
        const place = Math.round(box.top + scrollY) + ' px, ' + Math.round(box.height) + ' px high';
        const id = row.getAttribute('data-submission-id');
        if (seen.places[id] && seen.places[id] !== place) seen.moves.push(rows.indexOf(row) + 1 + ': ' + seen.places[id] + ' to ' + place);
        seen.places[id] = place;
      }
    }
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
})()`;

/** Hacks by row. The parser is stopped in the last of these rows, after its hack cell. */
const HACKS = { 2: [100, 10], 3: [12, 13], 8: [2, 1], 20: [9, 2] } as const;
const CUT_ROW = 20;

/** Every place that the columns and rows of the standings had, and what was wrong with the hacks, frame by frame. */
const WATCH_STANDINGS = `(() => {
  if (window !== top) return;
  const seen = (window.ocStandings = { columns: [], rows: {}, moves: [], hacks: [] });
  const wrong = (text) => { if (!seen.hacks.includes(text)) seen.hacks.push(text); };
  const watch = () => {
    const table = document.querySelector('table.standings');
    const rows = [...(table?.querySelectorAll('tr[participantid]') ?? [])];
    if (rows.length && table.checkVisibility()) {
      const left = table.getBoundingClientRect().left;
      const places = [...table.rows[0].cells].map((cell) => {
        const box = cell.getBoundingClientRect();
        return box.width ? cell.innerText.trim().split(/\\s/)[0] + ' ' + Math.round(box.left - left) + '+' + Math.round(box.width) : 'hidden';
      }).join(', ');
      if (seen.columns.at(-1) !== places) seen.columns.push(places);
      rows.forEach((row, index) => {
        const native = row.querySelector('.successfulChallengeCount');
        if (native) {
          const line = row.querySelector('.oc-hacks');
          if (native.checkVisibility()) wrong('row ' + (index + 1) + ': the cell of Codeforces shows');
          if (!line) wrong('row ' + (index + 1) + ' was painted without its hacks');
          else {
            const box = line.getBoundingClientRect();
            const cell = line.parentElement.getBoundingClientRect();
            const text = document.createRange();
            text.selectNodeContents(line);
            const words = text.getBoundingClientRect();
            if (box.height > 14 || words.left < cell.left || words.right > cell.right) wrong('row ' + (index + 1) + ': the hacks wrap or leave their cell');
          }
        }
        if (index === rows.length - 1) return;
        const box = row.getBoundingClientRect();
        const place = Math.round(box.top - rows[0].getBoundingClientRect().top) + ' px, ' + Math.round(box.height) + ' px high';
        if (seen.rows[index] && seen.rows[index] !== place) seen.moves.push('row ' + (index + 1) + ': ' + seen.rows[index] + ' to ' + place);
        seen.rows[index] = place;
      });
    }
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
})()`;

async function checkStandings(build: string, round: 'finished' | 'running', width: number): Promise<void> {
  const lab = await launchLab({
    build,
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    await saveLook(lab.context, { theme: 'overclock-light' });
    const page = await lab.context.newPage();
    // tsx calls this helper around the named functions of the steps that run in the page.
    await page.addInitScript('globalThis.__name = (f) => f');
    await page.addInitScript(WATCH_STANDINGS);
    const session = await lab.context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    let release: (() => Promise<void>) | undefined;
    await page.route(
      (url) => url.origin === labOrigin() && url.pathname === '/oc-stop-standings.js',
      (route) => {
        release = () => route.fulfill({ contentType: 'text/javascript', body: '' });
      },
    );
    await page.route(
      (url) => url.origin === labOrigin() && url.pathname === STANDINGS_PATH,
      async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        const saved = await response.text();
        const html = withHacks(round === 'running' ? withRoundRunning(saved, 2294) : saved, HACKS);
        const rows = html.split(/(?=<tr[^>]*participantId=")/);
        const cut = (rows[CUT_ROW] ?? '').replace(
          /(<td\s[^>]*problemId="[^>]*>)/,
          '$1<script src="/oc-stop-standings.js"></script>',
        );
        if (cut === rows[CUT_ROW]) throw new Error('No place to stop the parser in the standings');
        rows[CUT_ROW] = cut;
        return route.fulfill({ response, body: rows.join('') });
      },
    );
    await page.goto(new URL(STANDINGS_PATH, labOrigin()).href, { waitUntil: 'commit' });
    await page.waitForFunction('window.ocStandings?.columns.length > 0', undefined, { timeout: 40_000 });
    await page.waitForTimeout(1000);
    if (out) await page.screenshot({ path: join(out, `standings-${build}-${round}-${String(width)}-row.png`) });
    if (!release) throw new Error('The parser was not stopped in the standings');
    await release();
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    if (out) await page.screenshot({ path: join(out, `standings-${build}-${round}-${String(width)}-loaded.png`) });
    const { columns, moves, hacks } = await page.evaluate(
      () =>
        (globalThis as unknown as { ocStandings: { columns: string[]; moves: string[]; hacks: string[] } }).ocStandings,
    );
    const late = await page.evaluate(async () => {
      const rows = [...document.querySelectorAll('table.standings tr[participantid]')];
      const copied = (row: Element | undefined): string => {
        const selection = getSelection();
        if (!row || !selection) return '';
        selection.selectAllChildren(row);
        const text = selection.toString();
        selection.removeAllRanges();
        return text.replace(/\s+/g, ' ');
      };
      const copy = copied(rows[7]);
      const heights = (): string => rows.map((row) => Math.round(row.getBoundingClientRect().height)).join();
      const before = heights();
      // A row without hacks gets some, and a row with hacks loses them.
      for (const [index, text] of [
        [4, '+3 : -1'],
        [7, ''],
      ] as const) {
        const cell = rows[index]?.querySelector('td[data-oc-col="hacks"]');
        if (cell) cell.textContent = text;
      }
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const line = (index: number): string => rows[index]?.querySelector('.oc-hacks')?.textContent ?? '';
      return { copy, isSameHeight: before === heights(), written: line(4), emptied: line(7), kept: line(1) };
    });
    console.log(JSON.stringify({ standings: round, width, columns, moves: moves.length, hacks, late }));
    const where = `${String(width)} px, ${round} round`;
    if (columns.length > 1) fails.push(`${where}: the columns of the standings moved: ${columns.join(' to ')}`);
    if (moves.length) fails.push(`${where}: ${String(moves.length)} moves of painted rows, first ${moves[0] ?? ''}`);
    fails.push(...hacks.map((text) => `${where}: ${text}`));
    if (late.copy.match(/\+2[\s:]*[-\u2212]1(?!\d)/g)?.length !== 1)
      fails.push(`${where}: a copied row does not have its hacks once: ${late.copy}`);
    if (late.written !== '+3 \u22121' || late.emptied !== '' || late.kept !== '+100 \u221210' || !late.isSameHeight)
      fails.push(`${where}: a hack cell written later is not followed: ${JSON.stringify(late)}`);
  } finally {
    await lab.close();
  }
}

await ensureMirror();
for (const width of [360, 1366, 1440])
  for (const round of ['finished', 'running'] as const) await checkStandings(build, round, width);
for (const width of [360, 1440]) {
  const lab = await launchLab({
    build,
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    await saveLook(lab.context, { theme: 'overclock-light' });
    const page = await lab.context.newPage();
    await page.addInitScript(WATCH);
    const session = await lab.context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    const held = new Map<string, () => Promise<void>>();
    await page.route(
      (url) => url.origin === labOrigin() && url.pathname.startsWith('/oc-stop-'),
      (route) => {
        const name = /oc-stop-(\w+)/.exec(route.request().url())?.[1] ?? '';
        held.set(name, () => route.fulfill({ contentType: 'text/javascript', body: '' }));
      },
    );
    await page.route(
      (url) => url.origin === labOrigin() && url.pathname === PATH,
      async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        return route.fulfill({ response, body: withStops(await response.text()) });
      },
    );
    await page.goto(new URL(PATH, labOrigin()).href, { waitUntil: 'commit' });
    for (const name of STOPS) {
      const until = Date.now() + 40_000;
      while (!held.has(name) && Date.now() < until) await page.waitForTimeout(50);
      // Long enough for a paint of what is there; the stop holds the parser as long as it takes.
      await page.waitForFunction('window.ocRows.frames > 0', undefined, { timeout: 40_000 });
      await page.waitForTimeout(1000);
      if (out) await page.screenshot({ path: join(out, `rows-${build}-${String(width)}-${name}.png`) });
      if (name === 'row') {
        const button = page.locator('.oc-show-test').first();
        const opens = await button
          .click({ timeout: 5000 })
          .then(() => page.locator('.oc-test-body, .oc-sheet, dialog[open]').first().waitFor({ timeout: 10_000 }))
          .then(() => true)
          .catch(() => false);
        if (!opens) fails.push(`${String(width)} px: a button in a page still parsed does not open its test`);
        if (out) await page.screenshot({ path: join(out, `rows-${build}-${String(width)}-opened.png`) });
        await page.keyboard.press('Escape');
      }
      await held.get(name)?.();
    }
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    const { bare, long, frames, moves, heads } = await page.evaluate(
      () =>
        (
          globalThis as unknown as {
            ocRows: { bare: number; long: number; frames: number; moves: string[]; heads: string[] };
          }
        ).ocRows,
    );
    console.log(JSON.stringify({ width, frames, bare, long, heads, moves: moves.length, first: moves.slice(0, 3) }));
    if (!frames) fails.push(`${String(width)} px: no row was painted`);
    if (bare) fails.push(`${String(width)} px: a failed verdict was painted ${String(bare)} times without its button`);
    if (long) fails.push(`${String(width)} px: a long language was painted ${String(long)} times`);
    if (heads.length > 1)
      fails.push(`${String(width)} px: the heads changed after the first paint: ${heads.join(' to ')}`);
    if (moves.length)
      fails.push(`${String(width)} px: ${String(moves.length)} moves of painted rows, first ${moves[0] ?? ''}`);
  } finally {
    await lab.close();
  }
}
console.log(JSON.stringify({ ok: fails.length === 0, build, fails }));
process.exit(fails.length ? 1 : 0);
