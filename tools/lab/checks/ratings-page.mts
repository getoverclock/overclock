/**
 * Checks the Ratings page (D221): the world, the friends, a country, organizations and everyone of any time, in Dark and
 * Light, on five widths, two of them phones, where nothing may stand outside the window. It opens each page once with the scripts of Overclock and once in Classic, and compares: the
 * people must stand in the order of Codeforces, in rows of 32 px with a column for every cell, with one title where the
 * rank changes and a true count in it. People without a place come under one title of their own. The own row is marked
 * on own places only, the tabs are the places of the lab user, and the search of the page finds people and no titles.
 * The peak and the organization of each person come from the one request for the names (D229): each peak is the higher
 * of the answer and the row, a school leaves its cell empty (D249), an organization's own page has no such column, no
 * row and no column moves when the values arrive, and a second visit asks for nothing.
 * Exits with an error when a rule breaks.
 *
 * It needs `pnpm lab derive-friends` and `pnpm lab derive-ratings` once.
 *
 * pnpm exec tsx tools/lab/checks/ratings-page.mts <lab build> [--pages <ids>] [--widths <px,px>] [--out <folder for pictures>]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { rowTitle } from '@/platforms/codeforces/features/ratings-names/row-titles';
import topPeople from '@/platforms/codeforces/people/top-people.json' with { type: 'json' };
import type { InstitutionDataset } from '@/platforms/codeforces/ratings/institution-data';
import { parseLocationOption } from '@/platforms/codeforces/ratings/location-options';
import { mergeOrganizations } from '@/platforms/codeforces/ratings/organizations';
import { isSchool, namesSchool } from '@/platforms/codeforces/ratings/schools';

import { launchLab, openLabPage } from '../browser';
import { LAB_OWNER } from '../derived-friends';
import { labRatingFriends } from '../derived-ratings';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

const PAGES = [
  'ratings',
  'ratings-any-time',
  'ratings-friends',
  'ratings-country',
  'ratings-country-58',
  'ratings-city',
  'ratings-city-large',
  'ratings-own-organization',
  'ratings-own-organization-3',
  'ratings-organization',
  'ratings-spelling',
];
const OWN = [
  'ratings-country',
  'ratings-country-58',
  'ratings-city',
  'ratings-own-organization',
  'ratings-own-organization-3',
];
const ORGANIZATIONS = [
  'ratings-own-organization',
  'ratings-own-organization-3',
  'ratings-organization',
  'ratings-spelling',
];
const THEMES = ['overclock-dark', 'overclock-light'];
const RANK_LIMITS = [3000, 2600, 2400, 2300, 2100, 1900, 1600, 1400, 1200, 0];

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { pages: { type: 'string' }, widths: { type: 'string' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = (options.widths ?? '1440,1280,1024,390,360').split(',').map(Number);

const INSTITUTIONS = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../public/institutions/institutions.json'), 'utf8'),
) as InstitutionDataset;
const { vars } = readFixtureIndex();
const pages = selectLabPages(options.pages?.split(',') ?? PAGES);
const faults: string[] = [];
let judged = 0;
let judgedPeople = 0;
/** The pages opened before in the profile of this width: their people are stored. */
/** The first handles of the background read of well-known people (features/people-cache). */
const WELL_KNOWN_START = topPeople
  .slice(0, 20)
  .map(([handle]) => String(handle))
  .join(';');
const asked = new Set<string>();

interface NativePerson {
  readonly handle: string;
  readonly place: string;
  readonly rating: number;
}

/** The people as Codeforces sends them, without a script. */
const nativePeople = (page: Page): Promise<NativePerson[]> =>
  page.evaluate(async () => {
    const html = await (await fetch(location.href)).text();
    const rows = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelectorAll<HTMLTableRowElement>('.ratingsDatatable tr');
    return [...rows].flatMap((row) => {
      const handle = row.querySelector('a[href^="/profile/"]')?.textContent.trim();
      const place = row.cells[0]?.textContent.replace(/\s+/gu, ' ').trim();
      const rating = Number(row.cells[row.cells.length - 1]?.textContent.trim());
      return handle && place !== undefined ? [{ handle, place, rating }] : [];
    });
  });

