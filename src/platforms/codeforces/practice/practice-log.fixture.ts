/** A made-up practice log for tests of the view: the days of the design gallery, with every kind of row. */
import type { ContestItem, MarkState, PracticeLog, PracticeMark, ProblemItem } from './practice-log';

const at = (day: number, hour: number, minute = 0, month = 12): number =>
  new Date(2026, month - 1, day, hour, minute).getTime() / 1000;

/** The moment the fixture is "now": Tuesday 22 December 2026, 23:00 local time. */
export const PRACTICE_FIXTURE_NOW = new Date(2026, 11, 22, 23);

const STATE_OF_SIGN: Readonly<Record<string, MarkState>> = { '+': 'in', '~': 'later', '!': 'failed', '.': 'untried' };
const INDEXES = 'ABCDEFGHIJK';

/** Marks from a short form: `A+` solved in the run, `B~` solved at `laterAt`, `C!` tried and failed, `D.` never tried. */
function marks(contestId: number, startAt: number, short: string, laterAt = 0): PracticeMark[] {
  return short.split(' ').map((token) => {
    const index = token.slice(0, -1);
    const place = INDEXES.indexOf(index);
    const state = STATE_OF_SIGN[token.slice(-1)] ?? 'untried';
    return {
      key: `${contestId.toString()}${index}`,
      index,
      name: `Made-up problem ${index}`,
      state,
      solvedBeforeRun: state === 'later' && laterAt < startAt,
      tries: state === 'untried' ? 0 : state === 'failed' ? 2 : 1,
      solvedAt: state === 'in' ? startAt + (place + 1) * 900 : state === 'later' ? laterAt : 0,
      rating: contestId >= 100_000 ? 0 : 800 + place * 300,
      hasNote: false,
      saved: null,
    };
  });
}

function contest(
  fields: Pick<ContestItem, 'contestId' | 'name' | 'kind' | 'startAt' | 'lastAt' | 'marks'> & Partial<ContestItem>,
): ContestItem {
  return {
    type: 'contest',
    id: `${fields.contestId.toString()}:${fields.kind}:${fields.startAt.toString()}`,
    team: false,
    durationSeconds: 7200,
    phase: 'finished',
    listComplete: true,
    solvedNow:
      fields.kind === 'upsolve' ? 0 : fields.marks.filter(({ state }) => state === 'in' || state === 'later').length,
    solvedThatDay: fields.marks.filter(({ state }) => state === 'in').length,
    ...fields,
  };
}

function problem(
  day: string,
  contestId: number,
  index: string,
  fields: Pick<ProblemItem, 'name' | 'state' | 'lastAt'> & Partial<ProblemItem>,
): ProblemItem {
  const key = `${contestId.toString()}${index}`;
  return {
    type: 'problem',
    id: `${key}:${day}`,
    key,
    contestId,
    index,
    triesThatDay: 1,
    firstTry: false,
    solvedDaysLater: 0,
    timeMs: null,
    hasNote: false,
    saved: null,
    rating: 0,
    tags: [],
    ...fields,
  };
}

const MINUTE_MS = 60_000;
const ROUND_1142 = 'Codeforces Round 1142 (Div. 2)';
const ROUND_1140 = 'Codeforces Round 1140 (Div. 3)';
const EDU_195 = 'Educational Codeforces Round 195 (Rated for Div. 2)';
const CAMP = 'Winter Camp Day 3: Graphs';
/** Active days without a day group below stand for days with only compilation errors. */
const ACTIVE_DAYS = '0010110011010010100101001011';
const RUN_DAYS = new Set([16, 24, 26, 27]);

