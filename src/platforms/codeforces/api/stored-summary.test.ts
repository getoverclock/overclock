import { summarizeSubmissions } from '../submission-summary';
import { type StoredSummary, summaryOf, toStoredSummary, withNewSubmissions } from './stored-summary';
import type { Submission } from './types';

const NOW = Date.UTC(2026, 11, 22, 12);
const DAY_MS = 86_400_000;

function submission(id: number, verdict: Submission['verdict'] = id % 3 ? 'WRONG_ANSWER' : 'OK'): Submission {
  return {
    id,
    contestId: 1000 + (id % 40),
    creationTimeSeconds: NOW / 1000 - (10_000 - id) * 600,
    relativeTimeSeconds: 0,
    problem: { contestId: 1000 + (id % 40), index: 'A', name: `Problem ${String(id % 40)}`, tags: [] },
    author: { members: [{ handle: 'someone' }], participantType: 'PRACTICE', ghost: false },
    programmingLanguage: 'C++20',
    verdict,
    passedTestCount: 1,
    timeConsumedMillis: 1,
    memoryConsumedBytes: 1,
  };
}

/** Submissions `from` to `to`, newest first, as Codeforces answers. */
const history = (from: number, to: number): Submission[] =>
  Array.from({ length: to - from + 1 }, (_, i) => submission(to - i));

const readerOf = (rows: readonly Submission[]) =>
  vi.fn((from: number, count: number) => Promise.resolve(rows.slice(from - 1, from - 1 + count)));

const sorted = ({ problems, log, gymLog, ...rest }: ReturnType<typeof summarizeSubmissions>): unknown => ({
  ...rest,
  problems: problems.toSorted((a, b) => (a.key < b.key ? -1 : 1)),
  log: log.toSorted((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  gymLog,
  solveDays: [...rest.solveDays].sort(),
});

const expectSame = (stored: StoredSummary | null, rows: readonly Submission[]): void => {
  expect(stored).not.toBeNull();
  expect(sorted(summaryOf(stored!))).toEqual(sorted(summarizeSubmissions(rows)));
};

describe('a stored summary', () => {
  it('equals the summary of the whole history, and reading it changes nothing in it', () => {
    const rows = history(1, 300);
    const stored = toStoredSummary(rows, NOW);
    const before = structuredClone(stored);
    expectSame(stored, rows);
    expect(stored).toEqual(before);
    expect(stored.recent).toHaveLength(50);
  });

  it.each([0, 1, 49, 50, 60, 120])('reads only the newest blocks for %i new submissions', async (added) => {
    const stored = toStoredSummary(history(1, 300), NOW);
    const now = history(1, 300 + added);
    const read = readerOf(now);
    expectSame(await withNewSubmissions(stored, read, NOW), now);
    expect(read.mock.calls).toEqual(
      Array.from({ length: Math.floor(added / 50) + 1 }, (_, block) => [block * 50 + 1, 50]),
    );
  });

  it('stays right over many updates, each on top of the last', async () => {
    let stored: StoredSummary | null = toStoredSummary(history(1, 100), NOW);
    for (let last = 107; last < 300; last += 37) {
      stored = await withNewSubmissions(stored!, readerOf(history(1, last)), NOW);
      expectSame(stored, history(1, last));
    }
  });

  it('reads again as far as the oldest submission that had no verdict yet', async () => {
    const judging = { ...submission(9990), verdict: 'TESTING' as const };
    const rows = history(9700, 9999).map((row) => (row.id === judging.id ? judging : row));
    const stored = toStoredSummary(rows, NOW);
    const judged = [...history(10_000, 10_045), ...rows.map((row) => (row === judging ? submission(9990, 'OK') : row))];
    const read = readerOf(judged);
    expectSame(await withNewSubmissions(stored, read, NOW), judged);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('drops a submission that Codeforces no longer has', async () => {
    const stored = toStoredSummary(history(1, 300), NOW);
    const now = history(1, 301).filter(({ id }) => id !== 290);
    expectSame(await withNewSubmissions(stored, readerOf(now), NOW), now);
  });

  it('asks for a full read after 7 days, for an old entry and when too much is new', async () => {
    const stored = toStoredSummary(history(1, 300), NOW);
    const read = readerOf(history(1, 900));
    expect(await withNewSubmissions(stored, read, NOW + 7 * DAY_MS)).toBeNull();
    expect(await withNewSubmissions(summarizeSubmissions(history(1, 9)), read, NOW)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(await withNewSubmissions(stored, read, NOW)).toBeNull();
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('asks for a full read when it was stored without submissions, because nothing shows how many are new', async () => {
    const read = readerOf(history(1, 120));
    expect(await withNewSubmissions(toStoredSummary([], NOW), read, NOW)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
