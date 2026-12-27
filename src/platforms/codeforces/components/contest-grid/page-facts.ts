/** The names of Codeforces' own filter form for past contests; it works on every page of the list. */
const PAGE_FILTERS = ['filterTypes', 'filterRated', 'filterTried', 'filterSubstring'] as const;

/** Codeforces' own list of the contests with a submission of the user, over every page. */
export const TRIED_ON_ALL_PAGES = '/contests?filterTried=yesSubmissions';

/** How many of Codeforces' own filters the address sets. */
export function activePageFilters(search: string = location.search): number {
  const query = new URLSearchParams(search);
  return PAGE_FILTERS.filter((name) => query.getAll(name).some((value) => value !== '')).length;
}

/**
 * About how many past contests all pages hold, from the page numbers and the rows of this page; `null` when the page
 * has no numbers or they cannot be read.
 */
export function contestsOnAllPages(rows: number, root: ParentNode = document): number | null {
  const numbers = [...root.querySelectorAll('.pagination .page-index')];
  const indexOf = (node: Element | undefined): number => Number(node?.getAttribute('pageindex') ?? NaN);
  const last = Math.max(...numbers.map(indexOf));
  const current = indexOf(numbers.find((node) => node.classList.contains('active')));
  if (!Number.isInteger(last) || !Number.isInteger(current) || last < 2) return null;
  // The last page can be short, and Codeforces puts 100 contests on every other one.
  return current === last ? 100 * (last - 1) + rows : rows * last;
}

/** "Jan to Dec 2026", "Nov 2025 to Jan 2026" or "Dec 2026", from the starts of the newest and the oldest contest. */
export function monthRange(newest: string, oldest: string): string | null {
  const [from, to] = [new Date(oldest), new Date(newest)];
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  const month = (date: Date): string => date.toLocaleString('en-US', { month: 'short' });
  const year = (date: Date): string => String(date.getFullYear());
  const end = `${month(to)} ${year(to)}`;
  if (year(from) !== year(to)) return `${month(from)} ${year(from)} to ${end}`;
  return from.getMonth() === to.getMonth() ? end : `${month(from)} to ${end}`;
}