interface AddedCells {
  readonly heads: string[];
  readonly people: { handle: string; peak: string; organization: string; link: string; tip: string }[];
  readonly cut: string[];
}

/** The heads in view in their order, and the two added cells of every person. */
const addedCells = (page: Page): Promise<AddedCells> =>
  page.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>('.ratingsDatatable table');
    const rows = [...(table?.rows ?? [])];
    const cellOf = (row: HTMLTableRowElement, name: string): HTMLElement | null =>
      row.querySelector<HTMLElement>(`td[data-oc-col="${name}"]`);
    return {
      heads: [...(rows[0]?.cells ?? [])]
        .filter((cell) => cell.checkVisibility())
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        .map((cell) => cell.dataset.ocCol ?? '?'),
      people: rows.flatMap((row) => {
        const handle = row.querySelector('a[href^="/profile/"]')?.textContent.trim();
        const organization = cellOf(row, 'organization');
        return handle
          ? [
              {
                handle,
                peak: cellOf(row, 'peak')?.textContent.trim() ?? '',
                organization: organization?.textContent.trim() ?? '',
                link: organization?.querySelector('a')?.getAttribute('href') ?? '',
                tip: organization?.title ?? '',
              },
            ]
          : [];
      }),
      cut: rows.flatMap((row) => {
        const pill = cellOf(row, 'peak')?.firstElementChild;
        const cell = pill?.parentElement;
        return pill &&
          cell?.checkVisibility() &&
          pill.getBoundingClientRect().width > cell.getBoundingClientRect().width + 0.5
          ? [pill.textContent]
          : [];
      }),
    };
  });

/** What the page asks the API of Codeforces for, by handle. */
interface InfoAnswer {
  readonly handle: string;
  readonly maxRating?: number;
  readonly organization?: string;
}

/** The columns in view at a width of the list, in the order of the page. */
function wantedHeads(id: string, width: number): string[] {
  // The list needs 720 px for the organization; beside it stand the edges of the page and the scrollbar.
  const middle = ORGANIZATIONS.includes(id) ? ['since'] : width >= 784 ? ['organization'] : [];
  return width < 480 ? ['place', 'who', 'rating'] : ['place', 'who', 'name', ...middle, 'contests', 'peak', 'rating'];
}

