/**
 * On the pages of another person a hover card says whose status it shows. Opens invented people in the place of the
 * saved profiles and hovers with a real pointer. On the profile: a named line for the person and one for the viewer
 * in each of the four states, one pop-up and no tooltip, the same on the contest card, one line when signed out, and
 * the tooltip in place of the card with hover cards off. A handle of 24 letters is cut and its status is not. On the
 * own profile no line has a name. On the submissions and contests of the person only the viewer has a line. A gym
 * contest opens no card. Exits with an error when a part fails.
 *
 * pnpm exec tsx tools/lab/checks/whose-status.mts <lab build> [--out <folder for pictures>]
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

const VIEWER = 'lab_viewer';
const PERSON = 'lab_person';
const LONG = 'a_handle_of_24_character';
const SAVED_PERSON = 'tourist';
const owner = readFixtureIndex().vars.handle ?? '';
if (!owner) throw new Error('the fixtures name no own handle');

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

interface Problem {
  readonly contestId: number;
  readonly index: string;
  readonly name: string;
  readonly rating?: number;
  readonly tags: readonly string[];
}

await ensureMirror();
const problemset = (await (await fetch(`${labOrigin()}/api/problemset.problems`)).json()) as {
  readonly result: { readonly problems: readonly Problem[] };
};
/** The problems of one saved contest, in the order of their letters. */
const problems = Object.values(Object.groupBy(problemset.result.problems, (problem) => String(problem.contestId)))
  .map((list) => (list ?? []).toSorted((a, b) => a.index.localeCompare(b.index)))
  .find((list) => list.length === 6 && list.every(({ index }) => /^[A-F]$/.test(index)));
const contestId = problems?.[0]?.contestId;
if (!problems || contestId === undefined) throw new Error('the saved problem list has no contest with problems A to F');

const JAN_18 = Date.UTC(2024, 0, 18, 12) / 1000;
/** What each person did on a problem: the letter, the verdicts in order, and whether it was in the contest. */
type Try = readonly [index: string, verdicts: readonly string[], inContest: boolean];
const WRONG = 'WRONG_ANSWER';
const THEIRS: readonly Try[] = [
  ['A', ['OK'], true],
  ['B', [WRONG, WRONG, 'OK'], false],
  ['D', [WRONG, WRONG, WRONG], true],
];
const MINE: readonly Try[] = [
  ['A', [WRONG, 'OK'], false],
  ['C', ['OK'], true],
  ['D', [WRONG], false],
];
const EXPECTED: Readonly<Record<string, readonly [theirs: string, theirTries: string, mine: string, myTries: string]>> =
  {
    A: ['Solved in contest', 'first try', 'Upsolved Jan 18, 2024', '2 tries'],
    B: ['Upsolved Jan 18, 2024', '3 tries', 'Not tried', ''],
    C: ['Not tried', '', 'Solved in contest', 'first try'],
    D: ['Tried 3 times, not solved', '', 'Tried once, not solved', ''],
  };

const submissionsOf = (handle: string, tries: readonly Try[]): unknown[] =>
  tries
    .flatMap(([index, verdicts, inContest]) => verdicts.map((verdict) => ({ index, verdict, inContest })))
    .map(({ index, verdict, inContest }, order) => ({
      id: 1000 + order,
      contestId,
      creationTimeSeconds: JAN_18 + order,
      relativeTimeSeconds: inContest ? 600 + order : 2_147_483_647,
      problem: problems.find((problem) => problem.index === index),
      author: { contestId, members: [{ handle }], participantType: inContest ? 'CONTESTANT' : 'PRACTICE' },
      programmingLanguage: 'C++20',
      verdict,
      passedTestCount: 1,
    }))
    .toReversed();

