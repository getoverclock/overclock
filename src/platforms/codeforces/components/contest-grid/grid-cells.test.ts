import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PROBLEM_RATINGS } from '@/platforms/codeforces/ranks';
import { ratingLevelIndex } from '@/platforms/codeforces/ui/rating-level';
import type { RatingDisplay } from '@/settings/settings';

import { cellAttributes, drawSummary, legendCell, patchTracks, type RatingSettings, stateWords } from './grid-cells';
import { cellLines } from './grid-tip';
import { type Attempt, type GridCell, gridRow, type GridSources, TRACKS } from './model';

const did = (more: Partial<Attempt>): Attempt => ({
  solvedAt: 1,
  solvedInRun: null,
  wrongTries: 0,
  withTeam: false,
  asWriter: false,
  ...more,
});

const PROBLEMS = [
  { index: 'A', name: 'Apple', rating: 800 },
  { index: 'B', name: 'Berry', rating: 1700 },
  { index: 'C', name: 'Cherry', rating: 2600 },
  { index: 'D', name: 'Date', rating: 0 },
];

const SOURCES: GridSources = {
  problemset: new Map([[1, PROBLEMS]]),
  exact: new Map(),
  unanswered: new Set(),
  attempts: new Map([
    [
      1,
      new Map([
        ['A', { problem: PROBLEMS[0]!, did: did({ solvedInRun: 'official' }) }],
        ['B', { problem: PROBLEMS[1]!, did: did({ solvedInRun: 'virtual', wrongTries: 1 }) }],
      ]),
    ],
  ]),
  roles: { tookPart: new Set([1]), wrote: new Set() },
};

const row = gridRow({ id: 1, name: { raw: 'x' } as never, start: 's' }, [], SOURCES);

function drawn(ratingDisplay: RatingDisplay, revealAfterSolve = false): HTMLElement {
  const strip = document.createElement('div');
  patchTracks(strip, row, { ratingDisplay, revealAfterSolve });
  return strip;
}
const values = (strip: HTMLElement, name: string): (string | null)[] =>
  [...strip.querySelectorAll('.oc-contest-grid__cell')].map((cell) => cell.getAttribute(name));

describe('ratings in the cells', () => {
  it('shows the number and no level in the shown mode', () => {
    const strip = drawn('shown');
    expect(values(strip, 'data-n')).toEqual(['800', '1700', '2600', null]);
    expect(strip.innerHTML).not.toContain('data-level');
  });

  it('shows the level without a number in the colour mode', () => {
    const strip = drawn('color');
    expect(values(strip, 'data-level').map((level) => level !== null)).toEqual([true, true, true, false]);
    expect(strip.innerHTML).not.toMatch(/800|1700|2600|data-n=/);
  });

  it('has a colour for the level of every rating', () => {
    const styles = readFileSync(join(import.meta.dirname, 'contest-grid.css'), 'utf8');
    for (const rating of PROBLEM_RATINGS)
      expect(styles).toContain(`.oc-contest-grid [data-level='${String(ratingLevelIndex(rating))}']`);
  });

  it('gives nothing of a rating away in the hidden mode', () => {
    const strip = drawn('hidden');
    expect(strip.innerHTML).not.toMatch(/800|1700|2600|data-n=|data-level|rated/);
  });

  it('shows the number of a solved problem alone with Reveal after I solve it', () => {
    const strip = drawn('hidden', true);
    expect(values(strip, 'data-n')).toEqual(['800', '1700', null, null]);
    expect(strip.innerHTML).not.toMatch(/2600|data-level/);
  });

  it('draws the legend in the same mode', () => {
    const settings = (ratingDisplay: RatingDisplay): RatingSettings => ({ ratingDisplay, revealAfterSolve: false });
    expect(legendCell('untried', settings('shown')).dataset.n).toBe('1400');
    expect(legendCell('in', settings('shown')).dataset.n).toBeUndefined();
    expect(legendCell('untried', settings('color')).outerHTML).not.toContain('1400');
    expect(legendCell('untried', settings('hidden')).outerHTML).not.toMatch(/data-n|data-level/);
  });
});