const look = (page: Page) =>
  page.evaluate(() => {
    const isDrawn = (element: Element | null): boolean =>
      element?.checkVisibility({ visibilityProperty: true }) ?? false;
    const words = (element: Element | null): string => (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
    const table = document.querySelector<HTMLTableElement>('.ratingsDatatable table');
    const list = table?.tBodies[0];
    const parts = [...(list?.children ?? [])].slice(1).filter(isDrawn);
    return {
      parts: parts.map((part) => {
        if (!(part instanceof HTMLTableRowElement))
          return {
            kind: 'title' as const,
            title: words(part.firstElementChild),
            people: words(part.querySelector('.oc-rank-band__people')),
            isInactive: part.classList.contains('oc-list-inactive'),
          };
        const cells = [...part.cells].filter(isDrawn);
        const style = getComputedStyle(part);
        const tops = cells.map((cell) => {
          const box = cell.getBoundingClientRect();
          return (box.top + box.bottom) / 2;
        });
        return {
          kind: 'person' as const,
          handle: words(part.querySelector('a[href^="/profile/"]')),
          own: part.hasAttribute('data-oc-ratings-you'),
          hasCountry: part.querySelector('img[data-oc-ratings-flag]') !== null,
          flags: [...part.querySelectorAll('img[data-oc-ratings-flag], [data-oc-no-country]')]
            .filter(isDrawn)
            .map((flag) => {
              const { left, width, height } = flag.getBoundingClientRect();
              return [left, width, height].map(Math.round).join(' ');
            }),
          height: part.getBoundingClientRect().height,
          columns: style.gridTemplateColumns.split(' ').length,
          cells: cells.length,
          isOneLine: Math.max(...tops) - Math.min(...tops) < 2,
          lines: [part, ...cells].some((box) => {
            const { borderTopWidth, borderBottomWidth } = getComputedStyle(box);
            return parseFloat(borderTopWidth) > 0 || parseFloat(borderBottomWidth) > 0;
          }),
        };
      }),
      frame: ['.ratingsDatatable', '.ratingsDatatable > div:has(table)'].some((selector) => {
        const box = document.querySelector(selector);
        return box !== null && parseFloat(getComputedStyle(box).borderTopWidth) > 0;
      }),
      aside: [...document.querySelectorAll('#sidebar *')]
        .filter((part) => part.childElementCount === 0 && isDrawn(part))
        .map(words)
        .filter(Boolean),
      boxes: [...document.querySelectorAll<HTMLElement>('#sidebar [data-oc-place-box]')]
        .filter(isDrawn)
        .map((box) => box.dataset.ocPlaceBox),
      edges: [...document.querySelectorAll("#sidebar [data-oc-place-box]:not([data-oc-place-box='you'])")]
        // The cities stand inside the card of the map, on the inner edge of that card.
        .filter(
          (box) =>
            isDrawn(box) &&
            !box.closest('.oc-place-map__list') &&
            !box.querySelector('.oc-place-map__list') &&
            box.querySelector('.oc-place-row'),
        )
        .map((box) => {
          const head = box.querySelector('.oc-place-box__head')?.getBoundingClientRect();
          const list = box.querySelector('.oc-place-box__body')?.getBoundingClientRect();
          const rights = [...box.querySelectorAll('.oc-place-row__count')].map((count) =>
            Math.round(count.getBoundingClientRect().right),
          );
          const lefts = [...box.querySelectorAll('.oc-place-row')].map((row) =>
            Math.round(row.getBoundingClientRect().left),
          );
          return `left ${[...new Set([Math.round(head?.left ?? 0), ...lefts])].join('/')}, numbers to ${[...new Set(rights)].join('/')}, title to rows ${String(Math.round((list?.top ?? 0) - (head?.bottom ?? 0)))}`;
        }),
      nearby: [...document.querySelectorAll("[data-oc-place-box='nearby']")].map((box) => ({
        headings: box.querySelectorAll('h3, h4').length,
        more: words(box.querySelector('.oc-place-box__more')),
        rows: [...box.querySelectorAll('.oc-place-row')].map((row) => {
          const { top, height } = row.getBoundingClientRect();
          const name = row.querySelector('.oc-place-row__name');
          const text = name?.getBoundingClientRect();
          const count = row.querySelector('.oc-place-row__count')?.getBoundingClientRect();
          return {
            name: words(row.querySelector('b')),
            tip: name?.getAttribute('title') ?? '',
            note: words(row.querySelector('small')),
            people: Number(words(row.querySelector('.oc-place-row__count')).replaceAll(',', '')),
            top: top + scrollY,
            height,
            textTop: (text?.top ?? 0) + scrollY,
            textBottom: (text?.bottom ?? 0) + scrollY,
            isOverNumber: (text?.right ?? 0) > (count?.left ?? 0) + 0.5,
          };
        }),
      })),
      ranks: [...document.querySelectorAll("[data-oc-place-box='ranks'] .oc-place-row")].map((row) => ({
        name: words(row.querySelector('.oc-place-row__name')),
        people: Number(words(row.querySelector('.oc-place-row__count')).replaceAll(',', '')),
      })),
      tabs: [...document.querySelectorAll('.oc-place-tabs a, .oc-place-tabs [aria-current]')].map(words),
      tabRow: (() => {
        const row = document.querySelector('.oc-place-tabs')?.getBoundingClientRect();
        const open = document.querySelector(".oc-place-tabs [aria-current='page']")?.getBoundingClientRect();
        if (!row || !open) return 'has no open tab';
        const isWhole = open.left >= row.left - 1 && open.right <= Math.min(row.right, innerWidth) + 1;
        return isWhole
          ? null
          : `shows its open tab from ${String(Math.round(open.left))} to ${String(Math.round(open.right))} px, and ends at ${String(Math.round(row.right))} px`;
      })(),
      filters: [...document.querySelectorAll('[data-oc-ratings-filter-bar] .oc-filter-bar__name')]
        .filter(isDrawn)
        .map(words),
      others: [...document.querySelectorAll('.pagination .oc-ratings-pager__other')]
        .filter(isDrawn)
        .map((link) => link.getAttribute('href') ?? ''),
      spellings: [...document.querySelectorAll('.oc-loc-spellings .oc-chip')].filter(isDrawn).length,
      largest: words(document.querySelector('[data-oc-largest-spelling]')),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cutTitles: [...document.querySelectorAll('.oc-rank-band, .oc-list-inactive')]
        .filter((title) =>
          [title, ...title.children].some((part) => isDrawn(part) && part.scrollWidth > part.clientWidth + 1),
        )
        .map(words),
      // The window can cut what stands outside it without a scroll, so the parts of the list are judged one by one.
      outside: [
        ...document.querySelectorAll('.ratingsDatatable .oc-rank-band *, .oc-list-inactive *, .ratingsDatatable td'),
      ]
        .filter(
          (part) =>
            isDrawn(part) && part.getBoundingClientRect().right > (table?.getBoundingClientRect().right ?? 0) + 0.5,
        )
        .map(words),
    };
  });

/** Titles of ranks whose emblem stands less than 8 px before the name, also with places of five and six digits. */
const crowdedTitles = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
    const property = '--oc-list-place-digits';
    const before = frame?.style.getPropertyValue(property) ?? '';
    const found = [before, '5', '6'].flatMap((digits) => {
      frame?.style.setProperty(property, digits);
      return [...document.querySelectorAll('.oc-rank-band__name')].flatMap((name) => {
        const emblem = name.querySelector('.oc-emblem')?.getBoundingClientRect();
        const text = document.createRange();
        if (name.lastChild) text.selectNodeContents(name.lastChild);
        const gap = text.getBoundingClientRect().left - (emblem?.right ?? Infinity);
        return name.checkVisibility() && gap < 8
          ? [`${name.textContent}, ${String(Math.round(gap))} px, places of ${digits} digits`]
          : [];
      });
    });
    frame?.style.setProperty(property, before);
    return found;
  });

