import type { ContestInfo, ContestProblems, ProblemsetProblem } from '../api/queries';
import type { ParticipantType, Submission, Verdict } from '../api/types';
import { OUTSIDE_CONTEST_SECONDS, summarizeSubmissions } from '../submission-summary';
import {
  buildPracticeLog,
  type ContestItem,
  contestsWithoutList,
  nextCandidates,
  type PracticeInput,
  type PracticeLog,
  practiceSnapshot,
  type ProblemItem,
} from './practice-log';

const HOUR = 3600;
const DAY = 24 * HOUR;
/** Local time of a day in December 2026, in seconds. */
const at = (day: number, hour = 12, minute = 0): number => new Date(2026, 11, day, hour, minute).getTime() / 1000;
const NOW = at(22, 23);

interface Sent {
  readonly key: string;
  readonly at: number;
  readonly verdict?: Verdict | undefined;
  readonly type?: ParticipantType;
  /** Start of the run; practice has none. */
  readonly run?: number;
  readonly name?: string;
  readonly rating?: number;
  readonly team?: boolean;
}

let nextId = 1;
function submission({ key, at: time, type = 'PRACTICE', run, team, ...rest }: Sent): Submission {
  const [, contest = '', index = ''] = /^(\d+)(\w+)$/.exec(key) ?? [];
  const verdict = 'verdict' in rest ? rest.verdict : 'OK';
  return {
    id: nextId++,
    creationTimeSeconds: time,
    relativeTimeSeconds: run === undefined ? OUTSIDE_CONTEST_SECONDS : time - run,
    problem: {
      contestId: Number(contest),
      index,
      name: rest.name ?? `Problem ${key}`,
      tags: ['dp'],
      ...(rest.rating ? { rating: rest.rating } : {}),
    },
    author: {
      members: team ? [{ handle: 'me' }, { handle: 'mate' }] : [{ handle: 'me' }],
      participantType: type,
      ghost: false,
    },
    programmingLanguage: 'C++',
    ...(verdict ? { verdict } : {}),
    passedTestCount: 1,
    timeConsumedMillis: 1,
    memoryConsumedBytes: 1,
  };
}

const listed = (contestId: number, indexes: string, rating = 0): ProblemsetProblem[] =>
  Array.from(indexes, (index) => ({
    key: `${contestId.toString()}${index}`,
    contestId,
    index,
    name: `Problem ${contestId.toString()}${index}`,
    rating,
    tags: [],
    solvedCount: 0,
  }));

const info = (startAt: number, name = 'Round', duration = 2 * HOUR): ContestInfo => [duration, startAt, name, 1];

function build(sent: readonly Sent[], more: Partial<PracticeInput> = {}): PracticeLog {
  return buildPracticeLog({
    summary: summarizeSubmissions(sent.map(submission)),
    contests: null,
    problemset: null,
    contestProblems: new Map(),
    notes: [],
    notesNotReviewed: 0,
    timers: new Map(),
    saved: new Map(),
    nowMs: NOW * 1000,
    ...more,
  });
}

const itemsOf = (log: PracticeLog) => log.days.flatMap((day) => day.items);
const contestItems = (log: PracticeLog): ContestItem[] => itemsOf(log).filter((item) => item.type === 'contest');
const problemItems = (log: PracticeLog): ProblemItem[] => itemsOf(log).filter((item) => item.type === 'problem');
const statesOf = (item: ContestItem | undefined): string =>
  (item?.marks ?? []).map((mark) => `${mark.index}:${mark.state}`).join(' ');

const official = { type: 'CONTESTANT' } as const;
const virtual = { type: 'VIRTUAL' } as const;

