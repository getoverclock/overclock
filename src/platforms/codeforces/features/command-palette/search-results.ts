import { formatDate } from '@/core/format/time';
import type { ContestInfo, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { profilePath } from '@/platforms/codeforces/components/user-handle/user-handle';

import { closeMatchItems } from './close-matches';
import { type Fitted, NAME_FIT, nameFit, nameQuery } from './name-fit';
import { nextContestHref } from './next-contest';
import { noteItem } from './note-rows';
import { pageRows } from './page-rows';
import { type PaletteData, problemItem, problemsetHref, type ResultContext } from './palette-data';
import type { PaletteItem } from './palette-list';
import {
  describeFilter,
  expandContestAbbreviations,
  looksLikeHandle,
  mostSolvedFirst,
  parseFilters,
  type ProblemFilter,
  searchContestNames,
  searchNotes,
  searchProblemNames,
  tagCounts,
  topicsStartingWith,
} from './palette-query';
import {
  liveLookupText,
  organizationItems,
  organizationListItems,
  ownPlaceItems,
  peopleItems,
  peopleSearchOffer,
  placeRows,
  strangerItems,
} from './people-rows';
import { submissionsNote } from './practice-rows';
import { FIT, fitRows, type FittedRow } from './row-match';
import { kindInfo, KINDS, scopedQuery, type SearchKind } from './search-kinds';
import { typeIntoPalette } from './type-into-palette';
import { addressItems, contestIdItems, problemIdItems } from './typed-ids';
import { inOtherLayout, MAIN_ROWS, withLatinId } from './typed-words';
import { usableFilter } from './usable-ratings';

/** Rows of the group with the best match, and of every other group; "Show all" lists the rest. */
const LEAD_ROWS = 5;
const OTHER_ROWS = 3;
const FRIEND_ROWS_OF_LEAD = 12;
/** Rows of a search of one kind only. */
const SCOPE_ROWS = 100;
const NOTES_OF_NOTES = 3;
const LONG_CONTEST_NAME = 48;

/** A filter result row: also shows the solve count and up to two tags the filter did not ask for. */
function filteredProblemItem(data: PaletteData, p: ProblemsetProblem, filter: ProblemFilter): PaletteItem {
  const item = problemItem(data, p);
  const showsTags = !data.settings.hideTags || (item.solved && data.settings.revealAfterSolve);
  const tags = showsTags ? p.tags.filter((t) => !t.startsWith('*') && !filter.tags.includes(t)).slice(0, 2) : undefined;
  return { ...item, count: p.solvedCount, tags };
}

/** The quiet line under the problems that says why a typed rating found less or more than it says. */
const ratingNote = (note: string): PaletteItem[] => (note ? [{ info: true, kind: 'Filter', title: '', note }] : []);

function filterItems(
  context: ResultContext,
  query: string,
  filter: ProblemFilter,
  note: string,
  problems: readonly ProblemsetProblem[],
): PaletteItem[] {
  const { data } = context;
  // Without the submissions nobody knows what is solved, so a list or a count of them would be wrong.
  const unread = filter.solved === null ? null : submissionsNote(context, 'Filter');
  if (unread) {
    const { solved, tags, lo } = filter;
    const known = { ...filter, solved: null };
    return [...unread, ...(!solved && (tags.length || lo) ? filterItems(context, query, known, note, problems) : [])];
  }
  const hits = mostSolvedFirst(problems, filter, data.solved);
  const tagsQuery = [...filter.tags, ...(filter.lo ? [`${filter.lo}-${filter.hi}`] : [])].join(',');
  const items: PaletteItem[] = [
    {
      info: true,
      kind: 'Filter',
      title: `${hits.length.toLocaleString()} problems: ${describeFilter(filter)}`,
      sub: 'Most solved first',
    },
    ...ratingNote(note),
  ];
  const cap = context.showAll === query ? 200 : 7;
  items.push(...hits.slice(0, cap).map((p) => filteredProblemItem(data, p, filter)));
  if (hits.length > cap) {
    items.push({
      kind: 'Command',
      group: 'Problems',
      title:
        cap === 7
          ? `Show ${Math.min(200, hits.length)} of ${hits.length.toLocaleString()} here`
          : `Showing the first 200 of ${hits.length.toLocaleString()}`,
      sub: '',
      stay: true,
      run: () => {
        if (cap === 7) context.showAllResults(query);
      },
    });
  }
  if (hits.length) {
    items.push({
      kind: 'Command',
      group: 'Problems',
      title: 'Random one of these',
      sub: '',
      run: () => {
        const p = hits[Math.floor(Math.random() * hits.length)];
        if (p) location.href = problemsetHref(p);
      },
    });
  }
  if (tagsQuery) {
    items.push({
      kind: 'Problemset',
      group: 'Problems',
      title: 'Open in the problemset',
      sub: tagsQuery,
      href: `/problemset?tags=${encodeURIComponent(tagsQuery)}`,
    });
  }
  return items;
}

const contestItem = ([id, contest]: readonly [id: string, contest: ContestInfo]): PaletteItem => ({
  kind: 'Contest',
  title: contest[2],
  // Beside a long name the date would be cut to a dot.
  sub: contest[2].length > LONG_CONTEST_NAME ? `#${id}` : `#${id} · ${formatDate(contest[1])}`,
  href: `/contest/${id}`,
});

const LOOKUP_FAILED: PaletteItem = {
  info: true,
  kind: 'Profile',
  group: 'On Codeforces',
  title: 'The handle search did not answer',
};

/** The rows of one kind that match a text. */
interface KindResult {
  readonly kind: SearchKind;
  readonly rows: readonly PaletteItem[];
  /** How many match, past the rows too. */
  readonly total: number;
  /** The text "Show all" searches for, when it is not the typed one. */
  readonly allQuery?: string;
  /** How well the best row fits, lower is better: {@link NAME_FIT} with a part below 1 from {@link TIE}. */
  readonly score: number;
}

/** Among names that fit alike: a main page, then a topic, a friend, and so on. Never what the person did before. */
const TIE = {
  topic: 0.1,
  friend: 0.15,
  problems: 0.2,
  contests: 0.25,
  organizations: 0.3,
  people: 0.33,
  places: 0.35,
  settings: 0.4,
  pages: 0.45,
  notes: 0.5,
} as const;

/** Between two main rows, the one with the letters in its title goes first. */
const ALIAS_TIE = 0.05;
/** A keyword says less than a name that only holds the text. */
const KEYWORD_SCORE = 5;
const SCORE_OF_FIT = new Map<number, number>([
  [FIT.exact, NAME_FIT.exact],
  [FIT.titleStart, NAME_FIT.start],
  [FIT.titleWord, NAME_FIT.wordStart],
  [FIT.titleWords, NAME_FIT.words],
  [FIT.aliasStart, NAME_FIT.words],
  [FIT.keywords, KEYWORD_SCORE],
]);

interface ScoredRow {
  readonly row: PaletteItem;
  readonly score: number;
}

/** Pages, actions and settings, best first. The first letters of a main row put it above everything they also start. */
function scoredRows(rows: readonly PaletteItem[], query: string, tie: number): ScoredRow[] {
  return fitRows(rows, query)
    .flatMap(({ row, fit, foundBy }: FittedRow): ScoredRow[] => {
      const main = MAIN_ROWS.indexOf(row.title);
      const startsMain = main >= 0 && (fit === FIT.titleStart || fit === FIT.aliasStart || fit === FIT.exact);
      if (row.isOption && fit > FIT.titleStart) return [];
      const score = startsMain && fit !== FIT.exact ? NAME_FIT.start : (SCORE_OF_FIT.get(fit) ?? KEYWORD_SCORE);
      const found = foundBy && !row.name?.toLowerCase().includes(foundBy) ? { ...row, foundBy } : row;
      // A choice has a common word for a name ("list", "table"), so it goes under everything of that name.
      return [
        {
          row: found,
          score:
            score +
            (row.isOption ? 2 : 0) +
            (startsMain ? main / 1000 + (fit === FIT.aliasStart ? ALIAS_TIE : 0) : tie),
        },
      ];
    })
    .sort((a, b) => a.score - b.score);
}

const KIND_OF_ID: Readonly<Record<string, SearchKind>> = { Problem: 'problems', Contest: 'contests' };
const asBest = (row: PaletteItem): PaletteItem => ({
  ...row,
  of: KIND_OF_ID[row.kind] ?? 'pages',
  group: 'Best match',
  isBest: true,
});

const NOTHING = { rows: [], total: 0, score: Infinity };

const resultOf = (kind: SearchKind, scored: readonly ScoredRow[], limit: number): KindResult => ({
  kind,
  rows: scored.slice(0, limit).map(({ row }) => row),
  total: scored.length,
  score: scored[0]?.score ?? Infinity,
});

const resultOfHits = <T>(
  kind: keyof typeof TIE & SearchKind,
  hits: readonly Fitted<T>[],
  limit: number,
  toRow: (value: T) => PaletteItem,
): KindResult => ({
  kind,
  rows: hits.slice(0, limit).map(({ value }) => toRow(value)),
  total: hits.length,
  score: (hits[0]?.fit ?? Infinity) + TIE[kind],
});

interface SplitCommands {
  readonly settings: readonly PaletteItem[];
  readonly others: readonly PaletteItem[];
}
const splitCommands = new WeakMap<readonly PaletteItem[], SplitCommands>();

/** The commands as a search shows them: one row per setting, and the actions that go with the pages. */
function commandsOfSearch(rows: readonly PaletteItem[]): SplitCommands {
  const kept = splitCommands.get(rows);
  if (kept) return kept;
  const withChoices = new Set(rows.flatMap(({ choices, setting }) => (choices && setting ? [setting] : [])));
  const settings: PaletteItem[] = [];
  const others: PaletteItem[] = [];
  for (const row of rows) {
    const { setting, searchOnly, isTheme, opensSettings } = row;
    if (setting && withChoices.has(setting) && !searchOnly) continue;
    if (setting || isTheme || opensSettings) settings.push({ ...row, kind: 'Setting' });
    else others.push(row);
  }
  const split = { settings, others };
  splitCommands.set(rows, split);
  return split;
}

/** What people change most. They stand under "Customize Overclock", so a search for "settings" shows real settings. */
const POPULAR_SETTINGS = ['problemLayout', 'ratingDisplay', 'hideTags', 'soundEnabled'];

function settingResult(scored: readonly ScoredRow[], settings: readonly PaletteItem[]): KindResult {
  const found = resultOf('settings', scored, LEAD_ROWS);
  const [first] = found.rows;
  if (!first?.opensSettings) return found;
  const popular = [
    ...settings.filter(({ title }) => title === 'Theme\u2026'),
    ...POPULAR_SETTINGS.flatMap((key) => settings.find((row) => row.setting === key && !row.isOption) ?? []),
  ].filter((row) => !found.rows.some(({ title }) => title === row.title));
  const total = settings.filter(({ isOption }) => !isOption).length;
  return { ...found, total, allQuery: '', rows: [...found.rows, ...popular].slice(0, LEAD_ROWS + 1) };
}

/** The running and coming contests by name, before every finished one that fits alike. */
function contestHits({ contests, upcoming }: PaletteData, lower: string): Fitted<PaletteItem>[] {
  const typed = nameQuery(expandContestAbbreviations(lower));
  const now = Date.now() / 1000;
  const coming = (upcoming ?? []).flatMap((contest): Fitted<PaletteItem>[] => {
    const [id, name, start] = contest;
    const isAsked = /^(?:next|upcoming|coming|running|live|следующий)\b/.test(lower) || lower.startsWith('следующ');
    const fit = isAsked ? NAME_FIT.wordStart : nameFit(name.toLowerCase(), typed);
    if (fit === null || fit >= NAME_FIT.inside) return [];
    const row: PaletteItem = {
      kind: 'Contest',
      title: name,
      href: nextContestHref(contest),
      ...(start > now ? { start, sub: '' } : { sub: `#${String(id)} · Running now` }),
    };
    return [{ value: row, fit: Math.min(fit, NAME_FIT.wordStart) }];
  });
  const finished = contests ? searchContestNames(contests, lower) : [];
  return [...coming, ...finished.map(({ value, fit }) => ({ value: contestItem(value), fit }))].sort(
    (a, b) => a.fit - b.fit,
  );
}

function topicRows(data: PaletteData, lower: string): PaletteItem[] {
  return topicsStartingWith(lower)
    .slice(0, 2)
    .map((tag) => ({
      kind: 'Topic',
      group: 'Problems',
      title: `Topic: ${tag}`,
      name: tag,
      sub: data.problems ? `${(tagCounts(data.problems).get(tag) ?? 0).toLocaleString()} problems` : '',
      stay: true,
      opens: true,
      run: () => {
        typeIntoPalette(`${tag} `);
      },
    }));
}

/** The problems of a filter such as "dp 1600", or the problems and the topics with the text in their name. */
function problemResult(context: ResultContext, query: string, limit: number): KindResult {
  const { data } = context;
  const { problems } = data;
  const lower = query.toLowerCase();
  const { filter, note } = usableFilter(parseFilters(query), data.settings.ratingDisplay);
  if (!problems || query.length < 2) return { kind: 'problems', ...NOTHING };
  if (filter.any && !filter.rest) {
    const isWord = !/\s|\d/.test(query);
    const named = isWord ? searchProblemNames(problems, lower).filter(({ fit }) => fit <= NAME_FIT.start) : [];
    const rows = [
      ...filterItems(context, query, filter, note, problems),
      ...named.slice(0, 2).map(({ value }) => problemItem(data, value)),
    ];
    const total =
      filter.solved !== null && data.submissions !== 'ready'
        ? 0
        : mostSolvedFirst(problems, filter, data.solved).length;
    return { kind: 'problems', rows, total, score: NAME_FIT.exact + (rows.length ? TIE.topic : Infinity) };
  }
  if (note && !filter.any && !filter.rest) return { kind: 'problems', ...NOTHING, rows: ratingNote(note) };
  if (/^#?\d+$/.test(query)) return { kind: 'problems', ...NOTHING };
  const hits = searchProblemNames(problems, lower);
  const topics = topicRows(data, lower);
  const found = resultOfHits('problems', hits, limit, (problem) => problemItem(data, problem));
  // A name that is the text goes above a topic that only starts with it.
  const isNamed = hits[0]?.fit === NAME_FIT.exact;
  return {
    ...found,
    rows: isNamed ? [...found.rows, ...topics] : [...topics, ...found.rows],
    total: found.total + topics.length,
    score: topics.length ? Math.min(found.score, NAME_FIT.start + TIE.topic) : found.score,
  };
}

function noteResult({ data }: ResultContext, query: string, limit: number): KindResult {
  const [, own = '', rest = ''] = /^((?:my )?notes?|(?:мои )?заметки)(?:\s+(.*))?$/i.exec(query) ?? [];
  const text = own ? rest : query;
  if (own && !text) {
    const newest = data.notes.toSorted((a, b) => b.t - a.t);
    return {
      kind: 'notes',
      rows: newest.slice(0, Math.min(limit, NOTES_OF_NOTES)).map((note) => noteItem(data, note, 0)),
      total: newest.length,
      score: NAME_FIT.start + TIE.notes,
    };
  }
  if (text.length < (own ? 1 : 3)) return { kind: 'notes', ...NOTHING };
  const lower = text.toLowerCase();
  const [first = ''] = nameQuery(lower).words;
  return resultOfHits('notes', searchNotes(data.notes, lower), limit, (note) =>
    noteItem(data, note, Math.max(0, note.text.toLowerCase().indexOf(first))),
  );
}

/** Puts the rows of one group under its heading, in its colour, and says on the first of them how many there are. */
function grouped({ kind, rows, total, allQuery }: KindResult, query: string): PaletteItem[] {
  const selectable = rows.filter((row) => !row.info).length;
  return rows.map((row, at) => ({
    ...row,
    of: kind,
    group: kindInfo(kind).heading,
    ...(at === 0 && { more: { total: Math.max(total, selectable), query: scopedQuery(kind, allQuery ?? query) } }),
  }));
}

/** The best match on top, then its group, then every other group in the order of {@link KINDS}. */
function inGroups(results: readonly KindResult[], query: string, hasClearBest: boolean): PaletteItem[] {
  const found = results.filter(({ rows }) => rows.length > 0);
  const lead = found.reduce<KindResult | undefined>(
    (best, result) => (!best || result.score < best.score ? result : best),
    undefined,
  );
  if (!lead) return [];
  const order = KINDS.map(({ id }) => id);
  const others = found
    .filter((result) => result !== lead)
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const rows = [
    ...grouped(lead, query),
    ...others.flatMap((result) => grouped({ ...result, rows: result.rows.slice(0, OTHER_ROWS) }, query)),
  ];
  const [first, second] = rows;
  if (!hasClearBest || !first || first.info) return rows;
  const { more, ...bestRow } = first;
  const best = { ...bestRow, group: 'Best match', isBest: true };
  if (!more || !second || second.group !== first.group) return [{ ...best, ...(more && { more }) }, ...rows.slice(1)];
  return [best, { ...second, more }, ...rows.slice(2)];
}

const countsOfItems = new WeakMap<readonly PaletteItem[], ReadonlyMap<SearchKind, number>>();
/** How many of each kind the search behind `items` found; undefined for a list that is no search. */
export const kindCounts = (items: readonly PaletteItem[]): ReadonlyMap<SearchKind, number> | undefined =>
  countsOfItems.get(items);

function counted(items: PaletteItem[], results: readonly KindResult[]): PaletteItem[] {
  countsOfItems.set(items, new Map(results.map(({ kind, total }) => [kind, total])));
  return items;
}

/**
 * Rows for a free-text query. Every kind of thing is searched at once: the kind with the best match leads, and the
 * others follow in one order that never changes. Under them stand strangers from Codeforces' handle search, then
 * matches with a typing error, then what to do when nothing matched.
 */
export function searchItems(context: ResultContext, typedQuery: string): PaletteItem[] {
  const query = withLatinId(typedQuery);
  const { data, handle: ownHandle } = context;
  const { problems } = data;
  const direct = addressItems(data, query);
  if (direct) return direct.map(asBest);
  const ids = problemIdItems(data, query);
  if (ids) return ids.map((row, at) => (at === 0 ? asBest(row) : { ...row, of: 'contests' }));
  const byNumber = contestIdItems(data, query);
  const isNumber = byNumber !== null;
  const lower = query.toLowerCase();
  const { filter } = usableFilter(parseFilters(query), data.settings.ratingDisplay);
  const isFilter = problems !== null && filter.any && !filter.rest;

  // No handle and no name holds such a character: "c++" is not everybody whose name starts with c.
  const maySearchPeople = !isNumber && !/[+#*/\\=&]/.test(query);
  const liveText = maySearchPeople && !isFilter ? liveLookupText(query) : null;
  const live = liveText ? context.liveHandles(liveText) : [];
  const people = maySearchPeople ? peopleItems(data.people, query) : null;
  const strangers = maySearchPeople ? [...(people?.strangers ?? []), ...strangerItems(data.people, query, live)] : [];

  const typedHandle = /^@(\S+)$/.exec(query)?.[1];
  const handle = typedHandle ?? (looksLikeHandle(query) && maySearchPeople ? query : null);
  const isHandle = (row: PaletteItem): boolean => row.title.toLowerCase() === handle?.toLowerCase();
  const exactPerson = handle ? (people?.rows.find(isHandle) ?? strangers.find(isHandle)) : undefined;
  const openProfile: PaletteItem | null =
    handle && !exactPerson
      ? {
          kind: 'Profile',
          title: handle,
          user: { handle, rankClass: '' },
          person: { name: '', rating: 0 },
          sub: 'Open profile',
          href: profilePath(handle),
          group: 'On Codeforces',
          isFallback: true,
        }
      : null;
  const pinned = typedHandle ? (exactPerson ?? openProfile) : null;
  const peopleRows = (people?.rows ?? []).filter((row) => row !== pinned);
  const peopleResult: KindResult = {
    kind: 'people',
    rows: [...(pinned ? [pinned] : []), ...peopleRows].slice(0, FRIEND_ROWS_OF_LEAD),
    total: Math.max(people?.total ?? 0, pinned ? 1 : 0),
    // A whole handle means that person, also where a problem has the same name: "tourist".
    score: pinned
      ? -1
      : (people?.fit ?? Infinity) +
        (people?.startsWithFriend || people?.fit === NAME_FIT.exact ? TIE.friend : TIE.people),
  };

  const isLongEnough = lower.length >= 3 && !isNumber;
  const split = commandsOfSearch(context.commands());
  const pages = isNumber
    ? []
    : [
        ...scoredRows(context.pageActions(), lower, TIE.pages),
        ...scoredRows(pageRows(context.handle), lower, TIE.pages),
        ...(lower.length >= 2 ? scoredRows(split.others, lower, TIE.pages) : []),
      ].sort((a, b) => a.score - b.score);
  const organizations = isNumber ? null : organizationItems(data.people, query, LEAD_ROWS);
  const ownInstitute = isNumber
    ? []
    : scoredRows(
        ownPlaceItems(ownHandle, data.people).filter(({ kind }) => kind === 'Organization'),
        lower,
        TIE.organizations,
      ).filter(({ score }) => score < NAME_FIT.wordStart);
  const contestRows = byNumber?.filter((row) => !row.info) ?? [];
  const results: KindResult[] = [
    peopleResult,
    problemResult(context, query, LEAD_ROWS),
    byNumber
      ? { kind: 'contests', rows: byNumber, total: contestRows.length, score: contestRows.length ? TIE.contests : 9 }
      : resultOfHits('contests', isLongEnough ? contestHits(data, lower) : [], LEAD_ROWS, (row) => row),
    {
      kind: 'organizations',
      rows: [...ownInstitute.map(({ row }) => row), ...(organizations?.rows ?? [])].slice(0, LEAD_ROWS + 1),
      total: (organizations?.total ?? 0) + ownInstitute.length,
      score: Math.min(ownInstitute[0]?.score ?? Infinity, (organizations?.fit ?? Infinity) + TIE.organizations),
    },
    resultOf(
      'places',
      isNumber || lower.length < 2 ? [] : scoredRows(placeRows(context), lower, TIE.places),
      LEAD_ROWS,
    ),
    settingResult(isNumber || lower.length < 2 ? [] : scoredRows(split.settings, lower, TIE.settings), split.settings),
    resultOf('pages', pages, LEAD_ROWS),
    noteResult(context, query, LEAD_ROWS),
  ];
  const best = Math.min(...results.map(({ score }) => score));
  const rows = inGroups(results, query, !isFilter && !isNumber && best < KEYWORD_SCORE + 1);
  const foundNothing = !rows.some((item) => !item.info);
  const foundByStart = best < NAME_FIT.words;
  const close =
    isNumber || isSearching.has(context)
      ? []
      : closeMatchItems(context, lower, { foundNothing: foundNothing || best >= NAME_FIT.inside, foundByStart });
  if (foundNothing && !close.length && !isNumber && !isSearching.has(context)) {
    const other = inOtherLayout(typedQuery);
    const found = other && mayBeOtherLayout(context, other) ? layoutItems(context, typedQuery, other) : null;
    if (found) return found;
  }
  const isRead = problems !== null && data.savedRead;
  const nobodyFound =
    data.people !== null && live !== null && live !== 'failed' && !peopleRows.length && !strangers.length;
  const isShown = new Set(rows.map((row) => `${row.kind} ${row.title}`));
  const items = [
    ...rows,
    ...strangers.filter((row) => row !== pinned),
    ...close.filter((row) => !isShown.has(`${row.kind} ${row.title}`)),
    ...(isRead && foundNothing && !close.length && !results.some((result) => result.rows.length)
      ? noMatchItems(context, query, nobodyFound)
      : []),
    ...(live === 'failed' ? [LOOKUP_FAILED] : []),
    ...(openProfile && !pinned ? [openProfile] : []),
  ];
  const looksForPerson = isRead && foundNothing && !close.length && !isNumber && /[a-z]{3}/i.test(query);
  const offersPeopleSearch = context.handle && !data.settings.peopleSearch && looksForPerson;
  // Last, and never the only row to choose, so Enter on a search cannot turn it on by accident.
  if (offersPeopleSearch && items.some((item) => !item.info))
    items.push(...peopleSearchOffer(context.turnOnPeopleSearch));
  const late = data.savedRead && !isSearching.has(context) ? lateRow(data) : null;
  if (late) items.push(late);
  return counted(withSafeFirstRow(items, query), results);
}

/** Says under the results which lists are not here, so nobody takes a missing group for "no match". */
function lateRow({ problems, contests, failed, arrived }: PaletteData): PaletteItem | null {
  const missing = [...(problems ? [] : (['problems'] as const)), ...(contests ? [] : (['contests'] as const))];
  if (!missing.length) return null;
  if (arrived && missing.every((list) => arrived.lists.has(list) || failed?.has(list)))
    return {
      kind: 'Search',
      group: 'Not here yet',
      title: 'Show what just loaded',
      sub: [...arrived.lists.keys()].join(' and '),
      stay: true,
      run: arrived.show,
    };
  const hasFailed = missing.every((list) => failed?.has(list));
  const names = missing.join(' and ');
  return {
    info: true,
    kind: 'Search',
    group: 'Not here yet',
    title: hasFailed ? `Codeforces did not send the ${names}. The next open asks again.` : `Loading the ${names}\u2026`,
    ...(!hasFailed && { loading: true }),
  };
}

/** Every name may be Latin. In Russian there are only the pages, settings and places, so nothing else is looked at. */
const mayBeOtherLayout = (context: ResultContext, other: string): boolean =>
  /[a-z]/.test(other) ||
  [pageRows(context.handle), context.commands(), placeRows(context)].some((rows) => fitRows(rows, other).length > 0);

/** The rows of the text the same keys give in the other keyboard layout, when they find something by its start. */
function layoutItems(context: ResultContext, typed: string, other: string): PaletteItem[] | null {
  const silent = { ...context, liveHandles: () => [] };
  isSearching.add(silent);
  const items = searchItems(silent, other);
  const [first] = items;
  if (!first?.isBest) return null;
  const hint: PaletteItem = {
    info: true,
    kind: 'Search',
    group: 'Best match',
    title: `“${typed}” in the other keyboard layout is “${other}”`,
  };
  const withHint = [hint, ...items];
  const counts = countsOfItems.get(items);
  if (counts) countsOfItems.set(withHint, counts);
  return withHint;
}
/** Contexts whose text was turned into the other layout already, so no text is turned back. */
const isSearching = new WeakSet<ResultContext>();

/** An action that cannot be undone at once never stands first, unless its full name is typed. */
function withSafeFirstRow(items: readonly PaletteItem[], query: string): PaletteItem[] {
  const at = items.findIndex((item) => !item.info);
  const first = items[at];
  if (!first?.isUnsafe || first.title.toLowerCase() === query.toLowerCase()) return [...items];
  const list: PaletteItem = {
    kind: first.kind,
    ...(first.of && { of: first.of }),
    ...(first.group ? { group: first.group } : {}),
    title: `Commands for “${query}”`,
    sub: `>${query}`,
    stay: true,
    run: () => {
      typeIntoPalette(`>${query}`);
    },
  };
  return items.toSpliced(at, 1, list, { ...first, isBest: false });
}

/** Every row of one kind for "settings: sound", or the whole kind without a text. */
export function scopeItems(context: ResultContext, kind: SearchKind, typedText: string): PaletteItem[] {
  const text = typedText;
  const { data } = context;
  const lower = text.toLowerCase();
  const { settings, others } = commandsOfSearch(context.commands());
  const inRows = (rows: readonly PaletteItem[]): KindResult => {
    const all = rows.filter((row) => !row.isOption);
    return text
      ? resultOf(kind, scoredRows(rows, lower, 0), SCOPE_ROWS)
      : { kind, rows: all.slice(0, SCOPE_ROWS * 3), total: all.length, score: 0 };
  };
  const pages = [...context.pageActions(), ...pageRows(context.handle), ...others];
  const found = ((): KindResult => {
    switch (kind) {
      case 'settings':
        return inRows(settings.filter((row) => !row.isTheme || row.title.endsWith('…') || text));
      case 'pages':
        return inRows(pages);
      case 'places':
        return inRows(placeRows(context));
      case 'organizations':
        return data.people ? { kind, ...organizationListItems(data.people, text), score: 0 } : { kind, ...NOTHING };
      case 'notes':
        return text
          ? noteResult(context, text, SCOPE_ROWS)
          : { ...noteResult(context, 'notes', 0), rows: newestNotes(data) };
      case 'contests': {
        const byNumber = contestIdItems(data, text);
        if (byNumber) return { kind, rows: byNumber, total: byNumber.length, score: 0 };
        return resultOfHits(kind, contestHits(data, lower || 'codeforces'), SCOPE_ROWS, (row) => row);
      }
      case 'problems': {
        const ids = problemIdItems(data, withLatinId(text));
        if (ids) return { kind, rows: ids.slice(0, 1), total: 1, score: 0 };
        if (text) return problemResult(context, text, SCOPE_ROWS);
        const newest = data.problems ?? [];
        return {
          kind,
          rows: newest.slice(0, SCOPE_ROWS).map((p) => problemItem(data, p)),
          total: newest.length,
          score: 0,
        };
      }
      case 'people':
        return { kind, ...NOTHING };
    }
  })();
  const { heading } = kindInfo(kind);
  if (!found.rows.length) {
    const close = text ? closeMatchItems(context, lower, { foundNothing: true, foundByStart: false }) : [];
    const late =
      (kind === 'problems' && !data.problems) || (kind === 'contests' && !data.contests) ? lateRow(data) : null;
    if (late) return [{ ...late, of: kind, group: heading }, ...close];
    const isLoading = kind === 'organizations' && !data.people?.organizations.size;
    return [
      {
        info: true,
        kind: 'Search',
        group: heading,
        of: kind,
        title: isLoading ? 'Loading…' : text ? `Nothing here for “${text}”` : `No ${heading.toLowerCase()} yet`,
        loading: isLoading,
      },
      ...close,
    ];
  }
  const cut = found.total > found.rows.length ? `, the first ${String(found.rows.length)} are here` : '';
  const items = [
    {
      info: true,
      kind: 'Search',
      group: heading,
      of: kind,
      title: '',
      note: `${found.total.toLocaleString('en-US')} ${found.total === 1 ? 'match' : text ? 'matches' : 'in all'}${cut}`,
    },
    ...found.rows.map((row) => ({ ...row, of: kind, group: heading })),
  ];
  countsOfItems.set(items, new Map([[kind, found.total]]));
  return items;
}

const newestNotes = (data: PaletteData): PaletteItem[] =>
  data.notes
    .toSorted((a, b) => b.t - a.t)
    .slice(0, SCOPE_ROWS)
    .map((note) => noteItem(data, note, 0));

/**
 * Rows for text that matched nothing: what was searched, a search on Codeforces itself and a hint on what the palette
 * reads. A kind of thing that is still being read is not named, because it may match yet.
 */
function noMatchItems({ data, handle }: ResultContext, query: string, nobodyFound: boolean): PaletteItem[] {
  const form = document.querySelector<HTMLFormElement>('.menu-list-container form[action="/search"]');
  const input = form?.querySelector<HTMLInputElement>('input[name="query"]');
  const searched = ['problem', data.contests && 'contest', 'note', nobodyFound && 'person'].filter(
    (kind) => typeof kind === 'string',
  );
  const waitsForColleges = handle && data.settings.peopleSearch && data.people && !data.people.organizations.size;
  return [
    {
      info: true,
      kind: 'Search',
      title: `No ${searched.slice(0, -1).join(', ')} or ${searched.at(-1) ?? ''} matches`,
      sub: '',
    },
    waitsForColleges
      ? { info: true, kind: 'Search', title: 'The list of your organization is not read yet', sub: '' }
      : null,
    form && input
      ? {
          kind: 'Search',
          title: `Search Codeforces for \u201c${query}\u201d`,
          sub: '',
          isFallback: true,
          run: () => {
            input.value = query;
            form.requestSubmit();
          },
        }
      : null,
    {
      info: true,
      kind: 'Search',
      title: '',
      note: 'Try 1915F, a contest id, "edu 171", "dp 1600 unsolved", @handle, or > for commands.',
    },
  ].filter((item) => item !== null);
}
