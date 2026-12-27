import type { ContestProblems } from '@/platforms/codeforces/api/queries';
import type { ContestEmblemId, ParsedContestName } from '@/platforms/codeforces/contest-name';
import {
  buildPracticeLog,
  type MarkState,
  type RunKind,
  runsOfLog,
} from '@/platforms/codeforces/practice/practice-log';
import type { ParticipantTypeCode, SubmissionSummary } from '@/platforms/codeforces/submission-summary';

/** Two of the 100 newest contests have more letters; a wider strip would cut the titles of the other 98. */
export const TRACKS = 'ABCDEFGHIJ';

export interface GridProblem {
  readonly index: string;
  readonly name: string;
  /** 0 while Codeforces has not rated the problem. */
  readonly rating: number;
}

/** A past contest of the page. */
export interface GridContest {
  readonly id: number;
  readonly name: ParsedContestName;
  /** Equal for contests that start in the same minute. */
  readonly start: string;
}

/** What the user did on one problem of one contest. */
export interface Attempt {
  /** Unix time of the first accepted submission, or 0. */
  solvedAt: number;
  /** The kind of run it was solved in, or `null` when it was not solved with a contest clock running. */
  solvedInRun: RunKind | null;
  /** Judged submissions before the first accepted one, or all of them while there is none. */
  wrongTries: number;
  /** The solve that counts was sent by a team. */
  withTeam: boolean;
  /** The solve that counts was sent as a writer or a tester of the contest. */
  asWriter: boolean;
}

/** The contests a user has a part in. */
export interface Roles {
  /** With a submission while the contest or a virtual run went on, or with a rating change. Practice is no part. */
  readonly tookPart: ReadonlySet<number>;
  /** With a submission as a writer or a tester. */
  readonly wrote: ReadonlySet<number>;
}

/** `ratedIn` are the contests of the user's rating history. */
export function rolesOf(summary: Pick<SubmissionSummary, 'log'> | null, ratedIn: Iterable<number>): Roles {
  const tookPart = new Set(ratedIn);
  const wrote = new Set<number>();
  for (const [contestId, , , , , type] of summary?.log ?? []) {
    if (type === 'M') wrote.add(contestId);
    else if (type !== 'P') tookPart.add(contestId);
  }
  return { tookPart, wrote };
}

/** The attempts of a user, and the problems they name, by contest and by problem index. */
export type Attempts = ReadonlyMap<
  number,
  ReadonlyMap<string, { readonly problem: GridProblem; readonly did: Attempt }>
>;

const RUNS_BY_WEIGHT: readonly RunKind[] = ['virtual', 'unofficial', 'official'];
const TYPE_OF_RUN: Readonly<Partial<Record<RunKind, ParticipantTypeCode>>> = {
  virtual: 'V',
  unofficial: 'O',
  official: 'C',
};

/** The problems solved during a run, as My practice counts them: officially, out of competition or in a virtual run. */
function solvedInRuns(summary: SubmissionSummary): ReadonlyMap<string, RunKind> {
  const log = buildPracticeLog({
    summary,
    contests: null,
    problemset: null,
    contestProblems: new Map(),
    notes: [],
    notesNotReviewed: 0,
    timers: new Map(),
    saved: new Map(),
    nowMs: Date.now(),
  });
  const kinds = new Map<string, RunKind>();
  // The heaviest kind comes last and stays: an official solve is not called a virtual one.
  for (const run of runsOfLog(log).toSorted((a, b) => RUNS_BY_WEIGHT.indexOf(a.kind) - RUNS_BY_WEIGHT.indexOf(b.kind)))
    for (const { key, state } of run.marks) if (state === 'in') kinds.set(key, run.kind);
  return kinds;
}

/**
 * Reads the stored submissions to these contests once for the whole page. As in My practice, a submission still in
 * testing or with a compilation error is not a try.
 */
