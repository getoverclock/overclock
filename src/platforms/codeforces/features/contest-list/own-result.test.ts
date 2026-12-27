import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { GridContest } from '@/platforms/codeforces/components/contest-grid/model';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import type { SubmissionLogEntry, SubmissionSummary } from '@/platforms/codeforces/submission-summary';

import { ownProblems } from './own-problems';
import { followLetterKeys, outcome, ownLetters, type ResultSettings } from './own-result';

const SETTINGS: ResultSettings = { ratingDisplay: 'shown', revealAfterSolve: false, hoverCards: true };
const OUTSIDE = 2_147_483_647;

const contest = (id: number): GridContest => ({
  id,
  name: parseContestName(`Codeforces Round ${String(id)} (Div. 2)`),
  start: String(id),
});

function summaryOf(entries: readonly (readonly [number, string, string, 'C' | 'P' | 'V'])[]): SubmissionSummary {
  const log = entries.map(([id, index, verdict, type], i): SubmissionLogEntry => [
    id,
    index,
    verdict,
    1_700_000_000 + i,
    type === 'P' ? OUTSIDE : 60 + i,
    type,
    1,
    1700,
    0,
  ]);
  const problems = [...new Map(entries.map(([id, index]) => [`${String(id)}${index}`, { id, index }]))].map(
    ([key, { id, index }]) => ({
      key,
      contestId: id,
      index,
      name: `Problem ${index}`,
      rating: 1700,
      tags: [],
      problemsetName: undefined,
      solvedAt: 0,
      tries: 1,
      triesBeforeAc: 0,
      lastAt: 0,
      contestSolve: false,
      lastVerdict: '',
    }),
  );
  return {
    problems,
    verdicts: {},
    languages: {},
    solveDays: [],
    attemptedInContest: {},
    log,
    gymLog: [],
    totalSubmissions: log.length,
  };
}

const storeProblems = (id: number, letters: string): Promise<void> =>
  fakeBrowser.storage.local.set({
    [`cache:contestList:${String(id)}`]: {
      t: Date.now(),
      v: {
        name: '',
        isWhole: true,
        askedAtMs: 0,
        problems: Array.from(letters, (index) => ({ index, name: `Problem ${index}`, rating: 1700, tags: [] })),
      },
    },
  });

/** The tiles that a room shows, each with its state. */
const tiles = (line: HTMLElement, hidden: 'wide' | 'narrow'): string =>
  [...line.querySelectorAll<HTMLElement>('.oc-mark')]
    .filter((tile) => tile.dataset.room !== hidden)
    .map((tile) => `${tile.textContent}:${tile.dataset.state ?? ''}`)
    .join(' ');

