import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

import { findNotes, noteEntries, type ProblemFacts, reviseOrder } from './note-entries';

const note = (key: string, text: string, t: number, name = key) => ({ key, text, t, name });
const progress = (key: string, solvedAt: number): ProblemProgress => ({
  key,
  contestId: 1,
  index: 'A',
  name: '',
  rating: 0,
  tags: [],
  problemsetName: undefined,
  solvedAt,
  tries: 1,
  triesBeforeAc: 1,
  lastAt: 0,
  contestSolve: false,
  lastVerdict: '',
});
const problem = (key: string, contestId: number, index: string, name: string, rating: number) => ({
  key,
  contestId,
  index,
  name,
  rating,
  tags: ['dp'],
  solvedCount: 1,
});

const NOTES = [
  note('1932C', 'Go **backwards** with $p_i$', 30),
  note('4A', 'Even and greater than 2', 50),
  note('1932B', 'Next multiple', 10),
  note('102001K', 'Gym trick', 20, 'K. Kingdom'),
];
const FACTS: ProblemFacts = {
  problems: [
    problem('1932C', 1932, 'C', 'LR-remainders', 1400),
    problem('4A', 4, 'A', 'Watermelon', 800),
    problem('1932B', 1932, 'B', 'Chaya Calendar', 1100),
  ],
  contests: { 1932: [0, 0, 'Codeforces Round 927 (Div. 3)', 1] },
  progress: [progress('4A', 5), progress('1932C', 0)],
};
const SHOW = { ratingDisplay: 'shown', hideTags: false, revealAfterSolve: true } as const;
const entries = noteEntries(NOTES, { '4A': 7, '1932B': 3 }, FACTS, SHOW);
const keys = (list: readonly { key: string }[]) => list.map((entry) => entry.key);
const entry = (key: string, list = entries) => list.find((candidate) => candidate.key === key);

describe('noteEntries', () => {
  it('joins a note with its problem, contest and solve state', () => {
    expect(entry('1932C')).toMatchObject({
      name: 'LR-remainders',
      contest: 'Codeforces Round 927 (Div. 3)',
      href: '/problemset/problem/1932/C',
      rating: 1400,
      tags: ['dp'],
      state: 'tried',
    });
    expect(entry('4A')).toMatchObject({ state: 'solved', reviewedAt: 7 });
  });

  it('names a gym problem from its own page and links to the gym', () => {
    expect(entry('102001K')).toMatchObject({ name: 'Kingdom', href: '/gym/102001/problem/K', state: 'untried' });
  });

  it('hides rating and tags as set, and shows them on a solved problem when the user reveals after a solve', () => {
    const hidden = noteEntries(NOTES, {}, FACTS, {
      ratingDisplay: 'hidden',
      hideTags: true,
      revealAfterSolve: true,
    });
    expect(entry('1932C', hidden)).toMatchObject({ rating: 0, ratingHidden: true, tags: [] });
    expect(entry('4A', hidden)).toMatchObject({ rating: 800, ratingHidden: false, tags: ['dp'] });
    const never = noteEntries(NOTES, {}, FACTS, {
      ratingDisplay: 'hidden',
      hideTags: true,
      revealAfterSolve: false,
    });
    expect(entry('4A', never)).toMatchObject({ rating: 0, ratingHidden: true, tags: [] });
  });

  it('links a note of a group problem to its own page', () => {
    const group = { ...note('9999A', 'Group trick', 1), path: '/group/abc/contest/9999/problem/A' };
    expect(noteEntries([group], {}, FACTS, SHOW)[0]?.href).toBe('/group/abc/contest/9999/problem/A');
  });

  it('sorts by level and then by problem while a rating shows as a color, so the order tells no number', () => {
    const problem = (contestId: number, rating: number) => ({
      key: `${String(contestId)}A`,
      contestId,
      index: 'A',
      name: 'P',
      rating,
      tags: [],
      solvedCount: 1,
    });
    const facts = { ...FACTS, problems: [problem(10, 1400), problem(20, 1500), problem(30, 1900), problem(40, 1450)] };
    const notes = [note('20A', 'x', 1), note('40A', 'x', 1), note('30A', 'x', 1), note('10A', 'x', 1)];
    const order = (ratingDisplay: 'shown' | 'color') =>
      findNotes(noteEntries(notes, {}, facts, { ...SHOW, ratingDisplay }), {
        query: '',
        sort: 'rating',
        filter: 'all',
      }).map(({ key }) => key);
    expect(order('shown')).toEqual(['30A', '20A', '40A', '10A']);
    expect(order('color')).toEqual(['30A', '10A', '20A', '40A']);
  });

  it('marks an unsolved rating to show as its level only in the color mode', () => {
    const color = noteEntries(NOTES, {}, FACTS, { ...SHOW, ratingDisplay: 'color' });
    expect(entry('1932C', color)).toMatchObject({ rating: 1400, ratingDisplay: 'color', ratingHidden: false });
    expect(entry('4A', color)).toMatchObject({ rating: 800, ratingDisplay: 'shown' });
  });

  it('claims no solve state while the submissions are unknown', () => {
    expect(noteEntries(NOTES, {}, { ...FACTS, progress: null }, SHOW).map((e) => e.state)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('findNotes', () => {
  const find = (part: Partial<Parameters<typeof findNotes>[1]>) =>
    keys(findNotes(entries, { query: '', sort: 'edited', filter: 'all', ...part }));

  it('sorts by edit time, rating and problem id', () => {
    expect(find({})).toEqual(['4A', '1932C', '102001K', '1932B']);
    expect(find({ sort: 'rating' })).toEqual(['1932C', '1932B', '4A', '102001K']);
    expect(find({ sort: 'id' })).toEqual(['4A', '1932B', '1932C', '102001K']);
  });

  it('finds every word in the note text without its Markdown, the name, the id or the contest', () => {
    expect(find({ query: 'go backwards' })).toEqual(['1932C']);
    expect(find({ query: 'CHAYA' })).toEqual(['1932B']);
    expect(find({ query: 'round 927' })).toEqual(['1932C', '1932B']);
    expect(find({ query: 'even 1932' })).toEqual([]);
  });

  it('finds shown tags, and never a tag the user hides', () => {
    expect(find({ query: 'dp' })).toEqual(['4A', '1932C', '1932B']);
    const hidden = noteEntries(NOTES, {}, FACTS, { ratingDisplay: 'shown', hideTags: true, revealAfterSolve: true });
    expect(keys(findNotes(hidden, { query: 'dp', sort: 'edited', filter: 'all' }))).toEqual(['4A']);
  });

  it('splits the notes into solved and not solved', () => {
    expect(find({ filter: 'solved' })).toEqual(['4A']);
    expect(find({ filter: 'unsolved' })).toEqual(['1932C', '102001K', '1932B']);
  });
});

it('revises forgotten notes first, then never reviewed ones by edit time, then the longest ago', () => {
  expect(keys(reviseOrder(entries))).toEqual(['102001K', '1932C', '1932B', '4A']);
  const forgot = noteEntries(NOTES, { '4A': { at: 7, forgot: true }, '1932B': 3 }, FACTS, SHOW);
  expect(keys(reviseOrder(forgot))).toEqual(['4A', '102001K', '1932C', '1932B']);
});
