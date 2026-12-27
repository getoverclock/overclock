import { describe, expect, it } from 'vitest';

import { checkBudgets, type SweepRow } from './perf';

function row(label: string, theme: string, extension: boolean, median: Record<string, number>): SweepRow {
  const summary = { path: `/${label}`, theme, extension, runs: 3, median, features: {}, shiftSources: [], all: [] };
  return { label, summary };
}

const quiet = { guardMs: 0, idleGuardWakes: 0, settingsReads: 1, recalcMs: 10 };

describe('perf budgets', () => {
  it('holds the problem page to a layout shift of 0.05, not 0.05 rounded to 0.1', () => {
    const { broken } = checkBudgets([
      row('problem', 'classic', true, { ...quiet, cls: 0.0585 }),
      row('problem', 'off', false, { ...quiet, cls: 0.0427 }),
    ]);
    expect(broken).toEqual(['problem/classic: problem page layout shift cls=0.0585 > 0.05']);
  });

  it('passes a value at the limit and prints a limit above the page without the extension as written', () => {
    const { broken } = checkBudgets([
      row('problem', 'dark', true, { ...quiet, cls: 0.05, recalcMs: 70.9 }),
      row('problem', 'off', false, { ...quiet, cls: 0.04, recalcMs: 13.2 }),
    ]);
    expect(broken).toEqual(['problem/dark: style recalculation at load recalcMs=70.9 > 53.2']);
  });

  it('holds script time at load to 115 ms above the page without the extension', () => {
    const { broken } = checkBudgets([
      row('blog-entry', 'dark', true, { ...quiet, scriptMs: 292.4 }),
      row('blog-entry', 'off', false, { ...quiet, scriptMs: 98.4 }),
      row('home', 'dark', true, { ...quiet, scriptMs: 155.1 }),
      row('home', 'off', false, { ...quiet, scriptMs: 59 }),
    ]);
    expect(broken).toEqual(['blog-entry/dark: script time at load scriptMs=292.4 > 213.4']);
  });
});