export function attemptsOf(stored: SubmissionSummary | null, contestIds: Iterable<number>): Attempts {
  const attempts = new Map<number, Map<string, { problem: GridProblem; did: Attempt }>>();
  if (!stored) return attempts;
  const wanted = new Set(contestIds);
  const summary: SubmissionSummary = {
    ...stored,
    log: stored.log.filter(([contestId]) => wanted.has(contestId)),
    problems: stored.problems.filter(({ contestId = 0 }) => wanted.has(contestId)),
    gymLog: [],
  };
  const runs = solvedInRuns(summary);
  for (const { contestId, index, name, rating } of summary.problems) {
    if (contestId === undefined) continue;
    let ofContest = attempts.get(contestId);
    if (!ofContest) {
      ofContest = new Map<string, { problem: GridProblem; did: Attempt }>();
      attempts.set(contestId, ofContest);
    }
    ofContest.set(index, {
      problem: { index, name, rating },
      did: {
        solvedAt: 0,
        solvedInRun: runs.get(`${String(contestId)}${index}`) ?? null,
        wrongTries: 0,
        withTeam: false,
        asWriter: false,
      },
    });
  }
  const told = new Set<Attempt>();
  for (const [contestId, index, verdict, at, , type, , , team] of summary.log) {
    const did = attempts.get(contestId)?.get(index)?.did;
    if (!did || verdict === 'TESTING' || verdict === 'COMPILATION_ERROR') continue;
    if (verdict !== 'OK') {
      if (!did.solvedAt) did.wrongTries++;
      continue;
    }
    did.solvedAt ||= at;
    if (told.has(did) || (did.solvedInRun && TYPE_OF_RUN[did.solvedInRun] !== type)) continue;
    told.add(did);
    did.withTeam = team === 1;
    did.asWriter = type === 'M';
  }
  return attempts;
}

/**
 * What the grid may say about a contest's problems. `blank`: nothing is read yet. `waiting`: some problems can be
 * missing and their list is asked for. `partial`: the same, and no list will come on this visit. `none`: Codeforces has
 * no list to give. Only `complete` shows which problems do not exist, and a count.
 */
export type ListState = 'blank' | 'waiting' | 'partial' | 'none' | 'complete';

export interface GridCell {
  /** Problem key, for example `2190D`. */
  readonly key: string;
  readonly contestId: number;
  readonly problem: GridProblem;
  /** `null` while the user's submissions are not known. */
  readonly state: MarkState | null;
  readonly did: Attempt | null;
  /** "Div. 1": the user solved the problem there and not here. */
  readonly solvedInTwin: string | null;
}

export interface GridTrack {
  /** From 1. */
  readonly column: number;
  /** More than one for a split problem, such as D1 and D2. */
  readonly cells: readonly GridCell[];
}

export interface GridRow {
  readonly id: number;
  readonly list: ListState;
  readonly tracks: readonly GridTrack[];
  /** The problems past the ninth letter, together in the last track, when a contest has more letters than tracks. */
  readonly more: readonly GridCell[];
  readonly cells: readonly GridCell[];
  /** Problems solved at any time, here or in a twin, over every part of a split problem. The one count of a row. */
  readonly solved: number;
  readonly solvedInContest: number;
  /** False while the user's submissions are not known: the row then says nothing of them. */
  readonly isKnown: boolean;
  readonly tookPart: boolean;
  readonly wrote: boolean;
}

/** What is known about the problems of the page's contests and of the ones that started together with them. */
export interface GridSources {
  /** The problemset by contest; `null` until it is read. */
  readonly problemset: ReadonlyMap<number, readonly GridProblem[]> | null;
  /** The lists from the contests' own pages, which are whole, and those found in submissions, which may not be. */
  readonly exact: ReadonlyMap<number, ContestProblems>;
  /** Contests whose exact list will not come on this visit. */
  readonly unanswered: ReadonlySet<number>;
  /** `null` while the user's submissions are not known; empty for a user without one. */
  readonly attempts: Attempts | null;
  readonly roles: Roles;
}

export interface Sibling {
  readonly id: number;
  /** "Div. 1". */
  readonly label: string;
}

/** The contests that start together with each contest. */
export type Siblings = ReadonlyMap<number, readonly Sibling[]>;

const indexOrder = new Intl.Collator('en', { numeric: true });

/** Every known problem of a contest in contest order: its exact list, the problemset, then what the user submitted. */
function knownProblems(id: number, siblings: readonly Sibling[], sources: GridSources): GridProblem[] {
  const { problemset, exact, attempts } = sources;
  const problems = new Map<string, GridProblem>();
  const lists: readonly (readonly GridProblem[])[] = [
    problemset?.get(id) ?? [],
    [...(attempts?.get(id)?.values() ?? [])].map(({ problem }) => problem),
    exact.get(id)?.problems ?? [],
  ];
  for (const list of lists)
    for (const { index, name, rating } of list) {
      const known = problems.get(index);
      // An exact list is kept for months, so it can be older than a rating.
      if (!known || (!known.rating && rating)) problems.set(index, { index, name: known?.name ?? name, rating });
    }
  // The problemset lists a problem of two parallel rounds, with its rating, under one of them only.
  const rated = new Map(
    siblings.flatMap((sibling) =>
      (problemset?.get(sibling.id) ?? []).map(({ name, rating }): [string, number] => [name, rating]),
    ),
  );
  return [...problems.values()]
    .map((problem) => (problem.rating ? problem : { ...problem, rating: rated.get(problem.name) ?? 0 }))
    .toSorted((a, b) => indexOrder.compare(a.index, b.index));
}