describe('runs', () => {
  it('starts a virtual run at the submission time less its relative time', () => {
    const log = build([{ key: '100A', at: at(20, 16), run: at(20, 15), ...virtual }]);
    expect(contestItems(log)).toMatchObject([
      { id: `100:virtual:${at(20, 15).toString()}`, kind: 'virtual', startAt: at(20, 15), lastAt: at(20, 16) },
    ]);
  });

  it('joins virtual submissions whose starts are 60 s apart, and splits them at 61 s', () => {
    const start = at(20, 15);
    const runs = (gap: number) =>
      contestItems(
        build([
          { key: '100A', at: start + 600, run: start, ...virtual },
          { key: '100B', at: start + 900, run: start + gap, ...virtual },
        ]),
      ).length;
    expect(runs(60)).toBe(1);
    expect(runs(61)).toBe(2);
  });

  it('starts no run from a submission outside the contest window, whatever its type', () => {
    const log = build([
      { key: '100A', at: at(20), ...official },
      { key: '100500A', at: at(20), ...virtual },
    ]);
    expect(contestItems(log)).toEqual([]);
    expect(
      problemItems(log)
        .map((item) => item.key)
        .sort(),
    ).toEqual(['100500A', '100A']);
  });

  it('keeps a run across midnight, and its solves, on its start day', () => {
    const start = at(20, 23);
    const log = build([
      { key: '100A', at: at(20, 23, 30), run: start, ...official },
      { key: '100B', at: at(21, 0, 30), run: start, ...official },
    ]);
    expect(log.days.map(({ day, solved }) => [day, solved])).toEqual([['2026-12-20', 2]]);
    expect(log.strip.filter((day) => day.active).map((day) => day.day)).toEqual(['2026-12-20', '2026-12-21']);
  });

  it('makes one official and one unofficial run of a contest, and marks a team', () => {
    const start = at(20, 15);
    const log = build([
      { key: '100A', at: start + 60, run: start, ...official, team: true },
      { key: '100B', at: start + 90, run: start, type: 'OUT_OF_COMPETITION' },
    ]);
    expect(contestItems(log).map(({ kind, team }) => [kind, team])).toEqual([
      ['unofficial', false],
      ['official', true],
    ]);
  });

  it('reads gym runs and gym practice apart, and names a gym from the public list, or from its own page', () => {
    const start = at(20, 10);
    const gym: ContestProblems = {
      name: 'Winter Camp',
      isWhole: true,
      problems: ['A', 'B', 'C'].map((index) => ({ index, name: index, rating: 0, tags: [] })),
      askedAtMs: 0,
    };
    const sent: Sent[] = [
      { key: '100500A', at: start + 60, run: start, ...virtual },
      { key: '100500B', at: at(21), verdict: 'WRONG_ANSWER' },
    ];
    const contestProblems = new Map([[100_500, gym]]);
    const log = build(sent, { contestProblems, gyms: { 100_500: [5 * HOUR, start, 'Winter Camp', 1] } });
    expect(contestItems(log).map((item) => [item.kind, item.name, statesOf(item)])).toEqual([
      ['upsolve', 'Winter Camp', 'B:failed'],
      ['gym', 'Winter Camp', 'A:in B:failed C:untried'],
    ]);
    expect(contestItems(log)[1]).toMatchObject({ listComplete: true, durationSeconds: 5 * HOUR });
    expect(contestItems(build(sent, { contestProblems }))[1]).toMatchObject({
      name: 'Winter Camp',
      durationSeconds: null,
    });
  });

  it('works without ratings or contest metadata, as for an unrated contest that is not in the lists', () => {
    const start = at(20, 10);
    const log = build([{ key: '900A', at: start + 60, run: start, ...official }], { contests: {}, problemset: [] });
    expect(contestItems(log)[0]).toMatchObject({
      name: null,
      durationSeconds: null,
      listComplete: false,
      solvedNow: 1,
    });
    expect(contestItems(log)[0]?.marks[0]?.rating).toBe(0);
  });

  it('says running until the run ends, and testing only for a recent answer about a run in the contest', () => {
    const phase = (start: number, sent: Partial<Sent>, askedMinutesAgo = 1) => {
      const log = build([{ key: '100A', at: start + 60, run: start, ...official, ...sent }], {
        contests: { 100: [2 * HOUR, start, 'Round', 0] },
        contestsReadAtMs: (NOW - askedMinutesAgo * 60) * 1000,
      });
      return contestItems(log)[0]?.phase;
    };
    expect(phase(NOW - HOUR, {})).toBe('running');
    expect(phase(NOW - 3 * HOUR, {})).toBe('testing');
    expect(phase(NOW - 3 * HOUR, {}, 11)).toBe('finished');
    expect(phase(NOW - 3 * HOUR, virtual)).toBe('finished');
  });
});

describe('a list that may miss problems', () => {
  const start = at(20, 15);
  const next = (letters: string): string | undefined => {
    const problems = Array.from(letters, (index) => ({ index, name: `Shared ${index}`, rating: 0, tags: [] }));
    const log = build(
      [
        { key: '101A', at: start + 60, run: start, ...official },
        { key: '101B', at: start + 90, run: start, ...official },
      ],
      {
        contests: { 100: info(start), 101: info(start) },
        problemset: listed(101, 'AB'),
        contestProblems: new Map([[101, { name: '', problems, isWhole: false, askedAtMs: 1 }]]),
        timers: new Map(['101C', '101D'].map((key) => [key, { spent: 3_600_000, startedAt: (start + DAY) * 1000 }])),
      },
    );
    expect(contestItems(log)[0]).toMatchObject({ listComplete: false, marks: { length: 2 + letters.length } });
    return nextCandidates(log, NOW * 1000).find((item) => item.contestName !== null)?.key;
  };

  it('names the next problem only when no letter before it is missing', () => {
    expect(next('CD')).toBe('101C');
    expect(next('D')).toBeUndefined();
  });
});

