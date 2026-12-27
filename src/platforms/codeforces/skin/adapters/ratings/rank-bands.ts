import { el } from '@/core/dom/create-element';
import { handleOfLink, NATIVE_USER_HANDLE } from '@/platforms/codeforces/components/user-handle/user-handle';
import { GRAPH_RANKS, type GraphRank, rankAt } from '@/platforms/codeforces/rating-graph/model';
import { currentHandle } from '@/platforms/codeforces/session';
import type { SkinAdapter } from '@/platforms/codeforces/skin/adapters/adapter';
import { clearFlagSlots, fillFlagSlot } from '@/platforms/codeforces/skin/adapters/flag-slot';
import { columnCell } from '@/platforms/codeforces/table-columns';
import { rankEmblem } from '@/platforms/codeforces/ui/rank-emblem';

import { formatCount, formatPeople } from './picker-rows';

/** People of one rank that stand together in the list. */
export interface RankBand {
  readonly rank: GraphRank;
  /** The place of its first person among the people of this page, from 0. */
  readonly first: number;
  readonly people: number;
  /** False for people without a place in the list, who come after everyone with one, from the highest rating again. */
  readonly active: boolean;
}

/** Cuts the people of a page, in the order of the page, where the rank changes and where the places end. */
export function rankBands(people: readonly Pick<ListPerson, 'rating' | 'place'>[]): RankBand[] {
  const bands: { rank: GraphRank; first: number; people: number; active: boolean }[] = [];
  people.forEach(({ rating, place }, at) => {
    const rank = rankAt(rating);
    const active = place !== null;
    const last = bands.at(-1);
    if (last?.rank === rank && last.active === active) last.people++;
    else bands.push({ rank, first: at, people: 1, active });
  });
  return bands;
}

/** The people of each rank on the page, from the highest rank, whether they have a place or not. */
export function rankTotals(bands: readonly RankBand[]): { readonly rank: GraphRank; readonly people: number }[] {
  return GRAPH_RANKS.toReversed().flatMap((rank) => {
    const people = bands.reduce((sum, band) => (band.rank === rank ? sum + band.people : sum), 0);
    return people > 0 ? [{ rank, people }] : [];
  });
}

/** "1600 to 1899", "3000 and up", "under 1200". */
export function rankRange(rank: GraphRank): string {
  const next = GRAPH_RANKS[GRAPH_RANKS.indexOf(rank) + 1];
  if (!next) return `${String(rank.min)} and up`;
  return rank.min === 0 ? `under ${String(next.min)}` : `${String(rank.min)} to ${String(next.min - 1)}`;
}

export interface ListPage {
  readonly page: number;
  readonly pages: number;
}

/** Which page of the list this is, from Codeforces' pager; 1 of 1 without one. */
export function listPage(root: ParentNode): ListPage {
  let page = 1;
  let pages = 1;
  for (const mark of root.querySelectorAll('.page-index[pageindex]')) {
    const index = Number(mark.getAttribute('pageindex'));
    if (!Number.isInteger(index)) continue;
    pages = Math.max(pages, index);
    if (mark.classList.contains('active')) page = index;
  }
  return { page, pages: Math.max(page, pages) };
}

const peopleWords = (people: number, { pages }: ListPage): string =>
  pages === 1 ? formatPeople(people) : `${formatCount(people)} on this page`;

const continuedWords = (first: number, { page }: ListPage): string | null =>
  page > 1 && first === 0 ? `continued from page ${formatCount(page - 1)}` : null;

/** The words after the name of a rank: its range, and at the right how many people it has. */
export function bandWords(band: RankBand, page: ListPage): { range: string; people: string } {
  const continued = band.active ? continuedWords(band.first, page) : null;
  return {
    range: [rankRange(band.rank), continued].filter((part) => part !== null).join(', '),
    people: peopleWords(band.people, page),
  };
}

/** The handle colour of a rank by the name the kit uses: red for every grandmaster. */
export function rankColorKey({ color }: GraphRank): string {
  return color === '--oc-rank-legendary' ? 'red' : color.replace('--rank-', '');
}

/** One person of the list, as Codeforces printed the row. */
export interface ListPerson {
  readonly row: HTMLTableRowElement;
  readonly link: HTMLAnchorElement | null;
  readonly handle: string;
  /** The place in this list; null for a person who was in no rated contest of the last 6 months. */
  readonly place: number | null;
  readonly rating: number;
}

/**
 * The place in a rank cell: "12", or "1 (3260)" with the place among everyone in brackets. Null for the "-" that
 * Codeforces prints for a person who is not among the people its ranks count, those of the last 6 months.
 */
export function placeOfCell(text: string): number | null {
  const place = /^\s*(\d+)\s*(?:\(\d+\)\s*)?$/u.exec(text)?.[1];
  return place === undefined ? null : Number(place);
}

/** The place and the rating of a row; null for a row of no person, such as the head of the table. */
function standingOfRow(row: HTMLTableRowElement): Pick<ListPerson, 'place' | 'rating'> | null {
  const rating = Number.parseInt(columnCell(row, 'rating')?.textContent ?? '', 10);
  const place = columnCell(row, 'place');
  if (place?.localName !== 'td' || Number.isNaN(rating)) return null;
  return { place: placeOfCell(place.textContent), rating };
}

/** Every person of a ratings table, in the order of the page. */
export function listPeople(table: HTMLTableElement): ListPerson[] {
  return [...table.rows].flatMap((row) => {
    const standing = standingOfRow(row);
    if (!standing) return [];
    const link = columnCell(row, 'who')?.querySelector<HTMLAnchorElement>(NATIVE_USER_HANDLE) ?? null;
    return [{ ...standing, row, link, handle: (link && handleOfLink(link)) ?? '' }];
  });
}

