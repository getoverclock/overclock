import { describe, expect, it } from 'vitest';

import type { RatingDisplay } from '@/settings/settings';

import { EARLY_PARTS } from './adapter';
import {
  contestProblemColumns,
  contestProblemColumnsFrame,
  contestProblemPageParts,
  debriefHintKey,
  HAS_ABILITY_KEY,
  isUnusualIo,
  PROBLEM_LIST_SETTINGS_KEY,
  problemLimits,
  reservedProblemColumns,
  syncRatingColumn,
  unratedContestHintKey,
  unusualLimitFlags,
} from './contest-problem-columns';
import { isPageMainTable } from './table-shape';

const ROW = (index: string, limits: string): string => `
  <tr><td class="id"><a href="/contest/2069/problem/${index}">${index}</a></td>
  <td><div style="position: relative;"><div style="float: left;"><a href="/contest/2069/problem/${index}">Name</a></div>
  <div class="notice"><div>standard input/output</div>${limits}</div></div></td>
  <td class="act"></td><td><a title="Participants solved the problem">x12</a></td></tr>`;

function table(): HTMLTableElement {
  document.body.innerHTML = `<table class="problems"><tr><th style="width: 4em;">#</th><th>Name</th><th style="width: 5em;"></th><th style="width: 5em;"></th></tr>
    ${ROW('A', '1 s, 256 MB')}${ROW('B', '2 s, 256 MB')}${ROW('C', '2 s, 512 MB')}${ROW('D', '2 s, 256 MB')}</table>`;
  return document.querySelector('table')!;
}

describe('isUnusualIo', () => {
  it.each([
    ['standard input/output', false],
    ['стандартный ввод/вывод', false],
    ['', false],
    ['input.txt / output.txt', true],
    ['standard input / output.txt', true],
    ['output only', true],
  ])('%j is %s', (io, unusual) => {
    expect(isUnusualIo(io)).toBe(unusual);
  });
});

describe('unusual limits', () => {
  it('marks a value that differs from the one most problems have', () => {
    expect(unusualLimitFlags(['1 s', '2 s', '2 s', '2 s'])).toEqual([true, false, false, false]);
  });

  it('marks nothing when no value is shared by two problems', () => {
    expect(unusualLimitFlags(['1 s', '2 s', '3 s'])).toEqual([false, false, false]);
  });

  it('skips a problem whose limits could not be read', () => {
    expect(unusualLimitFlags([null, '256 MB', '256 MB'])).toEqual([false, false, false]);
  });

  it('reads the time and memory of a limits line', () => {
    expect(problemLimits('standard input/output 1.5 s,\u00a0256 MB')).toEqual({ time: '1.5 s', memory: '256 MB' });
    expect(problemLimits('standard input/output')).toBeNull();
    expect(problemLimits('стандартный ввод/вывод 1 с, 256 МБ')).toEqual({ time: '1 с', memory: '256 МБ' });
  });
});