describe('marks', () => {
  const start = at(18, 17);
  const contests = { 100: info(start) };
  const problemset = listed(100, 'FEDCBA', 1500);

  it('tells solved in the contest, solved later, tried and failed, and never tried apart, in contest order', () => {
    const log = build(
      [
        { key: '100A', at: start + 60, run: start, ...official },
        { key: '100B', at: start + 120, run: start, ...official, verdict: 'WRONG_ANSWER' },
        { key: '100C', at: start + 180, run: start, ...official, verdict: 'WRONG_ANSWER' },
        { key: '100C', at: at(19) },
      ],
      { contests, problemset },
    );
    const run = contestItems(log).find((item) => item.kind === 'official');
    expect(statesOf(run)).toBe('A:in B:failed C:later D:untried E:untried F:untried');
    expect(run).toMatchObject({ solvedNow: 2, solvedThatDay: 1, listComplete: true });
    expect(run?.marks[2]).toMatchObject({ solvedBeforeRun: false, solvedAt: at(19), tries: 2, rating: 1500 });
  });

  it('never shows a submission in testing or a compilation error as failed', () => {
    const log = build(
      [
        { key: '100A', at: start + 60, run: start, ...official, verdict: undefined },
        { key: '100B', at: start + 70, run: start, ...official, verdict: 'TESTING' },
        { key: '100C', at: start + 80, run: start, ...official, verdict: 'COMPILATION_ERROR' },
        { key: '200A', at: at(19), verdict: 'TESTING' },
        { key: '200B', at: at(19), verdict: 'COMPILATION_ERROR' },
      ],
      { contests, problemset: listed(100, 'ABC') },
    );
    expect(statesOf(contestItems(log)[0])).toBe('A:untried B:untried C:untried');
    expect(problemItems(log)).toEqual([]);
    expect(log.open).toEqual([]);
    expect(log.days[0]?.open).toBe(0);
  });

  it('shows a virtual solve as solved in the contest, and an earlier solve as later, solved before the run', () => {
    const run = at(21, 15);
    const log = build(
      [
        { key: '100A', at: at(3) },
        { key: '100B', at: run + 60, run, ...virtual },
      ],
      { contests, problemset: listed(100, 'AB') },
    );
    const row = contestItems(log)[0];
    expect(statesOf(row)).toBe('A:later B:in');
    expect(row?.marks.map((mark) => mark.solvedBeforeRun)).toEqual([true, false]);
  });

  it('carries notes and saved states, unknown ones as null', () => {
    const log = build([{ key: '100A', at: start + 60, run: start, ...official }], {
      contests,
      problemset: listed(100, 'ABC'),
      notes: [{ key: '100A', name: 'A. Problem', savedAtMs: 1 }],
      saved: new Map([
        ['100A', true],
        ['100B', false],
      ]),
    });
    const row = contestItems(log)[0];
    expect(row?.marks.map((mark) => [mark.hasNote, mark.saved])).toEqual([
      [true, true],
      [false, false],
      [false, null],
    ]);
    expect(log.anySaved).toBe(true);
  });
});

describe('practice after and before a run', () => {
  const start = at(11, 20);
  const contests = { 100: info(start) };
  const problemset = listed(100, 'ABCDE');

  it('is one upsolve row per day with only the touched problems, never solved in contest', () => {
    const log = build(
      [
        { key: '100A', at: start + 60, run: start, ...official },
        { key: '100E', at: at(14, 9) },
        { key: '100A', at: at(14, 10) },
        { key: '100D', at: at(14, 11), verdict: 'WRONG_ANSWER' },
      ],
      { contests, problemset },
    );
    const [upsolve] = contestItems(log);
    expect(upsolve).toMatchObject({
      id: '100:upsolve:2026-12-14',
      kind: 'upsolve',
      startAt: start,
      listComplete: true,
      solvedNow: 0,
      solvedThatDay: 1,
    });
    expect(statesOf(upsolve)).toBe('A:later D:failed E:later');
    expect(problemItems(log)).toEqual([]);
  });

  it('is a problem row before the first run of the contest', () => {
    const run = at(20, 15);
    const log = build([
      { key: '100A', at: at(3) },
      { key: '100B', at: run + 60, run, ...virtual },
    ]);
    expect(problemItems(log).map((item) => item.id)).toEqual(['100A:2026-12-03']);
    expect(contestItems(log).map((item) => item.kind)).toEqual(['virtual']);
  });

  it('asks for no problem list for an upsolve row', () => {
    const sent: Sent[] = [
      { key: '100A', at: start + 60, run: start, ...official },
      { key: '100B', at: at(14) },
    ];
    expect(contestsWithoutList(build(sent), NOW * 1000)).toEqual([100]);
    expect(contestsWithoutList(build(sent, { contests, problemset }), NOW * 1000)).toEqual([]);
  });
});