const dayBefore = (daysAgo: number): string => {
  const date = new Date(2026, 11, 22 - daysAgo);
  return `2026-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const PRACTICE_LOG_FIXTURE: PracticeLog = {
  complete: true,
  days: [
    {
      day: '2026-12-22',
      items: [
        contest({
          contestId: 2190,
          name: ROUND_1142,
          kind: 'official',
          startAt: at(22, 20, 5),
          lastAt: at(22, 21, 58),
          marks: marks(2190, at(22, 20, 5), 'A+ B+ C+ D! E. F.'),
        }),
        contest({
          id: '2185:upsolve:2026-12-22',
          contestId: 2185,
          name: ROUND_1140,
          kind: 'upsolve',
          startAt: at(11, 20, 15),
          durationSeconds: 8100,
          solvedThatDay: 2,
          lastAt: at(22, 18, 40),
          marks: marks(2185, at(11, 20, 15), 'E~ F~', at(22, 18, 10)),
        }),
        problem('2026-12-22', 2161, 'C', {
          name: 'Lantern Festival',
          state: 'solved',
          firstTry: true,
          timeMs: 18 * MINUTE_MS,
          rating: 1400,
          tags: ['greedy'],
          lastAt: at(22, 16, 10),
        }),
        problem('2026-12-22', 2157, 'D', {
          name: 'Split the Orchard',
          state: 'open',
          triesThatDay: 3,
          timeMs: 41 * MINUTE_MS,
          hasNote: true,
          rating: 1800,
          tags: ['dp', 'trees'],
          lastAt: at(22, 15, 30),
        }),
      ],
      solved: 6,
      open: 2,
    },
    {
      day: '2026-12-21',
      items: [
        contest({
          contestId: 2168,
          name: EDU_195,
          kind: 'virtual',
          startAt: at(21, 15, 30),
          lastAt: at(21, 17, 25),
          marks: marks(2168, at(21, 15, 30), 'A+ B+ C+ D~ E! F. G.', at(3, 19)),
        }),
        problem('2026-12-21', 2149, 'B', {
          name: 'Paper Cranes',
          state: 'solved',
          triesThatDay: 2,
          timeMs: 27 * MINUTE_MS,
          saved: true,
          rating: 1200,
          tags: ['strings'],
          lastAt: at(21, 12, 20),
        }),
        problem('2026-12-21', 2152, 'E', {
          name: 'Quiet Harbour',
          state: 'none',
          triesThatDay: 0,
          timeMs: 35 * MINUTE_MS,
          hasNote: true,
          rating: 2000,
          tags: ['graphs'],
          lastAt: at(21, 10),
        }),
      ],
      solved: 4,
      open: 2,
    },
    {
      day: '2026-12-19',
      items: [
        contest({
          contestId: 106_012,
          name: CAMP,
          kind: 'gym',
          team: true,
          startAt: at(19, 10),
          durationSeconds: 18_000,
          lastAt: at(19, 14, 50),
          marks: marks(106_012, at(19, 10), 'A+ B+ C. D+ E! F. G+ H. I. J~ K.', at(20, 11)),
        }),
        problem('2026-12-19', 2140, 'D', {
          name: 'Bridges of Glass',
          state: 'solved',
          triesThatDay: 4,
          timeMs: 72 * MINUTE_MS,
          hasNote: true,
          saved: true,
          rating: 1900,
          tags: ['binary search'],
          lastAt: at(19, 9, 30),
        }),
      ],
      solved: 5,
      open: 1,
    },
    {
      day: '2026-12-16',
      items: [
        problem('2026-12-16', 2133, 'C', {
          name: 'Even Windows',
          state: 'solved',
          triesThatDay: 2,
          timeMs: 22 * MINUTE_MS,
          rating: 1300,
          lastAt: at(16, 19),
        }),
        problem('2026-12-16', 2133, 'A', {
          name: 'Tram Tickets',
          state: 'solved',
          firstTry: true,
          timeMs: 6 * MINUTE_MS,
          rating: 800,
          lastAt: at(16, 18),
        }),
      ],
      solved: 2,
      open: 0,
    },
    {
      day: '2026-12-11',
      items: [
        contest({
          contestId: 2185,
          name: ROUND_1140,
          kind: 'official',
          startAt: at(11, 20, 15),
          durationSeconds: 8100,
          lastAt: at(11, 22, 20),
          marks: marks(2185, at(11, 20, 15), 'A+ B+ C+ D+ E~ F~ G.', at(22, 18, 10)),
        }),
      ],
      solved: 4,
      open: 0,
    },
    {
      day: '2026-11-19',
      items: [
        problem('2026-11-19', 2101, 'B', {
          name: 'Ribbon Count',
          state: 'solved',
          triesThatDay: 2,
          rating: 1100,
          lastAt: at(19, 20, 0, 11),
        }),
      ],
      solved: 1,
      open: 0,
    },
  ],
  firstDraw: 6,
  open: [
    {
      key: '2190D',
      name: 'Made-up problem D',
      state: 'open',
      contestName: ROUND_1142,
      tries: 2,
      timeMs: null,
      lastAt: at(22, 21, 58),
      rating: 1700,
      tags: ['constructive algorithms'],
      hasNote: false,
      saved: null,
    },
    {
      key: '2157D',
      name: 'Split the Orchard',
      state: 'open',
      contestName: null,
      tries: 3,
      timeMs: 41 * MINUTE_MS,
      lastAt: at(22, 15, 30),
      rating: 1800,
      tags: ['dp', 'trees'],
      hasNote: true,
      saved: null,
    },
    {
      key: '2168E',
      name: 'Made-up problem E',
      state: 'open',
      contestName: EDU_195,
      tries: 2,
      timeMs: null,
      lastAt: at(21, 17, 25),
      rating: 2000,
      tags: ['math'],
      hasNote: false,
      saved: false,
    },
    {
      key: '2152E',
      name: 'Quiet Harbour',
      state: 'none',
      contestName: null,
      tries: 0,
      timeMs: 35 * MINUTE_MS,
      lastAt: at(21, 10),
      rating: 2000,
      tags: ['graphs'],
      hasNote: true,
      saved: null,
    },
    {
      key: '106012E',
      name: 'Made-up problem E',
      state: 'open',
      contestName: CAMP,
      tries: 2,
      timeMs: null,
      lastAt: at(19, 14, 50),
      rating: 0,
      tags: [],
      hasNote: false,
      saved: null,
    },
    {
      key: '2098F',
      name: 'Glass Marbles',
      state: 'open',
      contestName: null,
      tries: 2,
      timeMs: 34 * MINUTE_MS,
      lastAt: at(2, 18, 0, 11),
      rating: 2100,
      tags: ['greedy'],
      hasNote: false,
      saved: true,
    },
  ],
  openRecent: 5,
  next: {
    key: '2190D',
    name: 'Made-up problem D',
    contestName: ROUND_1142,
    tried: true,
    tries: 2,
    timeMs: null,
    lastAt: at(22, 21, 58),
  },
  strip: Array.from(ACTIVE_DAYS, (sign, i) => ({
    day: dayBefore(27 - i),
    active: sign === '1',
    run: RUN_DAYS.has(i),
  })),
  week: { start: '2026-12-21', solved: 10, contests: 2 },
  weekDividers: true,
  lastActiveDay: '2026-12-22',
  notes: { total: 14, notReviewed: 5 },
  anySaved: true,
};