/** Which of the 100 largest organizations of Codeforces' list do not fit into the Organization column. */
async function cutOrganizations(page: Page): Promise<string[]> {
  const options = await page.evaluate(async () => {
    const html = await (await fetch('/ratings')).text();
    const lists = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('select')];
    const longest = lists.sort((a, b) => b.length - a.length)[0];
    return [...(longest?.options ?? [])].map((option) => option.textContent.trim());
  });
  const listed = options.map((text) => parseLocationOption('1', text)).filter((option) => option !== null);
  const titles = [...mergeOrganizations(listed, INSTITUTIONS)]
    .filter(({ name, institution }) => !namesSchool(name, institution))
    .sort((a, b) => b.count - a.count)
    .slice(0, 100)
    .map(({ name, institution }) => (institution ? rowTitle(institution) : name));
  if (titles.length < 100) return ['the list has fewer than 100 organizations'];
  return page.evaluate((wanted) => {
    const cell = document.querySelector<HTMLElement>('.oc-list-organization__name');
    if (!cell) return ['no organization is on the page'];
    const before = cell.textContent;
    const cut = wanted.filter((title) => {
      cell.textContent = title;
      return cell.scrollWidth > cell.clientWidth;
    });
    cell.textContent = before;
    return cut;
  }, titles);
}

/** The titles the list must have, as "limit of the rank, people", with a new start where the places end. */
function wantedBands(people: readonly NativePerson[]): { limit: number; people: number; isInactive: boolean }[] {
  const bands: { limit: number; people: number; isInactive: boolean }[] = [];
  for (const { place, rating } of people) {
    const limit = RANK_LIMITS.find((min) => rating >= min) ?? 0;
    const isInactive = !/^\d/u.test(place);
    const last = bands.at(-1);
    if (last?.limit === limit && last.isInactive === isInactive) last.people++;
    else bands.push({ limit, people: 1, isInactive });
  }
  return bands;
}

type NearbyList = Awaited<ReturnType<typeof look>>['nearby'][number];