describe('twins of split rounds', () => {
  const start = at(18, 17);
  const contests = { 101: info(start, 'Div. 1'), 102: info(start, 'Div. 2'), 103: info(at(17), 'Other') };
  const inDiv2 = (key: string, name: string, verdict: Verdict = 'OK'): Sent => ({
    key,
    name,
    at: start + 600,
    run: start,
    ...official,
    verdict,
  });

  it('share their state: a solve makes the other solved later, a try makes it failed, and pairs count once', () => {
    const log = build(
      [
        inDiv2('102C', 'Bridges', 'WRONG_ANSWER'),
        inDiv2('102D', 'Glass', 'WRONG_ANSWER'),
        { key: '101A', name: 'Bridges', at: at(19, 9) },
        { key: '101A', name: 'Bridges', at: at(19, 10) },
        { key: '102C', name: 'Bridges', at: at(19, 11) },
        { key: '101B', name: 'Glass', at: at(19, 12), verdict: 'WRONG_ANSWER' },
      ],
      { contests },
    );
    const run = contestItems(log).find((item) => item.kind === 'official');
    expect(statesOf(run)).toBe('C:later D:failed');
    expect(run?.marks[1]?.tries).toBe(2);
    expect(log.days.find((day) => day.day === '2026-12-19')?.solved).toBe(1);
    expect(log.open.map((item) => item.key)).toEqual(['101B']);
  });

  it('need the same start and name, in different contests', () => {
    const log = build([inDiv2('102C', 'Bridges', 'WRONG_ANSWER'), { key: '103C', name: 'Bridges', at: at(19) }], {
      contests,
    });
    expect(log.open.map((item) => item.key)).toEqual(['102C']);
  });

  it('need the exact problem list of both rounds, because the problemset may list a shared problem once', () => {
    const problemset = [...listed(102, 'ABCD'), ...listed(103, 'ABC')];
    const log = build([inDiv2('102A', 'Problem 102A'), { key: '103A', at: at(17, 13), run: at(17), ...official }], {
      contests,
      problemset,
    });
    expect(contestItems(log).map((item) => [item.contestId, item.listComplete])).toEqual([
      [102, false],
      [103, true],
    ]);
  });
});