describe('contest problem columns', () => {
  const stored = (entries: Record<string, string>): Pick<Storage, 'getItem'> => ({
    getItem: (key: string) => entries[key] ?? null,
  });
  const settings = (ratingDisplay: RatingDisplay, solveChance: boolean, revealAfterSolve = true): string =>
    JSON.stringify({ ratingDisplay, revealAfterSolve, solveChance });

  it('draws rating where ratings show, and nothing but the limits on a gym or a contest known to have no ratings', () => {
    const shown = stored({ [PROBLEM_LIST_SETTINGS_KEY]: settings('shown', false) });
    expect(reservedProblemColumns('/contest/2069', shown, false)).toEqual(['rating', 'limits']);
    expect(reservedProblemColumns('/gym/106905', shown, false)).toEqual(['limits']);
    const unrated = stored({
      [PROBLEM_LIST_SETTINGS_KEY]: settings('shown', false),
      [unratedContestHintKey(2294)]: '1',
    });
    expect(reservedProblemColumns('/contest/2294', unrated, false)).toEqual(['limits']);
  });

  it('leaves the rating column out while every rating is hidden, and keeps it for solved problems revealed after a solve', () => {
    const hidden = stored({ [PROBLEM_LIST_SETTINGS_KEY]: settings('hidden', true), [HAS_ABILITY_KEY]: '1' });
    expect(reservedProblemColumns('/contest/2069', hidden, false)).toEqual(['limits']);
    expect(reservedProblemColumns('/contest/2069', hidden, true)).toEqual(['rating', 'limits']);
    const noReveal = stored({ [PROBLEM_LIST_SETTINGS_KEY]: settings('hidden', false, false) });
    expect(reservedProblemColumns('/contest/2069', noReveal, true)).toEqual(['limits']);
  });

  it('keeps the rating column in the color mode, without the chance the number is needed for', () => {
    const color = stored({ [PROBLEM_LIST_SETTINGS_KEY]: settings('color', true), [HAS_ABILITY_KEY]: '1' });
    expect(reservedProblemColumns('/contest/2069', color, false)).toEqual(['rating', 'limits']);
  });

  it('drops and adds the rating column of an open list when the mode changes', () => {
    history.replaceState(null, '', '/contest/2069');
    localStorage.setItem(PROBLEM_LIST_SETTINGS_KEY, settings('shown', false, false));
    const problems = table();
    contestProblemColumns.adapt(problems);
    const heads = (): string[] => [...(problems.rows[0]?.cells ?? [])].map((cell) => cell.textContent.trim());
    const before = heads();
    localStorage.setItem(PROBLEM_LIST_SETTINGS_KEY, settings('hidden', false, false));
    syncRatingColumn(problems);
    expect(problems.querySelectorAll("[data-oc-problem-col='rating']")).toHaveLength(0);
    expect(problems.getAttribute('data-oc-problem-columns')).toBe('limits');
    localStorage.setItem(PROBLEM_LIST_SETTINGS_KEY, settings('color', false, false));
    syncRatingColumn(problems);
    expect(heads()).toEqual(before);
    expect(problems.rows[1]?.cells[2]?.getAttribute('data-oc-problem-col')).toBe('rating');
    localStorage.clear();
  });

  it('draws the chance column only when switched on and a solve ability is stored', () => {
    const on = stored({ [PROBLEM_LIST_SETTINGS_KEY]: settings('shown', true), [HAS_ABILITY_KEY]: '1' });
    expect(reservedProblemColumns('/contest/2069', on, false)).toEqual(['rating', 'chance', 'limits']);
    const noAbility = stored({ [PROBLEM_LIST_SETTINGS_KEY]: settings('shown', true) });
    expect(reservedProblemColumns('/contest/2069', noAbility, false)).toEqual(['rating', 'limits']);
    const missing = stored({ [HAS_ABILITY_KEY]: '1' });
    expect(reservedProblemColumns('/contest/2069', missing, false)).toEqual(['rating', 'limits']);
  });

  it('reserves the result column, with the rating for its estimates, where the last visit showed a debrief', () => {
    const debrief = stored({
      [PROBLEM_LIST_SETTINGS_KEY]: settings('shown', true),
      [HAS_ABILITY_KEY]: '1',
      [debriefHintKey(1916)]: '1',
      [unratedContestHintKey(1916)]: '1',
    });
    expect(reservedProblemColumns('/contest/1916', debrief, true)).toEqual(['rating', 'chance', 'result', 'limits']);
    expect(reservedProblemColumns('/contest/2069', debrief, true)).toEqual(['rating', 'chance', 'limits']);
  });

  it('adds a head and a cell per column after the name, with the unusual limits marked, and removes them again', () => {
    localStorage.setItem(PROBLEM_LIST_SETTINGS_KEY, settings('shown', true));
    localStorage.setItem(HAS_ABILITY_KEY, '1');
    history.replaceState(null, '', '/contest/2069');
    const problems = table();
    contestProblemColumns.adapt(problems);
    const heads = [...(problems.rows[0]?.cells ?? [])].map((cell) => cell.textContent.trim());
    expect(heads).toEqual(['#', 'Name', 'Rating', 'Chance', 'Limits', '', '']);
    const limitsA = [...(problems.rows[1]?.querySelectorAll('[data-oc-limit]') ?? [])].map((line) => line.textContent);
    expect(limitsA).toEqual(['1 s', '256 MB']);
    const unusual = [...problems.querySelectorAll('[data-oc-limit-unusual]')].map((line) => line.textContent);
    expect(unusual).toEqual(['1 s', '512 MB']);
    expect(problems.rows[1]?.lastElementChild?.querySelector('a[title]')).not.toBeNull();
    expect([...(problems.rows[0]?.cells ?? [])].every((cell) => cell.style.width === '')).toBe(true);
    contestProblemColumns.revert?.(problems);
    expect(problems.querySelectorAll('[data-oc-problem-col]')).toHaveLength(0);
    expect(problems.rows[1]?.cells).toHaveLength(4);
    localStorage.clear();
    expect([...(problems.rows[0]?.cells ?? [])].map((cell) => cell.style.width)).toEqual(['4em', '', '5em', '5em']);
  });
});