/**
 * True for a contest whose problems the problemset can miss: it has none, or a contest with a lower id started together
 * with it and holds the problems both share.
 */
export function needsExactList(id: number, siblings: readonly Sibling[], sources: GridSources): boolean {
  if (sources.exact.get(id)?.isWhole) return false;
  return !sources.problemset?.get(id)?.length || siblings.some((sibling) => sibling.id < id);
}

function listState(id: number, siblings: readonly Sibling[], sources: GridSources, known: number): ListState {
  if (!sources.problemset && !sources.exact.get(id)?.problems.length) return 'blank';
  if (!needsExactList(id, siblings, sources)) return 'complete';
  const isAsked = Boolean(sources.exact.get(id)?.askedAtMs);
  if (!isAsked && !sources.unanswered.has(id)) return 'waiting';
  return isAsked && !known ? 'none' : 'partial';
}

const LETTER_INDEX = /^[A-Z]/;

/** The place of each problem's letter, from 0. The few contests with numbers for letters count in order. */
function lettersOf(cells: readonly GridCell[]): number[] {
  if (cells.every(({ problem }) => LETTER_INDEX.test(problem.index)))
    return cells.map(({ problem }) => problem.index.charCodeAt(0) - 65);
  return cells.map((_, place) => place);
}

/** The letter of a problem picks its track, so column A is problem A in every row and a split moves no later letter. */
function tracksOf(cells: readonly GridCell[]): Pick<GridRow, 'tracks' | 'more'> {
  const letters = lettersOf(cells);
  const isOver = letters.some((letter) => letter >= TRACKS.length);
  const last = isOver ? TRACKS.length - 1 : TRACKS.length;
  const byColumn = new Map<number, GridCell[]>();
  const more: GridCell[] = [];
  for (const [i, cell] of cells.entries()) {
    const letter = letters[i] ?? 0;
    if (letter >= last) more.push(cell);
    else byColumn.set(letter + 1, [...(byColumn.get(letter + 1) ?? []), cell]);
  }
  return { tracks: [...byColumn].map(([column, own]) => ({ column, cells: own })), more };
}

/**
 * One row of the grid. A twin is a problem with the same name in a contest that started together with this one. Its
 * solve counts here as solved later, never as solved in the contest: the user did not take part in this one.
 */
export function gridRow({ id }: GridContest, siblings: readonly Sibling[], sources: GridSources): GridRow {
  const problems = knownProblems(id, siblings, sources);
  const { attempts, roles } = sources;
  const own = attempts?.get(id);
  const solvedInTwin = new Map<string, string>();
  for (const sibling of siblings)
    for (const { problem, did } of attempts?.get(sibling.id)?.values() ?? [])
      if (did.solvedAt) solvedInTwin.set(problem.name, sibling.label);
  const cells = problems.map((problem): GridCell => {
    const did = own?.get(problem.index)?.did ?? null;
    const twin = did?.solvedAt ? null : (solvedInTwin.get(problem.name) ?? null);
    return {
      key: `${String(id)}${problem.index}`,
      contestId: id,
      problem,
      state: attempts && stateOf(did, twin),
      did,
      solvedInTwin: twin,
    };
  });
  return {
    id,
    list: listState(id, siblings, sources, problems.length),
    ...tracksOf(cells),
    cells,
    solved: cells.filter(isSolved).length,
    solvedInContest: cells.filter(({ state }) => state === 'in').length,
    isKnown: attempts !== null,
    tookPart: roles.tookPart.has(id),
    wrote: roles.wrote.has(id),
  };
}

function stateOf(did: Attempt | null, twin: string | null): MarkState {
  if (did?.solvedInRun) return 'in';
  if (did?.solvedAt || twin) return 'later';
  return did?.wrongTries ? 'failed' : 'untried';
}

export const isSolved = ({ state }: GridCell): boolean => state === 'in' || state === 'later';

/** The state of the "+N" cell: solved when a problem behind it is, else tried when one is. */
export function stateOfMore(more: readonly GridCell[]): MarkState | null {
  if (more.some(({ state }) => state === null)) return null;
  if (more.some(isSolved)) return 'later';
  return more.some(({ state }) => state === 'failed') ? 'failed' : 'untried';
}

/** A split problem drawn as one cell. `share` is "1/2" when only some parts are solved, so it never looks finished. */
export function joinedParts(parts: readonly GridCell[]): {
  readonly state: MarkState | null;
  readonly share: string | null;
} {
  const solved = parts.filter(isSolved).length;
  return {
    state: parts.every(({ state }) => state === 'in') ? 'in' : stateOfMore(parts),
    share: solved > 0 && solved < parts.length ? `${String(solved)}/${String(parts.length)}` : null,
  };
}