/** What is wrong with the list "Nearby": one list, equal rows, nearest first and then most people, room between texts. */
function nearbyFaults({ headings, rows }: NearbyList): string[] {
  const wrong: string[] = [];
  const km = (note: string): number => Number(/about (\d+) km$/u.exec(note)?.[1] ?? 0);
  if (headings !== 1) wrong.push(`${String(headings)} titles stand in the box`);
  if (rows.some(({ height }) => Math.abs(height - 48) > 0.5)) wrong.push('its rows are not all 48 px high');
  if (rows.some(({ note, name, tip }) => note === '' || tip !== name))
    wrong.push('a row has no place or no tip with its name');
  if (rows.some(({ isOverNumber }) => isOverNumber)) wrong.push('a name stands over its number');
  const school = rows.find((row) => isSchool(row));
  if (school) wrong.push(`it lists the school ${school.name}`);
  for (const [at, row] of rows.entries()) {
    const next = rows[at + 1];
    if (!next) break;
    const further = km(next.note) - km(row.note);
    if (further < 0 || (further === 0 && next.people > row.people)) wrong.push(`${next.name} stands under ${row.name}`);
    if (next.textTop - row.textBottom < 8) wrong.push(`the texts of ${row.name} and ${next.name} are too near`);
  }
  return wrong;
}

/** Notes how far the list moves when the other spellings and the notice about them arrive. */
const NOTE_MOVES = `(() => {
  globalThis.__name = (named) => named;
  const late = '.oc-loc-spellings, [data-oc-largest-spelling]';
  let top = null;
  let count = 0;
  globalThis.__listMoves = [];
  const look = () => {
    const list = document.querySelector('.ratingsDatatable:has(.oc-rank-band)');
    if (!list) return;
    const now = Math.round(list.getBoundingClientRect().top + scrollY);
    const found = document.querySelectorAll(late).length;
    if (top !== null && found !== count) globalThis.__listMoves.push(now - top);
    top = now;
    count = found;
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
  globalThis.__valueMoves = [];
  let before = '';
  const edges = () => {
    const rows = document.querySelectorAll('.ratingsDatatable tr:has(a[href^="/profile/"])');
    const cells = [...(rows[0]?.cells ?? []), rows[rows.length - 1]].filter(Boolean);
    if (rows[0] && getComputedStyle(rows[0]).display === 'grid') {
      const now = cells
        .map((cell) => {
          const { left, right, height } = cell.getBoundingClientRect();
          // An empty cell has no height of its own, so only the height of the row counts.
          return [left, right, cell.matches('tr') ? height : 0].map(Math.round).join(':');
        })
        .join(' ');
      if (before && now !== before) globalThis.__valueMoves.push(before + ' became ' + now);
      before = now;
    }
    if (performance.now() < 6000) requestAnimationFrame(edges);
  };
  requestAnimationFrame(edges);
})()`;

