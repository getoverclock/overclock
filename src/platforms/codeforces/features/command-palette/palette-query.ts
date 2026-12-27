import type { ContestInfo, ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';

import { type Fitted, NAME_FIT, nameFit, nameQuery } from './name-fit';
import type { PaletteNote } from './palette-data';

/** Words the palette accepts for each Codeforces tag. */
const TAG_ALIASES: Readonly<Record<string, string>> = {
  dp: 'dp',
  greedy: 'greedy',
  math: 'math',
  graphs: 'graphs',
  graph: 'graphs',
  trees: 'trees',
  tree: 'trees',
  strings: 'strings',
  string: 'strings',
  bs: 'binary search',
  'binary search': 'binary search',
  binsearch: 'binary search',
  ds: 'data structures',
  'data structures': 'data structures',
  nt: 'number theory',
  'number theory': 'number theory',
  bitmasks: 'bitmasks',
  bits: 'bitmasks',
  bitmask: 'bitmasks',
  brute: 'brute force',
  'brute force': 'brute force',
  constructive: 'constructive algorithms',
  implementation: 'implementation',
  impl: 'implementation',
  sortings: 'sortings',
  sort: 'sortings',
  sorting: 'sortings',
  dfs: 'dfs and similar',
  bfs: 'dfs and similar',
  combinatorics: 'combinatorics',
  combi: 'combinatorics',
  geometry: 'geometry',
  geo: 'geometry',
  games: 'games',
  game: 'games',
  'two pointers': 'two pointers',
  tp: 'two pointers',
  dsu: 'dsu',
  'shortest paths': 'shortest paths',
  dijkstra: 'shortest paths',
  probabilities: 'probabilities',
  prob: 'probabilities',
  hashing: 'hashing',
  hash: 'hashing',
  interactive: 'interactive',
  matrices: 'matrices',
  flows: 'flows',
  fft: 'fft',
  'divide and conquer': 'divide and conquer',
  dnc: 'divide and conquer',
  'meet-in-the-middle': 'meet-in-the-middle',
  mitm: 'meet-in-the-middle',
  '2-sat': '2-sat',
  'graph matchings': 'graph matchings',
  matching: 'graph matchings',
  'string suffix structures': 'string suffix structures',
  suffix: 'string suffix structures',
  'expression parsing': 'expression parsing',
  'ternary search': 'ternary search',
  ternary: 'ternary search',
  schedules: 'schedules',
  'chinese remainder theorem': 'chinese remainder theorem',
  crt: 'chinese remainder theorem',
};

/** Longest first, so "binary search" wins over "bs" inside it and "graph matchings" over "graph". */
const TAG_PATTERNS = Object.entries(TAG_ALIASES)
  .sort(([a], [b]) => b.length - a.length)
  .map(([alias, tag]) => ({ alias, tag, pattern: new RegExp(`\\s${alias}(?=\\s)`) }));

/** A problem filter typed into the palette, such as "dp 1600 unsolved". */
export interface ProblemFilter {
  readonly tags: string[];
  /** Rating range; 0 means any rating. */
  readonly lo: number;
  readonly hi: number;
  /** true for solved only, false for unsolved only, null for both. */
  readonly solved: boolean | null;
  /** True when the query held at least one filter word. */
  readonly any: boolean;
  /** What is left of the query after the filter words. */
  readonly rest: string;
}

/** Russian names of the topics people filter by most, as the word {@link TAG_ALIASES} knows. */
const RUSSIAN_TAGS: Readonly<Record<string, string>> = {
  дп: 'dp',
  динамика: 'dp',
  графы: 'graphs',
  деревья: 'trees',
  жадность: 'greedy',
  жадные: 'greedy',
  строки: 'strings',
  математика: 'math',
  геометрия: 'geometry',
  игры: 'games',
  бинпоиск: 'bs',
  комбинаторика: 'combinatorics',
  сортировка: 'sortings',
};

const TOPICS = [...new Set(Object.values(TAG_ALIASES))];

/** The topics whose name a text starts, for a row that opens their problems: "gr" gives greedy and graphs. */
export function topicsStartingWith(text: string): string[] {
  if (text.length < 2 || Object.hasOwn(TAG_ALIASES, text)) return [];
  return TOPICS.filter((tag) => tag.startsWith(text));
}

/** Splits a query into tags, a rating or rating range, a solved state and the remaining text. */
export function parseFilters(query: string): ProblemFilter {
  let rest = ` ${query.toLowerCase().replace(/[а-яё]+/g, (word) => RUSSIAN_TAGS[word] ?? word)} `;
  const tags: string[] = [];
  let lo = 0;
  let hi = 0;
  let solved: boolean | null = null;
  let any = false;
  for (const { alias, tag, pattern } of TAG_PATTERNS) {
    if (rest.includes(alias) && pattern.test(rest)) {
      tags.push(tag);
      rest = rest.replace(pattern, ' ');
      any = true;
    }
  }
  let match: RegExpMatchArray | null;
  if ((match = /\s(\d{3,4})\s*[-\u2013]\s*(\d{3,4})(?=\s)/.exec(rest))) {
    lo = Number(match[1]);
    hi = Number(match[2]);
    rest = rest.replace(match[0], ' ');
    any = true;
  } else if ((match = /\s(\d{3,4})\+(?=\s)/.exec(rest))) {
    lo = Number(match[1]);
    hi = 3500;
    rest = rest.replace(match[0], ' ');
    any = true;
  } else if ((match = /\s([89]00|[1-3]\d00)(?=\s)/.exec(rest))) {
    lo = hi = Number(match[1]);
    rest = rest.replace(match[0], ' ');
    any = true;
  }
  if (/\s(unsolved|new|todo)(?=\s)/.test(rest)) {
    solved = false;
    rest = rest.replace(/\s(unsolved|new|todo)(?=\s)/, ' ');
    any = true;
  } else if (/\ssolved(?=\s)/.test(rest)) {
    solved = true;
    rest = rest.replace(/\ssolved(?=\s)/, ' ');
    any = true;
  }
  return { tags, lo, hi, solved, any, rest: rest.trim() };
}

let lastFilter: {
  readonly problems: readonly ProblemsetProblem[];
  readonly solvedKeys: ReadonlySet<string>;
  readonly text: string;
  readonly found: readonly ProblemsetProblem[];
} | null = null;

/** {@link filterProblems} with the most solved first. The last answer is kept: a list and its count ask for the same. */
export function mostSolvedFirst(
  problems: readonly ProblemsetProblem[],
  { tags, lo, hi, solved, ...rest }: ProblemFilter,
  solvedKeys: ReadonlySet<string>,
): readonly ProblemsetProblem[] {
  const text = [...tags, lo, hi, solved].join();
  if (lastFilter?.problems !== problems || lastFilter.solvedKeys !== solvedKeys || lastFilter.text !== text) {
    const found = filterProblems(problems, { ...rest, tags, lo, hi, solved }, solvedKeys);
    lastFilter = { problems, solvedKeys, text, found: found.sort((a, b) => b.solvedCount - a.solvedCount) };
  }
  return lastFilter.found;
}

const countsOfTags = new WeakMap<readonly ProblemsetProblem[], ReadonlyMap<string, number>>();

/** How many problems have each tag, counted once for a list. */
export function tagCounts(problems: readonly ProblemsetProblem[]): ReadonlyMap<string, number> {
  const kept = countsOfTags.get(problems);
  if (kept) return kept;
  const counts = new Map<string, number>();
  for (const { tags } of problems) for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  countsOfTags.set(problems, counts);
  return counts;
}

/** The problems that match a filter, leaving out the `*special` ones. */
export function filterProblems(
  problems: readonly ProblemsetProblem[],
  filter: ProblemFilter,
  solvedKeys: ReadonlySet<string>,
): ProblemsetProblem[] {
  return problems.filter(
    (p) =>
      (!filter.tags.length || filter.tags.every((tag) => p.tags.includes(tag))) &&
      (!filter.lo || (p.rating >= filter.lo && p.rating <= filter.hi)) &&
      (filter.solved === null || solvedKeys.has(p.key) === filter.solved) &&
      !p.tags.includes('*special'),
  );
}

/** A short label for a filter, such as "dp · 1600 · unsolved". */
export function describeFilter(filter: ProblemFilter): string {
  return [
    filter.tags.join(' + '),
    filter.lo ? (filter.lo === filter.hi ? `${filter.lo}` : `${filter.lo}\u2013${filter.hi}`) : '',
    filter.solved === false ? 'unsolved' : filter.solved ? 'solved' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * True for text that is likely a Codeforces handle: handle characters only, and a digit, `_`, `.`, `-` or a capital
 * letter in it. Plain lowercase words are far more often search text, so they need an `@` to open a profile.
 */
export function looksLikeHandle(text: string): boolean {
  return /^[A-Za-z0-9_.-]{3,24}$/.test(text) && /[0-9_.A-Z-]/.test(text) && !/^\d+[A-Za-z]?\d?$/.test(text);
}

/** Expands "edu" to "educational", splits "goodbye", and writes divisions as Codeforces does: "div2" becomes "div. 2". */
export function expandContestAbbreviations(query: string): string {
  return query
    .replace(/\bedu\b/, 'educational')
    .replace(/\bgoodbye\b/, 'good bye')
    .replace(/\bdiv\s*\.?\s*(\d)/g, 'div. $1');
}

const lowerNames = new WeakMap<readonly ProblemsetProblem[], readonly string[]>();

function lowerNamesOf(problems: readonly ProblemsetProblem[]): readonly string[] {
  const names = lowerNames.get(problems) ?? problems.map((problem) => problem.name.toLowerCase());
  lowerNames.set(problems, names);
  return names;
}

type FinishedContest = readonly [id: string, contest: ContestInfo];
const finishedContests = new WeakMap<ContestInfoById, readonly { readonly name: string; value: FinishedContest }[]>();

function finishedContestsOf(contests: ContestInfoById): readonly { readonly name: string; value: FinishedContest }[] {
  const finished =
    finishedContests.get(contests) ??
    Object.entries(contests)
      .filter(([, contest]) => contest[3])
      .map((value) => ({ name: value[1][2].toLowerCase(), value }));
  finishedContests.set(contests, finished);
  return finished;
}

/** Makes the lower-case names before the first key needs them. */
export function prepareNames(problems: readonly ProblemsetProblem[] | null, contests: ContestInfoById | null): void {
  if (problems) lowerNamesOf(problems);
  if (contests) finishedContestsOf(contests);
}

let lastNames: {
  readonly problems: readonly ProblemsetProblem[] | null;
  readonly text: string;
  readonly places: readonly number[];
} = { problems: null, text: '', places: [] };

/**
 * Problems whose name holds every word of the lower-case `query`, the best fit first, then the shortest name. A problem
 * id among the words says which problem is meant: "4a watermelon".
 */
export function searchProblemNames(problems: readonly ProblemsetProblem[], query: string): Fitted<ProblemsetProblem>[] {
  const typed = nameQuery(query);
  const id = typed.words.length > 1 ? typed.words.find((word) => /^\d+[a-z]\d?$/.test(word)) : undefined;
  const byId = id ? problems.find((problem) => problem.key.toLowerCase() === id) : undefined;
  if (byId) return [{ value: byId, fit: NAME_FIT.exact }];
  const names = lowerNamesOf(problems);
  // A longer text can only match what the shorter one matched, so a key looks at the last matches and not at 10,000 names.
  const canNarrow = lastNames.problems === problems && lastNames.text !== '' && typed.text.startsWith(lastNames.text);
  const hits: Fitted<ProblemsetProblem>[] = [];
  const places: number[] = [];
  const look = (at: number): void => {
    const value = problems[at];
    const fit = value ? nameFit(names[at] ?? '', typed) : null;
    if (!value || fit === null) return;
    hits.push({ value, fit });
    places.push(at);
  };
  if (canNarrow) for (const at of lastNames.places) look(at);
  else for (let at = 0; at < problems.length; at++) look(at);
  lastNames = { problems, text: typed.text, places };
  return hits.sort((a, b) => a.fit - b.fit || a.value.name.length - b.value.name.length);
}

/** Finished contests whose name fits the lower-case `query`, the best fit first, then the newest. */
export function searchContestNames(contests: ContestInfoById, query: string): Fitted<FinishedContest>[] {
  const typed = nameQuery(expandContestAbbreviations(query));
  const hits: Fitted<FinishedContest>[] = [];
  for (const { name, value } of finishedContestsOf(contests)) {
    const fit = nameFit(name, typed);
    // "educational round" means the newest "Educational Codeforces Round", not an old round with the two words side by side.
    if (fit !== null && fit < NAME_FIT.inside)
      hits.push({ value, fit: fit === NAME_FIT.words ? NAME_FIT.wordStart : fit });
  }
  return hits.sort((a, b) => a.fit - b.fit || b.value[1][1] - a.value[1][1]);
}

/** The notes whose text or problem holds every word of the lower-case `query`, the best fit first. */
export function searchNotes(notes: readonly PaletteNote[], query: string): Fitted<PaletteNote>[] {
  const typed = nameQuery(query);
  return notes
    .flatMap((value) => {
      const fit = nameFit(`${value.text} ${value.name} ${value.key}`.toLowerCase(), typed);
      return fit === null ? [] : [{ value, fit }];
    })
    .sort((a, b) => a.fit - b.fit || b.value.t - a.value.t);
}

/** Where the palette was opened: a problem, a contest page or anywhere else. */
export type PageContext =
  | {
      readonly kind: 'problem';
      readonly cid: number;
      readonly idx: string;
      /** Root of the contest, for example `/contest/1932` or `/group/MWSDmqGsZm/contest/219158`. */
      readonly base: string;
      /** True on `/problemset/problem/...` pages. */
      readonly inProblemset: boolean;
    }
  | { readonly kind: 'contest'; readonly cid: number; readonly base: string }
  | { readonly kind: 'other' };

/** Reads the page kind, contest and problem index from a path. */
export function parsePageContext(path: string): PageContext {
  let match: RegExpMatchArray | null;
  if ((match = /^\/problemset\/problem\/(\d+)\/(\w+)/.exec(path))) {
    const [, cid = '', idx = ''] = match;
    return { kind: 'problem', cid: Number(cid), idx: idx.toUpperCase(), base: `/contest/${cid}`, inProblemset: true };
  }
  if ((match = /^((?:\/group\/[^/]+)?\/(?:contest|gym)\/(\d+))(?:\/problem\/(\w+))?/.exec(path))) {
    const [, base = '', cid = '', idx] = match;
    return idx
      ? { kind: 'problem', cid: Number(cid), idx: idx.toUpperCase(), base, inProblemset: false }
      : { kind: 'contest', cid: Number(cid), base };
  }
  return { kind: 'other' };
}