describe('problem rows', () => {
  it('say first try, tries of that day and a solve on a later day', () => {
    const log = build([
      { key: '100A', at: at(20, 9) },
      { key: '100B', at: at(18, 9), verdict: 'WRONG_ANSWER' },
      { key: '100B', at: at(18, 10), verdict: 'WRONG_ANSWER' },
      { key: '100B', at: at(21, 9) },
    ]);
    const facts = problemItems(log).map(({ id, state, triesThatDay, firstTry, solvedDaysLater }) => [
      id,
      state,
      triesThatDay,
      firstTry,
      solvedDaysLater,
    ]);
    expect(facts).toEqual([
      ['100B:2026-12-21', 'solved', 1, false, 0],
      ['100A:2026-12-20', 'solved', 1, true, 0],
      ['100B:2026-12-18', 'solved', 2, false, 3],
    ]);
    expect(log.days.map((day) => [day.solved, day.open])).toEqual([
      [1, 0],
      [1, 0],
      [0, 0],
    ]);
  });

  it('show the timer only on the newest row, the solve time once done, and nothing under 5 minutes', () => {
    const log = build(
      [
        { key: '100A', at: at(18), verdict: 'WRONG_ANSWER' },
        { key: '100A', at: at(20) },
        { key: '100B', at: at(19) },
      ],
      {
        timers: new Map([
          ['100A', { spent: 900_000, done: true, solvedIn: 600_000, startedAt: at(17) * 1000 }],
          ['100B', { spent: 299_000, startedAt: at(17) * 1000 }],
        ]),
      },
    );
    expect(problemItems(log).map((item) => [item.id, item.timeMs])).toEqual([
      ['100A:2026-12-20', 600_000],
      ['100B:2026-12-19', null],
      ['100A:2026-12-18', null],
    ]);
  });

  it('name a time only when the clock ran before the first try', () => {
    const failed: Sent[] = [{ key: '100A', at: at(18), verdict: 'WRONG_ANSWER' }];
    const timeOf = (startedAt?: number, sent = failed) => {
      const timer = { spent: 2_220_000, ...(startedAt ? { startedAt: startedAt * 1000 } : {}) };
      const log = build(sent, { timers: new Map([['100A', timer]]) });
      expect(log.open.map((item) => item.timeMs)).toEqual(problemItems(log).map((item) => item.timeMs));
      expect(log.next?.timeMs).toBe(log.open[0]?.timeMs);
      return log.open[0]?.timeMs;
    };
    expect(timeOf(at(18) - 1)).toBe(2_220_000);
    expect(timeOf(at(18))).toBeNull();
    expect(timeOf(at(20))).toBeNull();
    expect(timeOf()).toBeNull();
    expect(timeOf(at(20), [])).toBe(2_220_000);
    // A solved problem follows the same rule, and a compilation error is no try.
    const solved = (startedAt: number) =>
      problemItems(
        build(
          [
            { key: '100A', at: at(17), verdict: 'COMPILATION_ERROR' },
            { key: '100A', at: at(18) },
          ],
          {
            timers: new Map([['100A', { spent: 600_000, done: true, solvedIn: 600_000, startedAt: startedAt * 1000 }]]),
          },
        ),
      )[0]?.timeMs;
    expect(solved(at(17, 13))).toBe(600_000);
    expect(solved(at(19))).toBeNull();
  });

  const none = (key: string, more: Partial<PracticeInput>) => {
    const log = build([], more);
    return {
      row: problemItems(log).find((item) => item.key === key)?.state,
      counted: log.days.reduce((sum, day) => sum + day.open, 0),
      open: log.open.map((item) => item.key),
      openRecent: log.openRecent,
      next: log.next?.key,
    };
  };
  const spent = (minutes: number) => new Map([['100A', { spent: minutes * 60_000, startedAt: at(20) * 1000 }]]);
  const leftOpen = { row: 'none', counted: 1, open: ['100A'], openRecent: 1, next: '100A' };

  it('are left open by a try, a note, a planned day or 20 minutes, everywhere at once', () => {
    const tried = build([{ key: '100A', at: at(20), verdict: 'WRONG_ANSWER' }]);
    expect(problemItems(tried)[0]?.state).toBe('open');
    expect([tried.days[0]?.open, tried.open.length, tried.openRecent, tried.next?.key]).toEqual([1, 1, 1, '100A']);
    const note = { key: '100A', name: 'A. From the page', savedAtMs: at(19) * 1000 };
    expect(none('100A', { notes: [note] })).toEqual(leftOpen);
    expect(none('100A', { retries: new Map([['100A', at(19) * 1000]]) })).toEqual(leftOpen);
    expect(none('100A', { timers: spent(20) })).toEqual(leftOpen);
  });

  it('are only looked at with 19 minutes and nothing else: a row, and nowhere left open', () => {
    const looked = { row: 'looked', counted: 0, open: [], openRecent: 0, next: undefined };
    expect(none('100A', { timers: spent(19) })).toEqual(looked);
    expect(none('100A', { timers: spent(5) })).toEqual(looked);
    expect(none('100A', { timers: spent(4) })).toEqual({ ...looked, row: undefined });
    const note = { key: '100A', name: 'A. From the page', savedAtMs: at(19) * 1000 };
    expect(none('100A', { timers: spent(19), notes: [note] })).toEqual(leftOpen);
  });

  it('are not left open by a note or a plan once they are solved, also under the key of a twin', () => {
    const contests = {
      100: info(at(18, 17, 35), 'Codeforces Round 1 (Div. 1)'),
      101: info(at(18, 17, 35), 'Codeforces Round 1 (Div. 2)'),
    };
    const problemset = [...listed(100, 'A'), ...listed(101, 'C')].map((entry) => ({ ...entry, name: 'Shared' }));
    const extra = {
      contests,
      problemset,
      notes: [{ key: '101C', name: 'C. Shared', savedAtMs: at(20) * 1000 }],
      retries: new Map([['101C', at(20) * 1000]]),
    };
    const log = build([{ key: '100A', at: at(19), name: 'Shared' }], extra);
    expect(log.open).toEqual([]);
    expect(problemItems(log).map((item) => item.key)).toEqual(['100A']);
  });

  it('stand for 5 minutes on the timer or a note, and not for a short view', () => {
    const log = build([{ key: '100D', at: at(20), verdict: 'COMPILATION_ERROR' }], {
      problemset: listed(100, 'ABCD'),
      notes: [
        { key: '100A', name: 'A. From the page', savedAtMs: at(19) * 1000 },
        { key: '777B', name: 'B. From the page', savedAtMs: at(18) * 1000 },
      ],
      timers: new Map([
        ['100A', { spent: 300_000, startedAt: at(17) * 1000 }],
        ['100B', { spent: 299_000, startedAt: at(16) * 1000 }],
        ['100D', { spent: 300_000 }],
      ]),
    });
    expect(problemItems(log).map((item) => [item.id, item.name, item.state])).toEqual([
      ['777B:2026-12-18', 'From the page', 'none'],
      ['100A:2026-12-17', 'Problem 100A', 'none'],
    ]);
    expect(log.open.map((item) => item.key)).toEqual(['777B', '100A']);
  });

  const views = (minutes: number): Pick<PracticeInput, 'timers'> => ({
    timers: new Map(
      Array.from('ABCDEFGHIJKLMNOPQ', (index, i) => [
        `800${index}`,
        { spent: minutes * 60_000, startedAt: (at(20, 9) + i * 120) * 1000 },
      ]),
    ),
  });

  it('leave out pages that were only opened: no row, no day, no count, nothing to continue', () => {
    const none = build([], views(1));
    expect([none.days, none.open, none.openRecent, none.next, none.lastActiveDay]).toEqual([[], [], 0, null, null]);
    expect(none.strip.some((day) => day.active)).toBe(false);
    const log = build(
      [
        { key: '100A', at: at(20) },
        { key: '100B', at: at(20, 13), verdict: 'WRONG_ANSWER' },
      ],
      views(1),
    );
    expect(log.days.map(({ solved, open, items }) => [solved, open, items.length])).toEqual([[1, 1, 2]]);
    expect(log.open.map(({ key }) => key)).toEqual(['100B']);
    expect(build([], views(20)).openRecent).toBe(17);
  });

  it('count a page that was only opened once it has a submission', () => {
    const { timers } = views(1);
    const log = build([{ key: '800A', at: at(21), verdict: 'WRONG_ANSWER' }], { timers });
    expect(log.open).toMatchObject([{ key: '800A', state: 'open', tries: 1, timeMs: null }]);
    expect(log.next).toMatchObject({ key: '800A', timeMs: null });
  });
});

