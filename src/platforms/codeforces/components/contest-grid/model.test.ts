import type { ContestProblems } from '@/platforms/codeforces/api/queries';
import type { ParticipantType, Verdict } from '@/platforms/codeforces/api/types';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import { buildPracticeLog, runsOfLog } from '@/platforms/codeforces/practice/practice-log';
import {
  OUTSIDE_CONTEST_SECONDS,
  type ParticipantTypeCode,
  type SubmissionLogEntry,
  type SubmissionSummary,
  summarizeSubmissions,
} from '@/platforms/codeforces/submission-summary';

import { siblingLabel } from './contest-grid';
import {
  attemptsOf,
  type GridContest,
  type GridProblem,
  type GridRow,
  gridRow,
  type GridSources,
  kindOf,
  passesRowFilter,
  rolesOf,
  ROW_FILTERS,
  shortTitle,
  siblingsOf,
  stateOfMore,
  thinPageShare,
  totalsOf,
} from './model';

const contest = (id: number, name: string, start = `start ${String(id)}`): GridContest => ({
  id,
  name: parseContestName(name),
  start,
});

const problemsNamed = (names: Readonly<Record<string, string>>): GridProblem[] =>
  Object.entries(names).map(([index, name]) => ({ index, name, rating: 0 }));
const problems = (indexes: string): GridProblem[] =>
  problemsNamed(Object.fromEntries(indexes.split(' ').map((index) => [index, `Problem ${index}`])));

type Did = readonly [contestId: number, index: string, verdict: string, type?: ParticipantTypeCode, name?: string];

function summary(...submissions: Did[]): SubmissionSummary {
  return {
    verdicts: {},
    languages: {},
    solveDays: [],
    attemptedInContest: {},
    gymLog: [],
    totalSubmissions: submissions.length,
    log: submissions.map(([contestId, index, verdict, type = 'P'], i): SubmissionLogEntry => [
      contestId,
      index,
      verdict,
      1000 + i,
      0,
      type,
      0,
      0,
      0,
    ]),
    problems: submissions.map(([contestId, index, , , name = `Problem ${index}`]) => ({
      key: `${String(contestId)}${index}`,
      contestId,
      index,
      name,
      rating: 0,
      tags: [],
      problemsetName: undefined,
      solvedAt: 0,
      tries: 0,
      triesBeforeAc: 0,
      lastAt: 0,
      contestSolve: false,
      lastVerdict: '',
    })),
  };
}

const list = (own: readonly GridProblem[], more: Partial<ContestProblems> = {}): ContestProblems => ({
  name: '',
  problems: own.map((problem) => ({ ...problem, tags: [] })),
  isWhole: own.length > 0,
  askedAtMs: Date.now(),
  ...more,
});

const sources = (
  problemset: Readonly<Record<number, readonly GridProblem[]>>,
  submissions: readonly Did[] = [],
  more: Partial<GridSources> = {},
): GridSources => ({
  problemset: new Map(Object.entries(problemset).map(([id, own]) => [Number(id), own])),
  exact: new Map(),
  unanswered: new Set(),
  attempts: attemptsOf(
    summary(...submissions),
    submissions.map(([contestId]) => contestId),
  ),
  roles: rolesOf(summary(...submissions), []),
  ...more,
});

const ROUND = contest(2000, 'Codeforces Round 1132 (Div. 2)');
const row = (indexes: string, submissions: readonly Did[] = []): GridRow =>
  gridRow(ROUND, [], sources({ 2000: problems(indexes) }, submissions));
const strip = ({ tracks }: GridRow): string =>
  tracks
    .map(({ column, cells }) => `${String(column)}:${cells.map(({ problem }) => problem.index).join('+')}`)
    .join(' ');
const states = ({ cells }: GridRow): string => cells.map(({ state }) => state).join(' ');