export const BAND_CLASS = 'oc-rank-band';
export const INACTIVE_CLASS = 'oc-list-inactive';
export const OWN_ROW_ATTRIBUTE = 'data-oc-ratings-you';
const YOU_CLASS = 'oc-list-you';
/** As wide as the column of the places. Its form still has the feathers and the crown that tell ranks of one color apart. */
const EMBLEM_SIZE = 30;
const PLACE_DIGITS_PROPERTY = '--oc-list-place-digits';

/** Not a `<tr>`: Codeforces' table search shows, counts and matches every `<tr>` of the table. */
const bandTitle = (rank: GraphRank): HTMLElement =>
  el('div', { class: BAND_CLASS, role: 'row', 'data-oc-rank-band': rankColorKey(rank), tabindex: '-1' }, [
    el('span', { class: 'oc-rank-band__name', role: 'rowheader' }, [
      rankEmblem(rank, EMBLEM_SIZE, { trim: true }),
      rank.title,
    ]),
    el('span', { class: 'oc-rank-band__range', role: 'cell' }, rankRange(rank)),
    el('span', { class: 'oc-rank-band__people', role: 'cell' }),
  ]);

/** Over the ranks of the people without a place. */
const inactiveTitle = (): HTMLElement =>
  el('div', { class: INACTIVE_CLASS, role: 'row', tabindex: '-1' }, [
    el('span', { class: 'oc-list-inactive__name', role: 'rowheader' }, 'Not active in the last 6 months'),
    el('span', { class: 'oc-rank-band__range', role: 'cell' }),
    el('span', { class: 'oc-rank-band__people', role: 'cell' }),
  ]);

function fillTitle(title: Element | null | undefined, range: string, people: string): void {
  title?.querySelector('.oc-rank-band__range')?.replaceChildren(range);
  const [count = '', ...words] = people.split(' ');
  title
    ?.querySelector('.oc-rank-band__people')
    ?.replaceChildren(count, el('span', { class: 'oc-rank-band__words' }, ` ${words.join(' ')}`));
}

/** Puts the titles that start at `row` before it, unless they are there. It needs only the row and the one before. */
function placeTitles(row: HTMLTableRowElement): void {
  const standing = standingOfRow(row);
  const before = row.previousElementSibling;
  if (!standing || before?.classList.contains(BAND_CLASS)) return;
  const last = before instanceof HTMLTableRowElement ? standingOfRow(before) : null;
  const rank = rankAt(standing.rating);
  const isActive = standing.place !== null;
  const startsInactive = !isActive && last?.place !== null;
  if (last && !startsInactive && rankAt(last.rating) === rank) return;
  if (startsInactive) row.before(inactiveTitle());
  row.before(bandTitle(rank));
}

/**
 * The titles and the mark for a person without a country come with the rows, before the browser draws them: a title that
 * comes later pushes the rows down.
 */
export const ratingsRankTitles: SkinAdapter = {
  name: 'ratings-rank-titles',
  selector: '#pageContent .datatable.ratingsDatatable tr',
  reason: 'A stylesheet cannot compare ratings, and a title between two rows needs an element.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => url.pathname.startsWith('/ratings'),
  adapt(row) {
    if (!(row instanceof HTMLTableRowElement)) return;
    placeTitles(row);
    const who = columnCell(row, 'who');
    if (who) fillFlagSlot(who);
  },
};

/**
 * The leaderboard is one open list, cut where the rank changes: a title for each rank, and the row of the signed-in
 * user marked. People without a place come under one title of their own. How many people a title covers is known only
 * when the whole list is there.
 */
export const ratingsRankBands: SkinAdapter = {
  name: 'ratings-rank-bands',
  selector: '#pageContent .datatable.ratingsDatatable',
  reason: 'A stylesheet cannot count the people of a rank or tell the row of the user.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => url.pathname.startsWith('/ratings'),
  adapt(frame) {
    const table = frame.querySelector('table');
    if (!table) return;
    // After a change of look the frame is adapted before its rows.
    for (const row of table.rows) placeTitles(row);
    const people = listPeople(table);
    const page = listPage(document);
    const own = currentHandle().toLowerCase();
    for (const band of rankBands(people)) {
      const words = bandWords(band, page);
      fillTitle(people[band.first]?.row.previousElementSibling, words.range, words.people);
    }
    const firstInactive = people.findIndex(({ place }) => place === null);
    if (firstInactive >= 0) {
      const inactive = people.filter(({ place }) => place === null).length;
      fillTitle(
        people[firstInactive]?.row.previousElementSibling?.previousElementSibling,
        continuedWords(firstInactive, page) ?? '',
        peopleWords(inactive, page),
      );
    }
    let digits = 0;
    for (const { row, link, handle, place } of people) {
      digits = Math.max(digits, String(place ?? '').length);
      if (!own || handle.toLowerCase() !== own) continue;
      row.setAttribute(OWN_ROW_ATTRIBUTE, '');
      link?.after(el('span', { class: YOU_CLASS }, 'You'));
    }
    frame.style.setProperty(PLACE_DIGITS_PROPERTY, String(digits));
  },
  revert(frame) {
    clearFlagSlots(frame);
    for (const added of frame.querySelectorAll(`.${BAND_CLASS}, .${INACTIVE_CLASS}, .${YOU_CLASS}`)) added.remove();
    for (const row of frame.querySelectorAll(`[${OWN_ROW_ATTRIBUTE}]`)) row.removeAttribute(OWN_ROW_ATTRIBUTE);
    frame.style.removeProperty(PLACE_DIGITS_PROPERTY);
  },
};