describe('days', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('end at midnight of the local time zone', () => {
    const lateInUtc = Date.UTC(2026, 11, 21, 19) / 1000;
    const dayIn = (zone: string) => {
      vi.stubEnv('TZ', zone);
      return build([{ key: '100A', at: lateInUtc }]).days[0]?.day;
    };
    expect(dayIn('Asia/Kolkata')).toBe('2026-12-22');
    expect(dayIn('UTC')).toBe('2026-12-21');
  });

  it('list only days with work, newest first, and mix rows by their last submission', () => {
    const run = at(20, 15);
    const log = build([
      { key: '100A', at: run + 60, run, ...virtual },
      { key: '200A', at: at(20, 18) },
      { key: '300A', at: at(20, 9) },
      { key: '400A', at: at(12) },
    ]);
    expect(log.days.map((day) => day.day)).toEqual(['2026-12-20', '2026-12-12']);
    expect(log.days[0]?.items.map((item) => item.contestId)).toEqual([200, 100, 300]);
  });

  const lone = (count: number, day: number): Sent[] =>
    Array.from({ length: count }, (_, i) => ({ key: `${(day * 100 + i).toString()}A`, at: at(day) + i }));

  it('stop the first draw before the day that passes 60 rows or 14 day groups, but always draw 2', () => {
    expect(build([...lone(50, 20), ...lone(5, 19), ...lone(5, 18), ...lone(1, 17)]).firstDraw).toBe(3);
    expect(build([...lone(50, 20), ...lone(50, 19), ...lone(1, 18)]).firstDraw).toBe(2);
    expect(build(Array.from({ length: 20 }, (_, i) => lone(1, i + 1)).flat()).firstDraw).toBe(14);
    expect(build([]).firstDraw).toBe(0);
  });

  it('have week dividers only when one of the last 8 weeks has 2 day groups', () => {
    const weekly = Array.from({ length: 8 }, (_, i) => ({ key: `${(i + 1).toString()}A`, at: at(21) - i * 7 * DAY }));
    expect(build(weekly).weekDividers).toBe(false);
    expect(build([...weekly, { key: '99A', at: at(22) }]).weekDividers).toBe(true);
    const longAgo = [0, 1].map((i) => ({ key: `${(i + 1).toString()}A`, at: at(21) - 8 * 7 * DAY + i * DAY }));
    expect(build(longAgo).weekDividers).toBe(false);
  });
});

describe('the head', () => {
  it('has 28 days ending today, active on a failed try, and the week from its Monday', () => {
    const run = at(21, 15);
    const log = build([
      { key: '100A', at: run + 60, run, ...virtual },
      { key: '200A', at: at(20) },
      { key: '300A', at: at(18), verdict: 'WRONG_ANSWER' },
    ]);
    expect(log.strip).toHaveLength(28);
    expect(log.strip[0]?.day).toBe('2026-11-25');
    expect(log.strip.at(-1)).toEqual({ day: '2026-12-22', active: false, run: false });
    expect(log.strip.filter((day) => day.active)).toEqual([
      { day: '2026-12-18', active: true, run: false },
      { day: '2026-12-20', active: true, run: false },
      { day: '2026-12-21', active: true, run: true },
    ]);
    expect(log.week).toEqual({ start: '2026-12-21', solved: 1, contests: 1 });
    expect(log.lastActiveDay).toBe('2026-12-21');
  });

  it('is empty without work', () => {
    expect(build([])).toMatchObject({ days: [], open: [], next: null, lastActiveDay: null, anySaved: false });
    expect(build([], { summary: null }).days).toEqual([]);
  });
});