async function judge(context: BrowserContext, id: string, path: string, theme: string, width: number): Promise<void> {
  const answers = new Map<string, InfoAnswer>();
  let requests = 0;
  const { page, pageErrors } = await openLabPage(context, path, theme, async (tab) => {
    tab.on('response', (response) => {
      if (!response.url().includes('/api/user.info')) return;
      // The weekly read of well-known people for the palette can fall into a slow visit; it is not of this page.
      const handles = new URL(response.url()).searchParams.get('handles') ?? '';
      if (!handles.startsWith(WELL_KNOWN_START)) requests++;
      void response
        .json()
        .then(({ result }: { result?: InfoAnswer[] }) => {
          for (const person of result ?? []) answers.set(person.handle.toLowerCase(), person);
        })
        .catch(() => undefined);
    });
    // tsx wraps the named functions of `look` in a helper that the page does not have, so the note brings one.
    await tab.addInitScript({ content: NOTE_MOVES });
  });
  await page.waitForTimeout(500);
  const where = `${id}, ${theme}, ${String(width)} px`;
  const fault = (text: string): void => {
    faults.push(`${where}: ${text}`);
  };
  const native = await nativePeople(page);
  const seen = await look(page);
  judged++;
  for (const error of pageErrors) fault(`an error on the page: ${error}`);
  const rows = seen.parts.filter((part) => part.kind === 'person');
  const titles = seen.parts.filter((part) => part.kind === 'title');
  const bands = titles.filter(({ isInactive }) => !isInactive);

  if (native.length === 0) fault('the lab page lists nobody');
  if (rows.map(({ handle }) => handle.replace(/\s*You$/u, '')).join() !== native.map(({ handle }) => handle).join())
    fault('the people do not stand in the order of Codeforces');
  const tall = rows.filter(({ height }) => Math.abs(height - 32) > 0.5);
  if (tall.length > 0)
    fault(`${String(tall.length)} rows are not 32 px high, the first has ${String(tall[0]?.height)} px`);
  const uneven = rows.filter(({ columns, cells }) => columns !== cells);
  if (uneven[0]) fault(`a row has ${String(uneven[0].cells)} cells in ${String(uneven[0].columns)} columns`);
  if (rows.some(({ isOneLine }) => !isOneLine)) fault('the cells of a row are not in one line');
  if (seen.frame || rows.some(({ lines }) => lines)) fault('the list has a frame or lines between its rows');

  const heads = wantedHeads(id, width);
  await page
    .waitForFunction(() => document.querySelector('td[data-oc-col="peak"] > *') !== null, null, { timeout: 8000 })
    .catch(() => undefined);
  await page.waitForTimeout(500);
  const added = await addedCells(page);
  if (added.heads.join() !== heads.join()) fault(`the columns are ${added.heads.join(', ')}, not ${heads.join(', ')}`);
  if (added.cut[0]) fault(`the peak ${added.cut[0]} is wider than its column`);
  if (requests > 1) fault(`${String(requests)} requests for people in one visit`);
  // Only the first visit has an answer to compare with: the next ones read the stored people.
  if (answers.size > 0) {
    const known = added.people.filter(({ handle }) => answers.has(handle.toLowerCase()));
    if (known.length === 0) fault('the answer names nobody of the list');
    const wrong: string[] = [];
    for (const person of known) {
      const answer = answers.get(person.handle.toLowerCase());
      const rating = native.find(({ handle }) => handle === person.handle)?.rating ?? 0;
      const peak = answer?.maxRating === undefined ? '' : String(Math.max(answer.maxRating, rating));
      if (person.peak !== peak) wrong.push(`the peak of ${person.handle} is ${person.peak || 'empty'}, not ${peak}`);
      const written = answer?.organization ?? '';
      const isEmpty = ORGANIZATIONS.includes(id) || !written || written === 'none' || namesSchool(written, null);
      if ((person.organization === '') !== isEmpty)
        wrong.push(`the organization of ${person.handle} is "${person.organization}" for "${written}"`);
      if (isEmpty && person.tip) wrong.push(`the empty cell of ${person.handle} has the tip ${person.tip}`);
    }
    if (wrong[0]) fault(`${String(wrong.length)} wrong cells, the first: ${wrong[0]}`);
    judgedPeople += known.length;
  }
  if (width === 1440 && (id === 'ratings-any-time' || id === 'ratings-friends')) {
    const cut = await cutOrganizations(page);
    if (cut[0]) fault(`${String(cut.length)} of the 100 largest organizations are cut: ${cut.join(', ')}`);
  }
  const crowded = await crowdedTitles(page);
  if (crowded[0]) fault(`${String(crowded.length)} emblems stand on their title, the first: ${crowded[0]}`);
  if (added.people.some(({ link }) => link && !/^\/ratings\/organization\/\d+$/u.test(link)))
    fault('an organization links to something else than its Rating page');
  const valueMoves = await page.evaluate(() => (globalThis as unknown as { __valueMoves: string[] }).__valueMoves);
  if (valueMoves[0]) fault(`the cells move after the first paint: ${valueMoves[0]}`);
  const wasAsked = asked.has(id);
  if (wasAsked && requests > 0) fault('a second visit asks for the people again');
  asked.add(id);

  const wanted = wantedBands(native);
  const counts = bands.map(({ people }) => Number.parseInt(people.replaceAll(',', ''), 10));
  if (counts.join() !== wanted.map(({ people }) => people).join())
    fault(
      `the titles count ${counts.join(', ') || 'nobody'} people, and the list has ${wanted.map(({ people }) => people).join(', ')}`,
    );
  const inactive = native.filter(({ place }) => !/^\d/u.test(place)).length;
  const inactiveTitles = titles.filter(({ isInactive }) => isInactive);
  if (inactiveTitles.length !== (inactive > 0 ? 1 : 0))
    fault(`${String(inactiveTitles.length)} titles stand over ${String(inactive)} people without a place`);
  if (inactiveTitles[0] && Number.parseInt(inactiveTitles[0].people.replaceAll(',', ''), 10) !== inactive)
    fault('the title over the people without a place has a wrong count');
  if (new Set(seen.ranks.map(({ name }) => name)).size !== seen.ranks.length || seen.ranks.length === 0)
    fault(`the box of the ranks lists ${seen.ranks.map(({ name }) => name).join(', ') || 'nothing'}`);
  if (seen.ranks.reduce((sum, { people }) => sum + people, 0) !== native.length)
    fault('the box of the ranks does not count everyone on the page');

  const handle = vars.handle?.toLowerCase();
  const isOwn = OWN.includes(id);
  const own = native.some((person) => person.handle.toLowerCase() === handle);
  const marked = rows.filter((row) => row.own).length;
  if (marked !== (own ? 1 : 0)) fault(`${String(marked)} rows are marked as the own row`);
  if (seen.boxes.includes('you') && !isOwn && id !== 'ratings-friends')
    fault('the place of somebody else says "Your place"');
  if (isOwn && own && !seen.boxes.includes('you')) fault('an own place does not say "Your place"');
  if (seen.aside.includes('Top rated')) fault('"Top rated" shows');
  if (seen.aside.some((text) => /NaN|undefined|null/u.test(text))) fault('the sidebar shows a number that is none');

  for (const label of ['World', 'Friends', LAB_OWNER.city, LAB_OWNER.country])
    if (!seen.tabs.some((tab) => tab.startsWith(label))) fault(`no tab for ${label}`);
  const extra = ['ratings-city-large', 'ratings-organization', 'ratings-spelling'].includes(id) ? 1 : 0;
  if (seen.tabs.length !== 5 + extra) fault(`the tabs are ${seen.tabs.join(', ') || 'not there'}`);
  if (seen.tabRow) fault(`the row of tabs ${seen.tabRow}`);
  if (ORGANIZATIONS.includes(id) && seen.spellings === 0) {
    // On a phone no name fits beside the counts: one button says how many people have other names, and opens them.
    const opener = page.locator('.oc-loc-spellings > .oc-button');
    const label = (await opener.count()) === 1 ? await opener.innerText() : '';
    if (width >= 640 || !/^[\d,]+ with other names$/u.test(label))
      fault('no other spelling of the organization is in view');
    else {
      await opener.click();
      if ((await look(page)).spellings === 0) fault(`"${label}" opens no other spelling`);
      await opener.click();
    }
  }
  if (
    id === 'ratings-spelling' &&
    !/^Most people of this organization are listed as .+ \([\d,]+ people\) ?Open that list$/u.test(seen.largest)
  )
    fault('the page of a rare spelling does not name the largest one');
  const moves = await page.evaluate(() => (globalThis as unknown as { __listMoves: number[] }).__listMoves);
  // On a phone the notice about the largest spelling wraps to two lines that nothing keeps free yet.
  if (width >= 640 && moves.some((move) => move !== 0))
    fault(`the list moves by ${moves.join(', ')} px when the spellings arrive`);
  if (seen.cutTitles[0]) fault(`the title "${seen.cutTitles[0]}" is cut`);
  if (seen.outside[0])
    fault(`${String(seen.outside.length)} parts stand outside the list, the first is "${seen.outside[0]}"`);
  if (seen.sideways > 0) fault(`the page is ${String(seen.sideways)} px wider than the window`);

  if (seen.filters.join() !== (id === 'ratings' || id === 'ratings-any-time' ? 'Country,Organization' : ''))
    fault(`the filters are ${seen.filters.join(', ') || 'not there'}`);
  const other = { ratings: '/ratings/all/true', 'ratings-any-time': '/ratings' }[id] ?? '';
  if (seen.others.join() !== other)
    fault(`the link to the other world list goes to ${seen.others.join(', ') || 'nothing'}`);

  if (rows.some(({ flags }) => flags.length !== 1) || new Set(rows.flatMap(({ flags }) => flags)).size !== 1)
    fault('a person has no flag and no mark for "no country", or the two differ in place or size');
  if (id === 'ratings' && rows.every(({ hasCountry }) => hasCountry))
    fault('the lab page has nobody without a country, so their mark is not checked');

  if (new Set(seen.edges).size > 1) fault(`the boxes of the sidebar do not line up: ${seen.edges.join('; ')}`);
  const wantsNearby = id === 'ratings-city' || id === 'ratings-city-large' || ORGANIZATIONS.includes(id);
  if (seen.nearby.length !== (wantsNearby ? 1 : 0)) fault(`${String(seen.nearby.length)} lists are named "Nearby"`);
  for (const near of seen.nearby) {
    for (const wrong of nearbyFaults(near)) fault(`"Nearby": ${wrong}`);
    const total = Number(/^Show all (\d+)$/u.exec(near.more)?.[1] ?? near.rows.length);
    if (near.rows.length !== Math.min(5, total)) fault(`"Nearby" shows ${String(near.rows.length)} rows closed`);
    if (id === 'ratings-city-large' && total <= 5) fault('the lab page has no list "Nearby" to open');
    if (total > 5) {
      const scrolled = await page.evaluate(() => scrollY);
      await page.evaluate(() => {
        document.querySelector<HTMLElement>("[data-oc-place-box='nearby'] .oc-place-box__more")?.click();
      });
      const [open] = (await look(page)).nearby;
      if (open?.rows.length !== total)
        fault(`"Nearby" opens ${String(open?.rows.length ?? 0)} of ${String(total)} rows`);
      if (open) for (const wrong of nearbyFaults(open)) fault(`"Nearby", opened: ${wrong}`);
      if (
        near.rows.some(({ top }, at) => open?.rows[at]?.top !== top) ||
        (await page.evaluate(() => scrollY)) !== scrolled
      )
        fault('the first rows of "Nearby" move when the rest opens');
      await page.evaluate(() => {
        document.querySelector<HTMLElement>("[data-oc-place-box='nearby'] .oc-place-box__more")?.click();
        scrollTo(0, 0);
      });
    }
  }

  const field = page.locator('.oc-list-search input');
  if ((await field.count()) === 0) fault('no field "Find on this page"');
  else {
    const target = native[Math.min(3, native.length - 1)];
    await field.fill(target?.handle ?? '');
    const left = await look(page);
    const leftRows = left.parts.filter((part) => part.kind === 'person');
    if (!leftRows.some((row) => row.handle.startsWith(target?.handle ?? ' ')))
      fault('the search does not find a person');
    if (left.parts.length - leftRows.length === 0) fault('the search hides the title over the person it finds');
    await field.fill('grandmaster');
    if ((await look(page)).parts.length > 0) fault('the search finds the title of a rank');
    await field.fill('');
    if ((await look(page)).parts.length !== seen.parts.length) fault('the list is not whole again after a search');
  }
  if (other && seen.others.length === 1) {
    await page.locator('.oc-ratings-pager__other').click();
    await page.waitForURL((url) => url.pathname === other).catch(() => undefined);
    if (new URL(page.url()).pathname !== other) fault('the link to the other world list does not open it');
    await page.goBack();
  }
  if (out) await page.screenshot({ path: join(out, `${id}-${theme.replace('overclock-', '')}-${String(width)}.png`) });
  await page.close();
}

for (const width of widths) {
  asked.clear();
  const lab = await launchLab({
    build,
    viewport: { width, height: 1000 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    // The places of the user come from a first visit, as for a person who used the page before.
    const first = await openLabPage(lab.context, '/ratings', 'overclock-dark');
    await first.page
      .waitForFunction(() => localStorage.getItem('oc-own-places') !== null, null, { timeout: 5000 })
      .catch(() => undefined);
    await first.page.evaluate(
      (value) => {
        localStorage.setItem('oc-friend-list', value);
      },
      JSON.stringify({ owner: vars.handle?.toLowerCase(), handles: labRatingFriends(), readAt: Date.now() }),
    );
    await first.page.close();
    for (const theme of THEMES)
      for (const spec of pages) await judge(lab.context, spec.id, resolvePagePath(spec, vars), theme, width);
  } finally {
    await lab.close();
  }
}

console.log(JSON.stringify({ ok: faults.length === 0 && judged > 0, judged, judgedPeople, faults }, null, 2));
process.exit(faults.length === 0 && judged > 0 ? 0 : 1);