describe("the tool row over a contest's problems", () => {
  const frame = (): Element => document.querySelector('.datatable')!;
  const draw = (heads: string): HTMLElement => {
    document.body.innerHTML = `<div class="datatable"><table class="problems"><tr>${heads}</tr></table></div>`;
    return document.querySelector('table')!;
  };

  it('is gone when the table opens, before the columns come', () => {
    const table = draw('');
    contestProblemColumnsFrame.adapt(table);
    expect(frame().hasAttribute('data-oc-problem-columns-frame')).toBe(true);
    contestProblemColumnsFrame.revert?.(table);
    expect(frame().hasAttribute('data-oc-problem-columns-frame')).toBe(false);
  });

  it('comes back over a table that gets no columns', () => {
    const table = draw('<th>#</th><th>Name</th>');
    contestProblemColumnsFrame.adapt(table);
    contestProblemColumns.adapt(table);
    expect(frame().hasAttribute('data-oc-problem-columns-frame')).toBe(false);
  });

  it('stays on the problemset', () => {
    const isOn = (path: string) => contestProblemColumnsFrame.matches?.(new URL(path, 'https://codeforces.com'));
    expect(['/contest/2294', '/gym/106905', '/group/ab/contest/1'].map(isOn)).toEqual([true, true, true]);
    expect(['/problemset', '/contest/2294/status', '/favourite/problems'].map(isOn)).toEqual([false, false, false]);
  });
});

describe('main table of a contest dashboard', () => {
  it('lets the problem list fill the main column however few problems it has, and keeps the questions table secondary', () => {
    document.body.innerHTML = `<div id="pageContent">
      <div class="datatable"><table class="problems"><tr><th>#</th></tr><tr><td class="id">A</td></tr></table></div>
      <div><div class="action-link"></div><div class="datatable"><table><tr><th>Question</th></tr></table></div></div>
      <div class="datatable"><table><tr><th>Other</th></tr></table></div></div>`;
    const [problems, questions, other] = [...document.querySelectorAll('.datatable')];
    expect(problems && isPageMainTable(problems)).toBe(true);
    expect(questions && isPageMainTable(questions)).toBe(false);
    expect(other && isPageMainTable(other)).toBe(false);
  });

  it('marks the lines under the problem list so they share its edges', () => {
    history.replaceState(null, '', '/gym/106905');
    document.body.innerHTML = `<div id="pageContent">
      <div class="datatable"><table class="problems"><tr><th>#</th><th>Name</th><th></th><th></th></tr></table></div>
      <div><a href="/gym/106905/problems">Complete problemset</a></div>
      <div><div class="action-link"></div><div class="datatable"><table><tr><th>Question</th></tr></table></div></div></div>`;
    contestProblemColumnsFrame.adapt(document.querySelector('table') as HTMLElement);
    const parts = [...document.querySelectorAll<HTMLElement>('#pageContent > div')].slice(1);
    expect(parts.every((part) => part.matches(contestProblemPageParts.selector))).toBe(true);
    for (const part of parts) contestProblemPageParts.adapt(part);
    expect(document.querySelectorAll('[data-oc-problems-footer]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-oc-questions-section]')).toHaveLength(1);
    for (const part of parts) contestProblemPageParts.revert?.(part);
    expect(document.querySelectorAll('[data-oc-problems-footer], [data-oc-questions-section]')).toHaveLength(0);
  });

  it('gets its columns before the page is parsed, so no row grows after the first paint', () => {
    document.body.innerHTML =
      '<div id="pageContent"><div class="datatable"><table class="problems"></table></div><div></div></div>';
    const frame = document.querySelector('.datatable');
    expect(frame?.matches(EARLY_PARTS)).toBe(false);
    contestProblemColumnsFrame.adapt(document.querySelector('table') as HTMLElement);
    expect(frame?.matches(EARLY_PARTS)).toBe(true);
    expect(frame?.nextElementSibling?.matches(EARLY_PARTS)).toBe(true);
  });
});