describe('the Continue line', () => {
  const old = at(15, 17);
  const newer = at(20, 17);
  const contests = { 100: info(old, 'Old'), 200: info(newer, 'New'), 300: info(NOW - HOUR, 'Running') };
  const problemset = [...listed(100, 'ABC'), ...listed(200, 'ABC')];
  const solve = (key: string, run: number, type: ParticipantType = 'CONTESTANT'): Sent => ({
    key,
    at: run + 60,
    run,
    type,
  });

  const fail = (key: string, run: number): Sent => ({ ...solve(key, run), verdict: 'WRONG_ANSWER' });

  it('names the first unsolved problem of the newest finished run that was left open', () => {
    const sent = [
      ...[solve('100A', old), fail('100B', old), solve('200A', newer), fail('200B', newer)],
      ...[solve('300A', NOW - HOUR), solve('100500A', at(21))],
    ];
    expect(build(sent, { contests, problemset }).next).toEqual({
      key: '200B',
      name: 'Problem 200B',
      contestName: 'New',
      tried: true,
      tries: 1,
      timeMs: null,
      lastAt: newer + 60,
    });
  });

  it('offers no problem that was never tried, and one with a submission before one with time alone', () => {
    const sent = [solve('100A', old), fail('100B', old), solve('200A', newer)];
    const timers = new Map([['60C', { spent: 1_500_000, startedAt: at(22) * 1000 }]]);
    expect(build(sent, { contests, problemset, timers }).next?.key).toBe('100B');
    expect(build([solve('200A', newer)], { contests, problemset, timers }).next).toMatchObject({
      key: '60C',
      tried: false,
      timeMs: 1_500_000,
    });
  });

  it('skips a run whose list is not complete or that has nothing left', () => {
    const sent = [solve('100A', old), fail('100B', old), solve('200A', newer)];
    expect(build(sent, { contests, problemset: listed(100, 'ABC') }).next?.key).toBe('100B');
    expect(build(sent, { contests, problemset: [...listed(100, 'ABC'), ...listed(200, 'A')] }).next?.key).toBe('100B');
  });

  it('falls back to the newest problem left open, then to nothing', () => {
    const failed: Sent = { key: '50C', at: at(1), verdict: 'WRONG_ANSWER' };
    const longAgo = solve('100A', NOW - 15 * DAY);
    expect(build([failed, longAgo], { contests, problemset }).next).toMatchObject({
      key: '50C',
      contestName: null,
      tried: true,
      lastAt: at(1),
    });
    expect(build([longAgo], { contests, problemset }).next).toBeNull();
  });

  it('asks first for the list it waits for, then for the other rows, newest first and once per contest', () => {
    const gym = at(21, 9);
    const sent = [
      solve('100500A', gym, 'VIRTUAL'),
      solve('100500A', gym + 5 * HOUR, 'VIRTUAL'),
      solve('200A', newer),
      solve('100A', old),
    ];
    expect(contestsWithoutList(build(sent, { contests }), NOW * 1000)).toEqual([200, 100_500, 100]);
  });

  it('asks for the list it waits for also when the first draw stops before that run', () => {
    const practice = [21, 22].flatMap((day) =>
      Array.from({ length: 40 }, (_, i): Sent => ({ key: `${(day * 100 + i).toString()}A`, at: at(day, 9) + i })),
    );
    const log = build([...practice, solve('200A', newer), solve('100A', old)], { contests });
    expect(log.firstDraw).toBe(2);
    expect(contestsWithoutList(log, NOW * 1000)).toEqual([200]);
  });

  it('and the order of Left open are the same for any ratings', () => {
    const sent = (rating: number): Sent[] => [
      { key: '50C', at: at(1), verdict: 'WRONG_ANSWER', rating },
      { key: '60C', at: at(2), verdict: 'WRONG_ANSWER', rating: 4000 - rating },
      { ...solve('200A', newer), rating },
    ];
    const outcome = (rating: number) => {
      const log = build(sent(rating), { contests, problemset });
      return [log.next?.key, log.open.map((item) => item.key)];
    };
    expect(outcome(800)).toEqual(outcome(3200));
  });
});