describe('while the submissions are not known', () => {
  const unknown = gridRow({ id: 1, name: { raw: 'x' } as never, start: 's' }, [], { ...SOURCES, attempts: null });
  const sumOf = (of: typeof row): HTMLElement => {
    const sum = document.createElement('span');
    drawSummary(sum, of, { isSignedIn: true, pageCount: null });
    return sum;
  };

  it('no cell and no count claims that a problem is not solved', () => {
    const strip = document.createElement('div');
    patchTracks(strip, unknown, { ratingDisplay: 'shown', revealAfterSolve: false });
    expect(values(strip, 'data-state')).toEqual([null, null, null, null]);
    expect(values(strip, 'data-n')).toEqual(['800', '1700', '2600', null]);
    expect(strip.innerHTML).not.toMatch(/tried|solved/i);
    expect(sumOf(unknown).innerHTML).toBe('4');
    expect(sumOf(row).textContent).toBe('2/4');
  });

  it('the cells take their states without being drawn again', () => {
    const strip = document.createElement('div');
    const settings = { ratingDisplay: 'shown', revealAfterSolve: false } as const;
    patchTracks(strip, unknown, settings);
    const before = [...strip.children];
    patchTracks(strip, row, settings);
    expect([...strip.children]).toEqual(before);
    expect(values(strip, 'data-state')).toEqual(['in', 'in', 'untried', 'untried']);
  });
});

describe('a split problem on a phone', () => {
  it('is one more cell that names its parts and counts the solved ones', () => {
    const parts = [
      { index: 'D1', name: 'Easy', rating: 1500 },
      { index: 'D2', name: 'Hard', rating: 2100 },
    ];
    const attempts = new Map([[1, new Map([['D1', { problem: parts[0]!, did: did({ solvedInRun: 'official' }) }]])]]);
    const strip = document.createElement('div');
    const settings = { ratingDisplay: 'hidden', revealAfterSolve: false } as const;
    const contest = { id: 1, name: { raw: 'x' } as never, start: 's' };
    const sources = { ...SOURCES, problemset: new Map([[1, parts]]) };
    patchTracks(strip, gridRow(contest, [], { ...sources, attempts: null }), settings);
    const joined = strip.querySelector<HTMLElement>('.oc-contest-grid__joined')!;
    expect(joined.getAttribute('aria-label')).toBe('D1, D2');
    patchTracks(strip, gridRow(contest, [], { ...sources, attempts }), settings);
    expect(joined.getAttribute('aria-label')).toBe('D1 solved in contest, D2 not tried');
    expect([joined.dataset.state, joined.dataset.share, joined.textContent]).toEqual(['later', '1/2', '1/2']);
    expect(joined.getAttribute('href')).toBe('/contest/1');
    patchTracks(strip, gridRow(contest, [], { ...sources, attempts: new Map() }), settings);
    expect(joined.textContent).toBe('');
  });
});

describe('the words of a cell', () => {
  const cell = (state: GridCell['state'], own: Partial<Attempt>, rating = 0): GridCell => ({
    key: '1A',
    contestId: 1,
    problem: { index: 'A', name: 'Apple', rating },
    state,
    did: did(own),
    solvedInTwin: null,
  });

  it.each([
    ['in', { solvedInRun: 'official', withTeam: true }, 'Solved in contest with your team'],
    ['in', { solvedInRun: 'unofficial' }, 'Solved out of competition'],
    ['later', { asWriter: true }, 'Solved as writer or tester'],
    ['failed', { solvedAt: 0, withTeam: true }, 'Tried, not solved'],
    [null, {}, ''],
  ] as const)('%s %o is "%s"', (state, own, words) => {
    expect(stateWords(cell(state, own))).toBe(words);
  });

  it('says "not rated yet" only where a number would stand', () => {
    const words = (ratingDisplay: RatingDisplay, rating: number): string =>
      cellLines(cell('untried', {}, rating), { ratingDisplay, revealAfterSolve: false })
        .map((line) => line.textContent)
        .join();
    expect(words('shown', 0)).toContain('not rated yet');
    expect(words('shown', 1400)).not.toContain('not rated yet');
    expect(words('hidden', 0)).not.toContain('rated');
    expect(words('color', 0)).not.toContain('rated');
  });
});

describe('cells of a row', () => {
  it('names the state, a virtual run too, and links the problem', () => {
    const [first, second] = row.cells;
    const settings = { ratingDisplay: 'hidden', revealAfterSolve: false } as const;
    expect(cellAttributes(first!, false, settings)['aria-label']).toBe('A, Apple, solved in contest');
    expect(cellAttributes(second!, false, settings)['aria-label']).toBe('B, Berry, solved in a virtual contest');
    expect(drawn('hidden').querySelector('a')?.getAttribute('href')).toBe('/contest/1/problem/A');
    expect(TRACKS).toHaveLength(10);
  });

  it('keeps its elements when only states or ratings change', () => {
    const strip = drawn('shown');
    const before = [...strip.children];
    patchTracks(
      strip,
      gridRow({ id: 1, name: { raw: 'x' } as never, start: 's' }, [], { ...SOURCES, attempts: new Map() }),
      {
        ratingDisplay: 'color',
        revealAfterSolve: false,
      },
    );
    expect([...strip.children]).toEqual(before);
    expect(values(strip, 'data-state')).toEqual(['untried', 'untried', 'untried', 'untried']);
    expect(values(strip, 'data-n')).toEqual([null, null, null, null]);
  });
});