describe('the problems of a past contest', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('are told only for a contest with a submission of the user, with no letter left out', async () => {
    await storeProblems(11, 'ABCD');
    await storeProblems(12, 'ABCD');
    const own = await ownProblems(
      summaryOf([
        [11, 'A', 'OK', 'C'],
        [11, 'B', 'WRONG_ANSWER', 'C'],
        [11, 'C', 'OK', 'P'],
      ]),
      [contest(11), contest(12)],
    );
    expect([...own.keys()]).toEqual([11]);
    const row = own.get(11);
    if (!row) throw new Error('contest 11 has no problems');
    const line = ownLetters(11, row, SETTINGS);
    expect(tiles(line, 'narrow')).toBe('A:in B:failed C:later D:untried');
    expect(line.querySelector('.oc-contest-letters__count')?.textContent).toBe('2/4');
    expect(line.querySelector('a')?.getAttribute('href')).toBe('/contest/11/problem/A');
  });

  it('are only the tried ones, without a count, while the list of the contest is not stored', async () => {
    const own = await ownProblems(summaryOf([[13, 'B', 'OK', 'P']]), [contest(13)]);
    const row = own.get(13);
    if (!row) throw new Error('contest 13 has no problems');
    const line = ownLetters(13, row, SETTINGS);
    expect(tiles(line, 'narrow')).toBe('B:later');
    expect(line.querySelector('.oc-contest-letters__count')).toBeNull();
  });

  it('are not told for a contest where nothing was judged', async () => {
    await storeProblems(14, 'AB');
    expect(await ownProblems(summaryOf([[14, 'A', 'COMPILATION_ERROR', 'P']]), [contest(14)])).toEqual(new Map());
  });

  it('end in one tile that says how many more there are', async () => {
    await storeProblems(15, 'ABCDEFGHI');
    const row = (await ownProblems(summaryOf([[15, 'I', 'WRONG_ANSWER', 'V']]), [contest(15)])).get(15);
    if (!row) throw new Error('contest 15 has no problems');
    const line = ownLetters(15, row, SETTINGS);
    expect(tiles(line, 'narrow')).toMatch(/G:untried \+2:failed$/);
    expect(tiles(line, 'wide')).toMatch(/F:untried \+3:failed$/);
  });

  it('keep a hidden rating out of every word, and leave the tip to the hover card', async () => {
    await storeProblems(16, 'AB');
    const row = (await ownProblems(summaryOf([[16, 'A', 'OK', 'C']]), [contest(16)])).get(16);
    if (!row) throw new Error('contest 16 has no problems');
    const hidden = ownLetters(16, row, { ...SETTINGS, ratingDisplay: 'hidden' });
    expect(hidden.outerHTML).not.toMatch(/1700|rating/);
    expect(hidden.querySelector('[data-tip]')).toBeNull();
    const withTips = ownLetters(16, row, { ...SETTINGS, hoverCards: false });
    expect(withTips.querySelector<HTMLElement>('.oc-mark')?.dataset.tip).toBe(
      'A. Problem A: solved in contest, rating 1700',
    );
  });

  it('take the Tab key on one letter, the one that had the focus last', async () => {
    await storeProblems(17, 'AB');
    const row = (await ownProblems(summaryOf([[17, 'A', 'OK', 'C']]), [contest(17)])).get(17);
    if (!row) throw new Error('contest 17 has no problems');
    const list = document.createElement('div');
    list.append(ownLetters(17, row, SETTINGS));
    document.body.replaceChildren(list);
    followLetterKeys(list);
    const [a, b] = list.querySelectorAll<HTMLElement>('.oc-mark');
    expect([a?.tabIndex, b?.tabIndex]).toEqual([0, -1]);
    b?.focus();
    expect([a?.tabIndex, b?.tabIndex]).toEqual([-1, 0]);
  });
});

describe('the result of a past contest', () => {
  const change = {
    contestId: 31,
    contestName: '',
    handle: 'me',
    ratingUpdateTimeSeconds: 0,
    rank: 2105,
    oldRating: 1400,
    newRating: 1343,
  };
  const draw = (...parts: Parameters<typeof outcome>): HTMLElement => {
    const box = document.createElement('div');
    box.append(...outcome(...parts));
    return box;
  };

  it('is the change, the new rating and the rank, and leads to the submissions', () => {
    const line = draw(31, change, false, false);
    expect([...line.querySelectorAll('.oc-change, .oc-rating, .oc-contest-quiet')].map((n) => n.textContent)).toEqual([
      '-57',
      '1343',
      'Rank 2,105',
    ]);
    const link = line.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/contest/31/my');
    expect(link?.title).toBe('Rating 1400 to 1343. Opens your submissions.');
  });

  it('is the rank alone while ratings are hidden, and "Virtual" for a virtual run', () => {
    const hidden = draw(31, change, false, true);
    expect(hidden.textContent).toBe('Rank 2,105');
    expect(hidden.outerHTML).not.toMatch(/1343|1400|57|data-change/);
    expect(draw(31, undefined, true, false).textContent).toBe('Virtual');
    expect(draw(31, undefined, false, false).textContent).toBe('');
  });
});