describe('the tracks of a contest', () => {
  it.each([
    ['A B C D1 D2 E F', '1:A 2:B 3:C 4:D1+D2 5:E 6:F', ''],
    ['A1 A2 B C D E1 E2', '1:A1+A2 2:B 3:C 4:D 5:E1+E2', ''],
    ['A C', '1:A 3:C', ''],
    ['A B C D E F G H I J', '1:A 2:B 3:C 4:D 5:E 6:F 7:G 8:H 9:I 10:J', ''],
    ['A B C D E F G H I J K L M', '1:A 2:B 3:C 4:D 5:E 6:F 7:G 8:H 9:I', 'J K L M'],
    ['01 02 03', '1:01 2:02 3:03', ''],
  ])('%s', (indexes, tracks, more) => {
    const drawn = row(indexes);
    expect(strip(drawn)).toBe(tracks);
    expect(drawn.more.map(({ problem }) => problem.index).join(' ')).toBe(more);
  });
});

describe('what the user did', () => {
  it('tells an official solve, a later one, a try and nothing apart', () => {
    const drawn = row('A B C D E F G H', [
      [2000, 'A', 'WRONG_ANSWER', 'C'],
      [2000, 'A', 'OK', 'C'],
      [2000, 'B', 'OK', 'P'],
      [2000, 'C', 'OK', 'V'],
      [2000, 'H', 'OK', 'O'],
      [2000, 'D', 'WRONG_ANSWER', 'C'],
      [2000, 'E', 'COMPILATION_ERROR', 'C'],
      [2000, 'F', 'TESTING', 'C'],
    ]);
    expect(states(drawn)).toBe('in later in failed untried untried untried in');
    expect(drawn.cells[0]?.did?.wrongTries).toBe(1);
    expect([0, 1, 2, 7].map((i) => drawn.cells[i]?.did?.solvedInRun)).toEqual([
      'official',
      null,
      'virtual',
      'unofficial',
    ]);
    expect([drawn.solved, drawn.solvedInContest]).toEqual([4, 3]);
  });

  it('agrees with My practice on a list of mixed submissions', () => {
    const START = 1_760_000_000;
    const OUTSIDE = OUTSIDE_CONTEST_SECONDS;
    const sent: readonly (readonly [string, Verdict, ParticipantType, at: number, relative: number])[] = [
      ['A', 'OK', 'CONTESTANT', 600, 600],
      ['B', 'WRONG_ANSWER', 'CONTESTANT', 900, 900],
      ['B', 'OK', 'PRACTICE', 90_000, OUTSIDE],
      ['C', 'OK', 'OUT_OF_COMPETITION', 700, 700],
      ['D', 'OK', 'PRACTICE', 80_000, OUTSIDE],
      ['D', 'OK', 'VIRTUAL', 500_600, 600],
      ['E', 'WRONG_ANSWER', 'VIRTUAL', 500_900, 900],
      ['F', 'OK', 'VIRTUAL', 501_000, 1000],
      ['G', 'OK', 'MANAGER', 1000, 1000],
      ['H', 'OK', 'CONTESTANT', 90_100, OUTSIDE],
      ['I', 'COMPILATION_ERROR', 'CONTESTANT', 1100, 1100],
    ];
    const mixed = summarizeSubmissions(
      sent.map(([index, verdict, participantType, at, relativeTimeSeconds], id) => ({
        id,
        creationTimeSeconds: START + at,
        relativeTimeSeconds,
        problem: { contestId: 2000, index, name: `Problem ${index}`, tags: [] },
        author: { members: [{ handle: 'me' }], participantType, ghost: false },
        programmingLanguage: 'C++',
        verdict,
        passedTestCount: 1,
        timeConsumedMillis: 1,
        memoryConsumedBytes: 1,
      })),
    );
    const log = buildPracticeLog({
      summary: mixed,
      contests: { 2000: [7200, START, ROUND.name.raw, 1] },
      problemset: [],
      contestProblems: new Map(),
      notes: [],
      notesNotReviewed: 0,
      timers: new Map(),
      saved: new Map(),
      nowMs: (START + 600_000) * 1000,
    });
    // A contest can have several runs in the log and has one row in the grid: a solve in any of them is "in contest".
    const inPractice = new Map<string, string>();
    for (const { marks } of runsOfLog(log))
      for (const { index, state } of marks) if (inPractice.get(index) !== 'in') inPractice.set(index, state);
    const drawn = gridRow(
      ROUND,
      [],
      sources({ 2000: problems('A B C D E F G H I') }, [], { attempts: attemptsOf(mixed, [2000]) }),
    );
    expect(drawn.cells.map(({ problem, state }) => [problem.index, state])).toEqual([...inPractice]);
    expect(states(drawn)).toBe('in later in in failed in later later untried');
  });

  it('keeps a hidden try or solve visible in the last cell of a long contest', () => {
    const long = 'A B C D E F G H I J K L M';
    expect(stateOfMore(row(long).more)).toBe('untried');
    expect(stateOfMore(row(long, [[2000, 'L', 'WRONG_ANSWER']]).more)).toBe('failed');
    expect(
      stateOfMore(
        row(long, [
          [2000, 'L', 'WRONG_ANSWER'],
          [2000, 'M', 'OK'],
        ]).more,
      ),
    ).toBe('later');
  });
});