/** Pairs the contests that start together. */
export function siblingsOf(contests: readonly GridContest[], label: (name: ParsedContestName) => string): Siblings {
  const together = new Map<string, GridContest[]>();
  for (const contest of contests) together.set(contest.start, [...(together.get(contest.start) ?? []), contest]);
  return new Map(
    contests.map((contest) => [
      contest.id,
      (together.get(contest.start) ?? [])
        .filter(({ id }) => id !== contest.id)
        .map(({ id, name }) => ({ id, label: label(name) })),
    ]),
  );
}

export interface GridTotals {
  readonly solved: number;
  readonly problems: number;
  readonly contests: number;
  /** Contests with every problem solved, without the ones the user wrote or tested. */
  readonly complete: number;
}

/** The totals of some rows. A problem that two of them share counts once. */
export function totalsOf(rows: readonly GridRow[], siblings: Siblings): GridTotals {
  const problems = new Map<string, boolean>();
  let complete = 0;
  for (const row of rows) {
    if (row.list === 'complete' && !row.wrote && row.cells.length > 0 && row.solved === row.cells.length) complete++;
    const group = Math.min(row.id, ...(siblings.get(row.id) ?? []).map(({ id }) => id));
    const isShared = group !== row.id || (siblings.get(row.id)?.length ?? 0) > 0;
    for (const cell of row.cells) {
      const id = isShared ? `${String(group)}|${cell.problem.name}` : cell.key;
      problems.set(id, problems.get(id) === true || isSolved(cell));
    }
  }
  return {
    solved: [...problems.values()].filter(Boolean).length,
    problems: problems.size,
    contests: rows.length,
    complete,
  };
}

/** The contests a user took part in, on this page and on the others. */
export interface PageShare {
  readonly here: number;
  readonly elsewhere: number;
}

/** A page with fewer rows of the user than this looks like an empty grid. */
const FEW_ROWS = 3;
/** On a shorter page every row is in sight, so it needs no line. */
const LONG_PAGE_ROWS = 10;

/**
 * The user's share of a page that holds almost nothing of theirs, although they took part in contests; else `null`.
 * It is `null` too while the submissions are not known, and for a user who never took part.
 */
export function thinPageShare(rows: readonly GridRow[], { tookPart }: Roles): PageShare | null {
  if (!tookPart.size || rows.length < LONG_PAGE_ROWS || rows.some(({ isKnown }) => !isKnown)) return null;
  const own = rows.filter((row) => row.tookPart || row.wrote || row.cells.some(({ did }) => did !== null));
  if (own.length >= FEW_ROWS) return null;
  const here = rows.filter((row) => row.tookPart).length;
  return { here, elsewhere: tookPart.size - here };
}

export const KINDS = [
  ['div1', 'Div. 1'],
  ['div2', 'Div. 2'],
  ['div12', 'Div. 1 + 2'],
  ['div3', 'Div. 3'],
  ['div4', 'Div. 4'],
  ['edu', 'Educational'],
  ['global', 'Global'],
  ['other', 'Other'],
] as const satisfies readonly (readonly [ContestEmblemId | 'other', string])[];

export type GridKind = (typeof KINDS)[number][0];

export function kindOf({ emblem }: Pick<ParsedContestName, 'emblem'>): GridKind {
  return KINDS.find(([kind]) => kind === emblem)?.[0] ?? 'other';
}

export const ROW_FILTERS = [
  ['all', 'All'],
  ['took', 'Took part'],
  ['failed', 'Tried, not solved'],
  ['untried', 'Not tried'],
] as const;

export type RowFilter = (typeof ROW_FILTERS)[number][0];

/** While the submissions are not known every row passes: a hidden row would say that the user did not take part. */
export function passesRowFilter({ cells, isKnown, tookPart }: GridRow, filter: RowFilter): boolean {
  if (filter === 'all' || !isKnown) return true;
  if (filter === 'took') return tookPart;
  if (filter === 'failed') return cells.some(({ state }) => state === 'failed');
  return !tookPart && cells.every(({ state }) => state === 'untried');
}

/** The title of a row, short because the emblem before it says the division and the series. */
export function shortTitle({ kind, numberLabel, title }: ParsedContestName): string {
  if (!numberLabel) return title;
  if (kind === 'round') return `Round ${numberLabel}`;
  if (kind === 'educational') return `Educational ${numberLabel}`;
  if (kind === 'global') return `Global ${numberLabel}`;
  if (kind === 'testing') return `Testing ${numberLabel}`;
  return title;
}
