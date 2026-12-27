import { describe, expect, it } from 'vitest';

import { type GroupEdges, hierarchyFaults, menuFaults } from './group-hierarchy';

const group = (starts: readonly number[], title = 'Halden Institute'): GroupEdges => ({
  title,
  mark: 101,
  text: 137,
  members: starts.map((start) => ({ left: start - 12, start })),
});

describe('the hierarchy of a grouped list', () => {
  it('passes when members start on the title text and share their columns', () => {
    expect(hierarchyFaults([group([137, 383, 629, 137, 383]), group([137, 383.4], 'No institute')])).toEqual([]);
  });

  it('fails when a member starts left of its title', () => {
    expect(hierarchyFaults([group([77, 77])])).toEqual([
      'Halden Institute: 2 members start left of the title mark (77 < 101)',
      'Halden Institute: members start at 77, the title text at 137',
    ]);
  });

  it('fails when members start under the mark, or slip out of their column', () => {
    expect(hierarchyFaults([group([113, 113])])).toHaveLength(1);
    expect(hierarchyFaults([group([137, 383, 149])])).toEqual([
      'Halden Institute: a member starts at 149, its column at 137',
    ]);
    expect(hierarchyFaults([group([137, 383]), group([137, 391], 'Verano')])).toHaveLength(1);
  });

  it('fails when there is nothing to judge', () => {
    expect(hierarchyFaults([])).toEqual(['no group on the page']);
    expect(hierarchyFaults([group([])])).toEqual(['Halden Institute: no member']);
  });
});

describe('the marks of a menu', () => {
  const row = (mark: number, label: number) => ({ marks: [mark], label });

  it('passes with one mark in each row and two shared edges', () => {
    expect(menuFaults({ name: 'Sort', rows: [row(13, 37), row(13, 37.2)] })).toEqual([]);
  });

  it('fails without a mark, with a label off its edge, and without rows', () => {
    expect(menuFaults({ name: 'Sort', rows: [row(13, 37), { marks: [], label: 13 }] })).toEqual([
      'Sort, row 2: 0 marks',
    ]);
    expect(menuFaults({ name: 'Sort', rows: [row(13, 37), row(13, 41)] })).toEqual(['Sort, row 2: its label is at 41']);
    expect(menuFaults({ name: 'Sort', rows: [] })).toEqual(['Sort: the menu has no row']);
  });
});
