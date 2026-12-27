import { formatDate } from '@/core/format/time';

import { solveState, solveTries, solveWords } from './solve-status';

const AT = Date.UTC(2024, 0, 18, 12) / 1000;
const solved = { solvedAt: AT, contestSolve: false, tries: 5, triesBeforeAc: 3 };
const inContest = { ...solved, contestSolve: true, triesBeforeAc: 1 };
const tried = { solvedAt: 0, contestSolve: false, tries: 3, triesBeforeAc: 3 };

describe('solve status', () => {
  it('has one state and one text for each of the four cases', () => {
    const cases = [inContest, solved, tried, undefined];
    expect(cases.map(solveState)).toEqual(['contest', 'later', 'tried', 'none']);
    expect(cases.map((progress) => solveWords(progress))).toEqual([
      'Solved in contest',
      `Upsolved ${formatDate(AT)}`,
      'Tried 3 times, not solved',
      'Not tried',
    ]);
  });

  it('names the person inside a sentence', () => {
    expect([inContest, solved, tried, undefined].map((progress) => solveWords(progress, 'alice'))).toEqual([
      'solved in contest by alice',
      `upsolved by alice ${formatDate(AT)}`,
      'tried 3 times by alice, not solved',
      'not tried by alice',
    ]);
    expect(solveWords({ ...tried, tries: 1 }, 'you')).toBe('tried once by you, not solved');
  });

  it('counts the submissions up to the accepted one', () => {
    expect([solveTries(inContest), solveTries(solved)]).toEqual(['first try', '3 tries']);
  });
});