async function answerApi(context: BrowserContext): Promise<void> {
  await context.route(/\/api\/user\.(status|rating)/, async (route) => {
    const url = new URL(route.request().url());
    const handle = url.searchParams.get('handle') ?? '';
    const mine = handle === VIEWER;
    const change = {
      contestId,
      contestName: 'Lab Round',
      handle,
      rank: mine ? 3120 : 1204,
      ratingUpdateTimeSeconds: JAN_18,
      oldRating: 1500,
      newRating: mine ? 1488 : 1535,
    };
    const all = submissionsOf(handle, mine ? MINE : THEIRS);
    const from = Number(url.searchParams.get('from') ?? 1) - 1;
    const result = url.pathname.endsWith('rating')
      ? [change]
      : all.slice(from, from + Number(url.searchParams.get('count') ?? all.length));
    await route.fulfill({ json: { status: 'OK', result } });
  });
}

/** Opens `path` of an invented person, made from the saved page `saved` of `savedHandle`. */
async function open(
  context: BrowserContext,
  theme: string,
  { path, saved, savedHandle, person }: { path: string; saved: string; savedHandle: string; person: string },
  signedIn = true,
): Promise<Page> {
  const { page } = await openLabPage(context, path, theme, async (tab) => {
    // The service worker of Codeforces would ask the mirror for the page past the route.
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === path,
      async (route) => {
        const answer = await route.fetch({ url: labOrigin() + saved });
        // Codeforces puts the first letter of a legendary handle in an element of its own.
        let html = (await answer.text())
          .replaceAll(
            `${savedHandle.charAt(0)}</span>${savedHandle.slice(1)}`,
            `${person.charAt(0)}</span>${person.slice(1)}`,
          )
          .replaceAll(savedHandle, person)
          .replaceAll(owner, VIEWER);
        html = html.replace(/(<div class="lang-chooser">[\s\S]*?)<a href="\/profile\/[^"]*">[^<]*<\/a>/, (_, start) =>
          signedIn
            ? `${String(start)}<a href="/profile/${VIEWER}">${VIEWER}</a>`
            : `${String(start)}<a href="/enter">Enter</a>`,
        );
        await route.fulfill({ response: answer, body: html });
      },
    );
  });
  return page;
}

const profileOf = (person: string) => ({
  path: `/profile/${person}`,
  saved: person === VIEWER ? `/profile/${owner}` : `/profile/${SAVED_PERSON}`,
  savedHandle: person === VIEWER ? owner : SAVED_PERSON,
  person,
});

/** Rests the pointer on `selector` and reads what opened. */
async function hover(page: Page, selector: string) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  const target = page.locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  await target.hover();
  await page.waitForTimeout(900);
  return page.evaluate((link) => {
    const card = document.querySelector('.oc-hovercard:popover-open');
    const target = document.querySelector(link);
    const box = card?.getBoundingClientRect();
    return {
      card: !!card,
      tips: [...document.querySelectorAll('.oc-tooltip:popover-open')].map((tip) => tip.textContent),
      title: target?.getAttribute('title') ?? target?.getAttribute('data-tip') ?? null,
      name: target?.getAttribute('aria-label') ?? '',
      text: card?.textContent ?? '',
      rows: [...(card?.querySelectorAll('.oc-hovercard__person') ?? [])].map((row) => {
        const [who, did, number] = row.children;
        const status = did?.getBoundingClientRect();
        const last = number?.getBoundingClientRect();
        return {
          who: who?.textContent ?? '',
          did: did?.textContent ?? '',
          number: number?.textContent ?? '',
          left: status?.left ?? 0,
          whoCut: !!who && who.scrollWidth > who.clientWidth,
          inside: !!status && !!last && !!box && Math.max(status.right, last.right) <= box.right - 12,
          whole: !!did && did.scrollWidth <= did.clientWidth + 1,
          color: getComputedStyle(who?.firstElementChild ?? who ?? document.body).color,
        };
      }),
    };
  }, selector);
}

const cellOf = (index: string): string => `.oc-upsolve .oc-cell[href$="/${index}"]`;

