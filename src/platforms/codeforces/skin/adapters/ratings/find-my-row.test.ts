import { listPagePath, MAX_READS, MAX_SEARCH_PAGES, peopleOfPage, searchByHalves } from './find-my-row';

interface Person {
  readonly handle: string;
  readonly place: number | null;
  readonly rating: number;
}

const PAGE = 10;

/** A list of invented people: `active` with a place and then `inactive` without one, each from the highest rating. */
function list(active: number, inactive: number): Person[] {
  const part = (count: number, isActive: boolean): Person[] =>
    Array.from({ length: count }, (_, at) => ({
      handle: `${isActive ? 'a' : 'i'}${String(at)}`,
      place: isActive ? at + 1 : null,
      rating: 3000 - at * 5,
    }));
  return [...part(active, true), ...part(inactive, false)];
}

/** Searches from page `from` and tells the pages it read. */
async function search(
  people: readonly Person[],
  wanted: Pick<Person, 'handle' | 'rating'> & { readonly place?: number | null },
  from = 1,
) {
  const pages = Math.ceil(people.length / PAGE);
  const pageOf = (page: number): readonly Person[] => people.slice((page - 1) * PAGE, page * PAGE);
  const read: number[] = [];
  const end = await searchByHalves(
    { handle: wanted.handle, rating: wanted.rating, isActive: wanted.place !== null },
    { page: from, pages, people: pageOf(from) },
    (page) => {
      read.push(page);
      return Promise.resolve(pageOf(page));
    },
    new AbortController().signal,
  );
  return { end, read };
}

describe('searchByHalves', () => {
  it('finds everyone of a list of active people in at most 4 pages, from the first page', async () => {
    const people = list(MAX_SEARCH_PAGES * PAGE, 0);
    for (const [at, person] of people.entries()) {
      const { end, read } = await search(people, person);
      expect(end).toEqual({ state: 'found', place: at + 1, page: Math.floor(at / PAGE) + 1 });
      expect(read.length).toBeLessThanOrEqual(MAX_READS);
      expect(new Set(read).size).toBe(read.length);
    }
  });

  it('finds everyone of a small list where the ratings start again with people who are not active', async () => {
    const people = list(77, 73);
    for (const from of [1, 8, 15])
      for (const [at, person] of people.entries()) {
        const { end, read } = await search(people, person, from);
        expect(end).toEqual({ state: 'found', place: person.place, page: Math.floor(at / PAGE) + 1 });
        expect(read.length).toBeLessThanOrEqual(MAX_READS);
      }
  });

  it('finds a person whose rating goes over the end of a page', async () => {
    const people = list(30, 0).map((person, at) => (at >= 8 && at < 13 ? { ...person, rating: 2900 } : person));
    expect((await search(people, { handle: 'a11', rating: 2900 })).end).toMatchObject({ page: 2 });
    expect((await search(people, { handle: 'a8', rating: 2900 }, 2)).end).toMatchObject({ page: 1 });
  });

  it('goes on to the other part of the list when the person is not where they were expected', async () => {
    const people = list(20, 30);
    const { end } = await search(people, { handle: 'i25', rating: 2875 });
    expect(end).toEqual({ state: 'found', place: null, page: 5 });
  });

  it('says when the list has no such person, and stops at 4 pages', async () => {
    const people = list(60, 0);
    expect((await search(people, { handle: 'nobody', rating: 2801 })).end).toEqual({ state: 'missing', isWhole: true });
    const long = list(75, 75);
    const { end, read } = await search(long, { handle: 'nobody', rating: 2701 });
    expect(end.state).toBe('missing');
    expect(read.length).toBeLessThanOrEqual(MAX_READS);
  });

  it('stops after a cancel and reads no more pages', async () => {
    const people = list(100, 0);
    const cancel = new AbortController();
    const read = vi.fn((page: number) => {
      cancel.abort();
      return Promise.resolve(people.slice((page - 1) * PAGE, page * PAGE));
    });
    const open = { page: 1, pages: 10, people: people.slice(0, PAGE) };
    expect(await searchByHalves({ handle: 'a99', rating: 2505, isActive: true }, open, read, cancel.signal)).toEqual({
      state: 'stopped',
    });
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('the pages of a list', () => {
  it('have the address of the pager of Codeforces', () => {
    expect(listPagePath('/ratings/organization/711/page/4', 2)).toBe('/ratings/organization/711/page/2');
    expect(listPagePath('/ratings/country/India', 3)).toBe('/ratings/country/India/page/3');
    expect(listPagePath('/ratings/country/India/page/3', 1)).toBe('/ratings/country/India');
  });

  it('give their people, with no place for a dash', () => {
    const row = (place: string, handle: string, rating: number): string =>
      `<tr><td>${place}</td><td><a href="/profile/${handle}" class="rated-user">${handle}</a></td><td>3</td><td>${String(rating)}</td></tr>`;
    const html = `<div class="datatable ratingsDatatable"><table><tr><th></th><th>Who</th><th>#</th><th>=</th></tr>${row('5&nbsp;(810)', 'ada', 1700)}${row('-', 'bo', 1900)}</table></div>`;
    expect(peopleOfPage(html)).toEqual([
      { handle: 'ada', place: 5, rating: 1700 },
      { handle: 'bo', place: null, rating: 1900 },
    ]);
    expect(peopleOfPage('<p>Just a moment</p>')).toEqual([]);
  });
});
