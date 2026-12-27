import { type LaunchOptions } from './browser';
import { measurePage } from './perf';

/**
 * The order of the builds in each run. Every run loads each build once and starts with the next build, so no build
 * is always the cold first load, and noise from other work on the machine falls on every build alike.
 */
export function interleavedRuns(builds: readonly string[], runs: number): string[][] {
  return Array.from({ length: runs }, (_, run) => {
    const first = run % Math.max(1, builds.length);
    return [...builds.slice(first), ...builds.slice(0, first)];
  });
}

export interface Spread {
  readonly median: number;
  readonly min: number;
  readonly max: number;
  readonly values: number[];
}

/** Median, lowest and highest of the values, rounded to 0.1. A difference inside the range is noise. */
export function spread(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  const median = sorted.length % 2 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
  const round = (value: number): number => Math.round(value * 10) / 10;
  return {
    median: round(median),
    min: round(sorted[0] ?? 0),
    max: round(sorted.at(-1) ?? 0),
    values: values.map(round),
  };
}

/** Per build, the values of each measure over the runs, as spreads. */
export type BuildSpreads = Record<string, Record<string, Spread>>;

/** Collects `{ build: { measure: [values] } }` into spreads. */
export function toSpreads(collected: Record<string, Record<string, number[]>>): BuildSpreads {
  return Object.fromEntries(
    Object.entries(collected).map(([build, measures]) => [
      build,
      Object.fromEntries(Object.entries(measures).map(([name, values]) => [name, spread(values)])),
    ]),
  );
}

/** A fixed-width table: one row per measure, one column per build, each cell "median (min to max)". */
export function formatSpreads(spreads: BuildSpreads): string {
  const builds = Object.keys(spreads);
  const measures = [...new Set(builds.flatMap((build) => Object.keys(spreads[build] ?? {})))];
  const cell = (value: Spread | undefined): string => (value ? `${value.median} (${value.min} to ${value.max})` : '');
  const rows = [
    ['measure', ...builds],
    ...measures.map((name) => [name, ...builds.map((b) => cell(spreads[b]?.[name]))]),
  ];
  const widths = rows[0]?.map((_, column) => Math.max(...rows.map((row) => (row[column] ?? '').length))) ?? [];
  return rows
    .map((row) =>
      row
        .map((text, column) => text.padEnd(widths[column] ?? 0))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

const COMPARED_METRICS = [
  'fcpMs',
  'scriptMs',
  'recalcMs',
  'recalcCount',
  'layoutMs',
  'layoutCount',
  'taskMs',
  'longTaskMs',
  'cls',
];

/** `none` loads the page without a build, `<build>:paused` with the build paused. Every other name is a build. */
export function launchFor(launch: LaunchOptions, name: string, theme: string): LaunchOptions {
  if (name === 'none') return { ...launch, extension: false };
  const [build = name, state] = name.split(':');
  if (state !== undefined && state !== 'paused') throw new Error(`${name}: the only state of a build is paused`);
  return { ...launch, build, pausedTheme: state ? theme : undefined };
}

/**
 * Loads one page with each build in turn, one load per build per run in `interleavedRuns` order, each in a fresh
 * browser, and returns the spread of Chrome's load counters per build.
 */
export async function compareBuilds(options: {
  launch: LaunchOptions;
  builds: readonly string[];
  path: string;
  theme: string;
  runs: number;
}): Promise<BuildSpreads> {
  const collected: Record<string, Record<string, number[]>> = {};
  for (const order of interleavedRuns(options.builds, options.runs)) {
    for (const build of order) {
      const summary = await measurePage({
        launch: launchFor(options.launch, build, options.theme),
        path: options.path,
        theme: options.theme,
        runs: 1,
        idleMs: 0,
      });
      const measures = (collected[build] ??= {});
      for (const name of COMPARED_METRICS) {
        const value = summary.median[name];
        if (typeof value === 'number') (measures[name] ??= []).push(value);
      }
    }
  }
  return toSpreads(collected);
}