async function setHoverCards(context: BrowserContext, on: boolean): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    `chrome.storage.sync.get('settings').then((stored) =>
      chrome.storage.sync.set({ settings: { ...stored.settings, hoverCards: ${String(on)} } }))`,
  );
}

async function picture(page: Page, name: string): Promise<void> {
  if (!out) return;
  const box = await page.locator('.oc-hovercard:popover-open').boundingBox();
  if (!box) return;
  const x = Math.max(0, box.x - 120);
  const y = Math.max(0, box.y - 60);
  await page.screenshot({
    path: join(out, `${name}.png`),
    clip: { x, y, width: box.width + 240, height: box.height + 120 },
  });
}

async function judge(context: BrowserContext, theme: string): Promise<void> {
  // The own profile stores the viewer's submissions, as in the browser of a person who uses Overclock.
  const own = await open(context, theme, profileOf(VIEWER));
  await own.locator(cellOf('A')).waitFor();
  const mine = await hover(own, cellOf('A'));
  expect(mine.card && !mine.rows.length, `${theme}, own profile: the card has named lines`);
  expect(mine.text.includes('Solved Jan 18, 2024'), `${theme}, own profile: the card says "${mine.text}"`);
  expect(!mine.tips.length && mine.title === null, `${theme}, own profile: a tooltip next to the card`);
  expect(mine.name.endsWith(': upsolved by you Jan 18, 2024'), `${theme}, own profile: the tile is "${mine.name}"`);
  await own.close();

  for (const person of [PERSON, LONG]) {
    const page = await open(context, theme, profileOf(person));
    await page.locator(cellOf('A')).waitFor();
    for (const [index, [theirs, theirTries, me, myTries]] of Object.entries(EXPECTED)) {
      const where = `${theme}, ${person}, problem ${index}`;
      const seen = await hover(page, cellOf(index));
      expect(seen.card, `${where}: no card`);
      expect(!seen.tips.length && seen.title === null, `${where}: a tooltip next to the card: ${seen.tips.join()}`);
      expect(seen.name.includes(`by ${person}`), `${where}: the tile is "${seen.name}"`);
      const lines = JSON.stringify(seen.rows.map(({ who, did, number }) => [who, did, number]));
      const wanted = JSON.stringify([
        [person, theirs, theirTries],
        ['You', me, myTries],
      ]);
      expect(lines === wanted, `${where}: the lines are ${lines}`);
      expect(
        seen.rows.every((row) => row.inside && row.whole),
        `${where}: a status is cut`,
      );
      expect(
        Math.abs((seen.rows[0]?.left ?? 0) - (seen.rows[1]?.left ?? 1)) < 1,
        `${where}: the lines are not in a grid`,
      );
      expect(seen.rows[0]?.color !== seen.rows[1]?.color, `${where}: the handle has no rank color`);
      if (person === LONG && index === 'A') expect(!!seen.rows[0]?.whoCut, `${where}: the long handle is not cut`);
      await picture(page, `${theme}-${person === LONG ? 'long' : 'short'}-${index}`);
    }
    const contest = await hover(page, '.oc-upsolve .oc-table__name a');
    const results = JSON.stringify(contest.rows.map(({ who, did, number }) => [who, did, number]));
    expect(
      results ===
        JSON.stringify([
          [person, 'Rank 1,204, 1 solved', '+35'],
          ['You', 'Rank 3,120, 1 solved', '−12'],
        ]),
      `${theme}, ${person}, contest: the lines are ${results}`,
    );
    expect(!contest.tips.length && contest.title === null, `${theme}, ${person}, contest: a tooltip next to the card`);
    await picture(page, `${theme}-${person === LONG ? 'long' : 'short'}-contest`);
    const note = await page.locator('[data-sec="contests"] .oc-toolbar__sub').textContent();
    expect(note === `last rated contests of ${person}`, `${theme}, ${person}: the tracker says "${String(note)}"`);
    // The room that the section keeps while it loads is measured with a title row without a name.
    for (const width of [1440, 1280, 1024, 900, 768, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(300);
      const [named, unnamed, wider] = await page.evaluate(() => {
        const row = document.querySelector<HTMLElement>('[data-sec="contests"] .oc-toolbar');
        const name = row?.querySelector<HTMLElement>('.oc-pi-whose');
        if (!row || !name) return [0, 1, 0];
        const page = document.documentElement;
        const [withName, wideWithName] = [row.offsetHeight, page.scrollWidth];
        name.style.display = 'none';
        const [without, wideWithout] = [row.offsetHeight, page.scrollWidth];
        name.style.display = '';
        return [withName, without, wideWithName - wideWithout];
      });
      expect(
        named === unnamed,
        `${theme}, ${person}, ${String(width)} px: the title row is ${String(named)} px high with the name and ${String(unnamed)} px without`,
      );
      expect(
        wider === 0,
        `${theme}, ${person}, ${String(width)} px: the name makes the page ${String(wider)} px wider`,
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    if (person === PERSON) {
      await page.evaluate(() => {
        const link = Object.assign(document.createElement('a'), { href: '/gym/100001', id: 'lab-gym' });
        link.textContent = 'Some gym contest';
        document.querySelector('#pageContent')?.prepend(link);
      });
      const gym = await hover(page, '#lab-gym');
      expect(!gym.card, `${theme}, gym contest: a card opens with "${gym.text}"`);

      await setHoverCards(context, false);
      await page.waitForTimeout(500);
      const off = await hover(page, cellOf('B'));
      expect(!off.card, `${theme}, hover cards off: a card opens`);
      expect(
        off.tips.length === 1 && off.tips[0] === off.name && off.name.endsWith(`upsolved by ${person} Jan 18, 2024`),
        `${theme}, hover cards off: the tooltip says "${off.tips.join()}"`,
      );
      await setHoverCards(context, true);
    }
    await page.close();
  }

  const guest = await open(context, theme, profileOf(PERSON), false);
  await guest.locator(cellOf('B')).waitFor();
  const seen = await hover(guest, cellOf('B'));
  expect(
    JSON.stringify(seen.rows.map(({ who, did }) => [who, did])) === JSON.stringify([[PERSON, EXPECTED.B?.[0]]]),
    `${theme}, signed out: the lines are ${JSON.stringify(seen.rows)}`,
  );
  await guest.close();

  for (const [saved, link] of [
    ['/submissions/', 'table.status-frame-datatable a[href*="/problem/"]'],
    ['/contests/with/', '.user-contests-table a[href^="/contest/"]'],
  ] as const) {
    const page = await open(context, theme, {
      path: saved + PERSON,
      saved: saved + owner,
      savedHandle: owner,
      person: PERSON,
    });
    const there = `${theme}, ${saved}${PERSON}`;
    await page.evaluate(
      ({ selector, target }) => {
        document.querySelector(selector)?.setAttribute('href', target);
      },
      { selector: link, target: `/contest/${String(contestId)}${saved === '/submissions/' ? '/problem/A' : ''}` },
    );
    const other = await hover(page, link);
    expect(other.card, `${there}: no card`);
    expect(
      other.rows.length === 1 && other.rows[0]?.who === 'You',
      `${there}: the lines are ${JSON.stringify(other.rows)}`,
    );
    await picture(page, `${theme}${saved.replaceAll('/', '-')}`);
    await page.close();
  }
}

await Promise.all(
  ['overclock-dark', 'overclock-light', 'classic'].map(async (theme) => {
    const lab = await launchLab({
      build,
      viewport: { width: 1440, height: 900 },
      scale: 2,
      keepProfile: false,
      userSettings: false,
    });
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    try {
      await answerApi(lab.context);
      await judge(lab.context, theme);
    } finally {
      await lab.close();
    }
  }),
);
for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