describe('contests that start together', () => {
  const div1 = contest(100, 'Codeforces Round 1133 (Div. 1)', 'same');
  const div2 = contest(101, 'Codeforces Round 1133 (Div. 2)', 'same');
  const siblings = siblingsOf([div2, div1], siblingLabel);
  const problemset = {
    100: problemsNamed({ A: 'Shared', B: 'Hard' }).map((problem) => ({ ...problem, rating: 1700 })),
    101: problemsNamed({ A: 'Easy', B: 'Warm up' }),
  };
  const exact = new Map([[101, list(problemsNamed({ A: 'Easy', B: 'Warm up', C: 'Shared' }))]]);
  const draw = (id: GridContest, from: GridSources): GridRow => gridRow(id, siblings.get(id.id) ?? [], from);

  it('waits for the list of the half whose shared problems the problemset has elsewhere', () => {
    expect(draw(div1, sources(problemset)).list).toBe('complete');
    expect(draw(div2, sources(problemset)).list).toBe('waiting');
    expect(draw(div2, sources(problemset, [], { unanswered: new Set([101]) })).list).toBe('partial');
    expect(draw(div2, sources(problemset, [], { exact })).list).toBe('complete');
    const found = new Map([[101, list(problemsNamed({ C: 'Shared' }), { isWhole: false })]]);
    expect(draw(div2, sources(problemset, [], { exact: found }))).toMatchObject({
      list: 'partial',
      cells: [{ key: '101A' }, { key: '101B' }, { key: '101C' }],
    });
  });

  it('marks a solve in either half as solved later in the other, and counts it once', () => {
    const inDiv1 = sources(problemset, [[100, 'A', 'OK', 'C', 'Shared']], { exact });
    const twin = draw(div2, inDiv1);
    expect(states(twin)).toBe('untried untried later');
    expect(twin.cells[2]?.solvedInTwin).toBe('Div. 1');
    expect([twin.tookPart, draw(div1, inDiv1).tookPart]).toEqual([false, true]);
    expect(states(draw(div1, inDiv1))).toBe('in untried');
    expect(totalsOf([twin, draw(div1, inDiv1)], siblings)).toEqual({
      solved: 1,
      problems: 4,
      contests: 2,
      complete: 0,
    });

    const inDiv2 = sources(problemset, [[101, 'C', 'OK', 'C', 'Shared']], { exact });
    expect(states(draw(div1, inDiv2))).toBe('later untried');
    expect(draw(div1, inDiv2).cells[0]?.solvedInTwin).toBe('Div. 2');
  });

  it('gives a shared problem the rating the problemset has under the other half', () => {
    expect(draw(div2, sources(problemset, [], { exact })).cells[2]?.problem.rating).toBe(1700);
  });

  it('finds no twin under another name or another start', () => {
    const other = sources({ ...problemset, 100: problemsNamed({ A: 'Else' }) }, [[100, 'A', 'OK', 'C', 'Else']], {
      exact,
    });
    expect(states(draw(div2, other))).toBe('untried untried untried');
    const apart = contest(100, 'Codeforces Round 1133 (Div. 1)', 'another day');
    expect(siblingsOf([div2, apart], siblingLabel).get(101)).toEqual([]);
  });
});