describe('Left open', () => {
  it('lists unsolved tries newest first and counts the last 30 days', () => {
    const run = at(20, 17);
    const log = build(
      [
        { key: '100C', at: run + 60, run, ...official, verdict: 'WRONG_ANSWER' },
        { key: '50C', at: NOW - 30 * DAY - 1, verdict: 'WRONG_ANSWER' },
        { key: '60C', at: NOW - 30 * DAY, verdict: 'TIME_LIMIT_EXCEEDED' },
        { key: '70C', at: at(19), verdict: 'WRONG_ANSWER' },
        { key: '70C', at: at(21) },
      ],
      { contests: { 100: info(run, 'Round 1') } },
    );
    expect(log.open.map((item) => [item.key, item.contestName])).toEqual([
      ['100C', 'Round 1'],
      ['60C', null],
      ['50C', null],
    ]);
    expect(log.openRecent).toBe(2);
  });

  it('holds nothing of a contest that runs now, nor of its twin, until it ends', () => {
    const run = NOW - HOUR;
    const sent: Sent[] = [
      { key: '100B', at: run + 60, run, ...official, name: 'Shared', verdict: 'WRONG_ANSWER' },
      { key: '70C', at: NOW - 600, verdict: 'WRONG_ANSWER' },
    ];
    const contests = { 100: info(run, 'Round 1 (Div. 1)') };
    const during = build(sent, { contests });
    expect(during.open.map(({ key }) => key)).toEqual(['70C']);
    expect([during.openRecent, during.days[0]?.open, during.next?.key]).toEqual([1, 1, '70C']);
    // Before contest metadata is in, a run that began an hour ago counts as running.
    expect(build(sent).open.map(({ key }) => key)).toEqual(['70C']);
    const after = build(sent, { contests, nowMs: (run + 3 * HOUR) * 1000 });
    expect(after.open.map(({ key }) => key).sort()).toEqual(['100B', '70C']);
  });

  it('has a problem with only compilation errors when it was worked on for 20 minutes', () => {
    const sent: Sent[] = [{ key: '100A', at: at(20), verdict: 'COMPILATION_ERROR' }];
    expect(build(sent).open).toEqual([]);
    const timers = new Map([['100A', { spent: 1_200_000, startedAt: at(19) * 1000 }]]);
    expect(build(sent, { timers }).open).toMatchObject([{ key: '100A', state: 'none', tries: 0, lastAt: at(20) }]);
  });
});

describe('the contract', () => {
  it('stores the first draw and the 5 newest open items', () => {
    const log = build(
      Array.from({ length: 20 }, (_, i) => ({ key: `${(i + 1).toString()}A`, at: at(i + 1), verdict: 'WRONG_ANSWER' })),
    );
    const snapshot = practiceSnapshot(log);
    expect(snapshot).toMatchObject({ complete: false, firstDraw: 14, openRecent: 20 });
    expect(snapshot.days).toHaveLength(14);
    expect(snapshot.open).toHaveLength(5);
  });

  // The bound is a ratio because an absolute time fails when other jobs load the machine.
  it('reduces 30,000 submissions in time that grows in line with their number', { timeout: 60_000 }, () => {
    const verdicts: Verdict[] = ['WRONG_ANSWER', 'OK', 'COMPILATION_ERROR', 'TIME_LIMIT_EXCEEDED'];
    const inputOf = (count: number): PracticeInput => {
      const contestCount = count / 15;
      const sent = Array.from({ length: count }, (_, i): Sent => {
        const contestId = 1 + Math.floor(i / 15);
        const start = NOW - (contestCount - contestId) * DAY;
        const inRun = i % 15 < 10;
        return {
          key: `${contestId.toString()}${'ABCDEF'.charAt(i % 6)}`,
          at: start + (i % 15) * 600 + (inRun ? 0 : DAY),
          verdict: verdicts[i % 4],
          ...(inRun ? { run: start, ...official } : {}),
        };
      });
      const ids = Array.from({ length: contestCount }, (_, i) => i + 1);
      return {
        summary: summarizeSubmissions(sent.map(submission)),
        contests: Object.fromEntries(ids.map((id) => [id, info(NOW - (contestCount - id) * DAY)])),
        problemset: ids.flatMap((id) => listed(id, 'ABCDEF')),
        contestProblems: new Map(),
        notes: [],
        notesNotReviewed: 0,
        timers: new Map(),
        saved: new Map(),
        nowMs: NOW * 1000,
      };
    };
    const smallInput = inputOf(3000);
    const largeInput = inputOf(30_000);
    const timeOf = (input: PracticeInput, times: number): number => {
      const startedAt = performance.now();
      for (let run = 0; run < times; run += 1) buildPracticeLog(input);
      return performance.now() - startedAt;
    };
    // Ten small runs against one large run: equal work, so other jobs interrupt both sides equally often.
    const timeSmall = (): number => timeOf(smallInput, 10);
    const timeLarge = (): number => timeOf(largeInput, 1);
    timeSmall();
    timeLarge();
    const rounds = Array.from({ length: 7 }, () => [timeSmall(), timeLarge()] as const);
    const small = Math.min(...rounds.map(([time]) => time));
    const large = Math.min(...rounds.map(([, time]) => time));
    expect(large / small).toBeLessThan(2.5);
    expect(large).toBeLessThan(3000);
  });
});
