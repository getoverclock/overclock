import { sleep } from '@/core/async/sleep';
import { peekRatingHistory, peekUserInfo } from '@/platforms/codeforces/api/queries';
import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import { searchForPerson } from '@/platforms/codeforces/request-pace';

import { listPeople, type ListPerson } from './rank-bands';

/** A list of at most 15 pages of 200 people is small enough to look through. */
export const MAX_SEARCH_PAGES = 15;
export const MAX_READS = 4;
/** The open page was a request of the same kind. */
const FIRST_READ_AFTER_MS = 3000;
/** Half a year: Codeforces gives a place to a person with a rated contest since then. */
const ACTIVE_SECONDS = 183 * 24 * 3600;

export type SearchEnd =
  | { readonly state: 'found'; readonly place: number | null; readonly page: number }
  /** `isWhole` is false when the search stopped at its limit of pages, so the row can still be in the list. */
  | { readonly state: 'missing'; readonly isWhole: boolean }
  | { readonly state: 'stopped' }
  | { readonly state: 'busy' };

type PagePerson = Pick<ListPerson, 'handle' | 'place' | 'rating'>;
type ReadPage = (page: number) => Promise<readonly PagePerson[]>;

export interface OpenList {
  readonly page: number;
  readonly pages: number;
  readonly people: readonly PagePerson[];
}

/** Whether the row stands before the row of `person`: people with a place come first, each part from the highest rating. */
function standsBefore(row: Omit<PagePerson, 'handle'>, person: PagePerson): boolean {
  if ((row.place === null) !== (person.place === null)) return row.place !== null;
  return row.rating >= person.rating;
}

const isLevel = (row: Omit<PagePerson, 'handle'>, person: PagePerson): boolean =>
  row.rating === person.rating && (row.place === null) === (person.place === null);

/**
 * The page that holds the row of `handle`. The search looks in the part of the list where `isActive` expects the person,
 * people with a place or without one, and then in the other part; every page read narrows both.
 */
export async function searchByHalves(
  { handle, rating, isActive }: Pick<PagePerson, 'handle' | 'rating'> & { readonly isActive: boolean },
  open: OpenList,
  read: ReadPage,
  signal: AbortSignal,
): Promise<SearchEnd> {
  const own = handle.toLowerCase();
  const known = new Map([[open.page, open.people]]);
  const rowIn = (people: readonly PagePerson[]): PagePerson | undefined =>
    people.find((person) => person.handle.toLowerCase() === own);
  const already = rowIn(open.people);
  if (already) return { state: 'found', place: already.place, page: open.page };
  let reads = 0;
  for (const place of isActive ? [0, null] : [null, 0]) {
    for (;;) {
      let first = 1;
      let last = open.pages;
      for (const [page, people] of known) {
        const [top, bottom] = [people[0], people.at(-1)];
        if (!top || !bottom) continue;
        // People of one rating can go over from one page to the next, so an equal rating points to the neighbour page.
        if (standsBefore({ place, rating }, top)) last = Math.min(last, page - 1);
        else if (isLevel({ place, rating }, bottom) || !standsBefore({ place, rating }, bottom))
          first = Math.max(first, page + 1);
        else [first, last] = [1, 0];
      }
      if (first > last) break;
      if (reads === MAX_READS) return { state: 'missing', isWhole: false };
      reads++;
      const page = Math.floor((first + last) / 2);
      const people = await read(page);
      if (signal.aborted) return { state: 'stopped' };
      const row = rowIn(people);
      if (row) return { state: 'found', place: row.place, page };
      if (people.length === 0) return { state: 'missing', isWhole: false };
      known.set(page, people);
    }
  }
  return { state: 'missing', isWhole: true };
}

/** The people in the HTML of a ratings page. */
export function peopleOfPage(html: string): PagePerson[] {
  const table = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector<HTMLTableElement>('.ratingsDatatable table');
  return table ? listPeople(table).map(({ handle, place, rating }) => ({ handle, place, rating })) : [];
}

/** The address of a page of the open list, in the form Codeforces' own pager uses. */
export function listPagePath(path: string, page: number): string {
  const list = path.replace(/\/page\/\d+\/?$/u, '').replace(/\/$/u, '');
  return page === 1 ? list : `${list}/page/${String(page)}`;
}

/**
 * Looks for the row of `handle` on the other pages of the open list, one request at a time and 3 seconds apart. Only a
 * press of the person starts it.
 */
export async function findMyRow(
  handle: string,
  open: OpenList,
  signal: AbortSignal,
  onRead: (count: number) => void,
): Promise<SearchEnd> {
  const rating = (await peekUserInfo(handle))?.value?.rating;
  if (rating === undefined) return { state: 'missing', isWhole: false };
  const lastContest = (await peekRatingHistory(handle))?.value.at(-1)?.ratingUpdateTimeSeconds;
  const isActive = lastContest === undefined || Date.now() / 1000 - lastContest < ACTIVE_SECONDS;
  let reads = 0;
  const read: ReadPage = async (page) => {
    onRead(++reads);
    const wait = performance.timeOrigin + FIRST_READ_AFTER_MS - Date.now();
    if (wait > 0) await sleep(Math.min(wait, FIRST_READ_AFTER_MS));
    try {
      return peopleOfPage(
        await readCodeforcesPage(listPagePath(location.pathname, page), 'ratingsDatatable', {
          askedBy: 'background',
          isForSearch: true,
          signal,
        }),
      );
    } catch (error) {
      if (signal.aborted) return [];
      throw error;
    }
  };
  const found = await searchForPerson(() => searchByHalves({ handle, rating, isActive }, open, read, signal));
  return found ?? { state: 'busy' };
}