describe('what a row may say', () => {
  it('says nothing before the problemset is read, and that a list does not exist only after Codeforces refused it', () => {
    expect(gridRow(ROUND, [], sources({}, [], { problemset: null })).list).toBe('blank');
    expect(gridRow(ROUND, [], sources({})).list).toBe('waiting');
    expect(gridRow(ROUND, [], sources({}, [], { exact: new Map([[2000, list([], { refused: true })]]) })).list).toBe(
      'none',
    );
    expect(gridRow(ROUND, [], sources({}, [], { unanswered: new Set([2000]) })).list).toBe('partial');
  });

  it('gives each filter another set of rows', () => {
    const rows = [
      row('A B', [[2000, 'A', 'OK', 'C']]),
      row('A B', [[2000, 'A', 'WRONG_ANSWER', 'V']]),
      row('A B', [[2000, 'A', 'OK', 'P']]),
      row('A B'),
    ];
    const passing = ROW_FILTERS.map(([filter]) => rows.map((each) => passesRowFilter(each, filter)));
    expect(passing).toEqual([
      [true, true, true, true],
      [true, true, false, false],
      [false, true, false, false],
      [false, false, false, true],
    ]);
  });

  it.each(['C', 'V', 'O'] as const)('counts a submission of type %s as taking part, also one that failed', (type) => {
    expect(row('A B', [[2000, 'A', 'WRONG_ANSWER', type]]).tookPart).toBe(true);
  });

  it.each([
    ['practice', 'P'],
    ['a writer or tester', 'M'],
  ] as const)('does not count %s as taking part', (_, type) => {
    expect(row('A B', [[2000, 'A', 'OK', type]]).tookPart).toBe(false);
  });

  it('counts a contest of the rating history without a stored submission as taken part in', () => {
    const roles = rolesOf(null, [2000]);
    expect(gridRow(ROUND, [], sources({ 2000: problems('A') }, [], { roles })).tookPart).toBe(true);
  });

  it('hides no row while the submissions are not known', () => {
    const unknown = gridRow(ROUND, [], sources({ 2000: problems('A B') }, [], { attempts: null }));
    expect(unknown.cells.map(({ state }) => state)).toEqual([null, null]);
    for (const [filter] of ROW_FILTERS) expect(passesRowFilter(unknown, filter)).toBe(true);
  });

  it.each([
    ['one row of the user', 100, [2000, 7, 8], { here: 1, elsewhere: 2 }],
    ['no row of the user', 100, [7, 8], { here: 0, elsewhere: 2 }],
    ['three rows of the user', 100, [2000, 2001, 2002, 7], null],
    ['a short page', 9, [2000, 7], null],
    ['a user who never took part', 100, [], null],
  ])('tells a page with almost nothing of the user: %s', (_, length, ratedIn, share) => {
    const roles = rolesOf(null, ratedIn);
    const rows = (known: boolean): GridRow[] =>
      Array.from({ length }, (_row, i) =>
        gridRow(contest(2000 + i, 'Round'), [], sources({}, [], { roles, ...(!known && { attempts: null }) })),
      );
    expect(thinPageShare(rows(true), roles)).toEqual(share);
    expect(thinPageShare(rows(false), roles)).toBeNull();
  });

  it('does not call a contest complete that the user wrote', () => {
    const complete = (type: ParticipantTypeCode): number =>
      totalsOf([row('A', [[2000, 'A', 'OK', type]])], new Map()).complete;
    expect([complete('C'), complete('M')]).toEqual([1, 0]);
  });

  it.each([
    ['Codeforces Round 1141 (Div. 2)', 'Round 1141', 'div2'],
    ['Educational Codeforces Round 197 (Rated for Div. 2)', 'Educational 197', 'edu'],
    ['Codeforces Global Round 31 (Div. 1 + Div. 2)', 'Global 31', 'global'],
    ['Kotlin Heroes: Episode 15', 'Kotlin Heroes: Episode 15', 'other'],
  ])('%s is "%s"', (name, title, kind) => {
    const parsed = parseContestName(name);
    expect([shortTitle(parsed), kindOf(parsed)]).toEqual([title, kind]);
  });
});
