import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CDPSession } from 'playwright';

import { buildDir, ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const CONTENT_SCRIPT = 'content-scripts/codeforces.js';
const SAMPLING_INTERVAL_US = 100;
const FUNCTION_ROWS = 25;

/** For each generated line, the segments as [generated column, source index, source line], sorted by column. */
type SourceLines = [number, number, number][][];

function decodeVlq(text: string): number[] {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of text) {
    const digit = BASE64.indexOf(char);
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    values.push(value & 1 ? -(value >>> 1) : value >>> 1);
    value = 0;
    shift = 0;
  }
  return values;
}

/** Reads which source file each generated position of a bundle came from, from its `.map` file. */
export function readSourceLines(mapJson: string): { sources: string[]; lines: SourceLines } {
  const map = JSON.parse(mapJson) as { sources: string[]; mappings: string };
  const lines: SourceLines = [];
  let source = 0;
  let sourceLine = 0;
  for (const line of map.mappings.split(';')) {
    let column = 0;
    const segments: [number, number, number][] = [];
    for (const segment of line.split(',')) {
      if (!segment) continue;
      const [columnDelta = 0, sourceDelta, lineDelta = 0] = decodeVlq(segment);
      column += columnDelta;
      if (sourceDelta === undefined) continue;
      source += sourceDelta;
      sourceLine += lineDelta;
      segments.push([column, source, sourceLine]);
    }
    lines.push(segments);
  }
  return { sources: map.sources, lines };
}

/**
 * The source file and one-based source line of a zero-based generated position, or null when the map has no segment
 * before it.
 */
export function positionAt(
  lines: SourceLines,
  sources: readonly string[],
  line: number,
  column: number,
): { source: string; line: number } | null {
  const segments = lines[line] ?? [];
  let low = 0;
  let high = segments.length - 1;
  let found: [number, number, number] | null = null;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const segment = segments[middle] ?? [0, 0, 0];
    if (segment[0] <= column) {
      found = segment;
      low = middle + 1;
    } else high = middle - 1;
  }
  const source = found ? sources[found[1]] : undefined;
  return found && source !== undefined ? { source, line: found[2] + 1 } : null;
}

/** The source file of a zero-based generated position, or null when the map has no segment before it. */
export function sourceAt(lines: SourceLines, sources: readonly string[], line: number, column: number): string | null {
  return positionAt(lines, sources, line, column)?.source ?? null;
}

/** A source path from a map, cut to the part under `src/` when it has one. */
export function shortSource(source: string): string {
  return source.replace(/^.*?\/src\//, '');
}

/**
 * The group a content script source file is billed to: a feature folder, a skin adapter file or a shared module
 * folder, written as a path under `src/` without the extension.
 */
export function ownerOf(source: string): string {
  const path = source.replace(/^.*?\/src\//, '').replace(/\.[jt]sx?$/, '');
  const feature = /^platforms\/codeforces\/features\/([^/]+)/.exec(path);
  if (feature) return `feature ${feature[1]}`;
  const adapter = /^platforms\/codeforces\/skin\/adapters\/([^/]+)$/.exec(path);
  if (adapter) return adapter[1] === 'scheduler' ? 'adapter scheduler' : `adapter ${adapter[1]}`;
  if (source.includes('node_modules')) return 'library';
  if (path.startsWith('themes/')) return path;
  return path.split('/').slice(0, -1).join('/') || path;
}

interface ProfileNode {
  id: number;
  callFrame: { url: string; lineNumber: number; columnNumber: number; functionName: string };
  children?: number[];
}

export interface ScriptProfile {
  readonly path: string;
  readonly theme: string;
  readonly runs: number;
  /** Median over runs of sampled main-thread milliseconds, by owner. Content script owners first. */
  readonly owners: Record<string, number>;
  /**
   * Median over runs of self time by content script function, as `file:line` of the line where the function starts.
   * The most expensive first, at most `FUNCTION_ROWS`. A layout that a function forces counts as its self time.
   */
  readonly functions: Record<string, number>;
  readonly contentScriptMs: number;
  readonly pageScriptMs: number;
}

/**
 * Loads `path` `runs` times with a DevTools CPU profile from navigation until the page is quiet, and bills each
 * sample to the first feature or skin adapter on its stack, else to the module that ran. Needs a build made with
 * `OC_LAB_SOURCEMAP=1`.
 */
export async function profileScript(options: {
  launch: LaunchOptions;
  path: string;
  theme: string;
  runs: number;
}): Promise<ScriptProfile> {
  const mapFile = join(buildDir(options.launch.build), `${CONTENT_SCRIPT}.map`);
  if (!existsSync(mapFile)) throw new Error(`no ${mapFile}: build with OC_LAB_SOURCEMAP=1 pnpm lab build <name>`);
  const { sources, lines } = readSourceLines(readFileSync(mapFile, 'utf8'));
  await ensureMirror();
  const perRun: Record<string, number>[] = [];
  const functionsPerRun: Record<string, number>[] = [];
  for (let run = 0; run < options.runs; run++) {
    const lab = await launchLab(options.launch);
    try {
      let session: CDPSession | undefined;
      await openLabPage(
        lab.context,
        options.path,
        options.theme,
        async (page) => {
          session = await lab.context.newCDPSession(page);
          await session.send('Profiler.enable');
          await session.send('Profiler.setSamplingInterval', { interval: SAMPLING_INTERVAL_US });
          await session.send('Profiler.start');
        },
        { wait: 'quiet' },
      );
      if (!session) throw new Error('no DevTools session');
      const { profile } = (await session.send('Profiler.stop')) as unknown as {
        profile: { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] };
      };
      const parentOf = new Map<number, number>();
      const byId = new Map<number, ProfileNode>();
      for (const node of profile.nodes) {
        byId.set(node.id, node);
        for (const child of node.children ?? []) parentOf.set(child, node.id);
      }
      const ownerCache = new Map<number, string>();
      const frameOwner = (node: ProfileNode): string | null => {
        const { url, lineNumber, columnNumber } = node.callFrame;
        if (!url.endsWith(CONTENT_SCRIPT)) return null;
        const source = sourceAt(lines, sources, lineNumber, columnNumber);
        return source ? ownerOf(source) : 'content script, unmapped';
      };
      const ownerOfSample = (id: number): string => {
        const cached = ownerCache.get(id);
        if (cached) return cached;
        const leaf = byId.get(id);
        let owner = 'idle';
        if (leaf) {
          const { url, functionName } = leaf.callFrame;
          const leafOwner = frameOwner(leaf);
          if (leafOwner) {
            owner = leafOwner;
            for (let at: number | undefined = id; at !== undefined; at = parentOf.get(at)) {
              const frame = byId.get(at);
              const billed = frame ? frameOwner(frame) : null;
              if (
                billed?.startsWith('feature ') ||
                (billed?.startsWith('adapter ') && billed !== 'adapter scheduler')
              ) {
                owner = billed;
                break;
              }
            }
          } else if (url.startsWith('chrome-extension://')) owner = 'other extension script';
          else if (url) owner = 'page scripts';
          else owner = functionName === '(idle)' ? 'idle' : functionName || 'native';
        }
        ownerCache.set(id, owner);
        return owner;
      };
      const totals: Record<string, number> = {};
      const functions: Record<string, number> = {};
      profile.samples.forEach((id, index) => {
        const ms = (profile.timeDeltas[index] ?? 0) / 1000;
        const owner = ownerOfSample(id);
        totals[owner] = (totals[owner] ?? 0) + ms;
        const frame = byId.get(id)?.callFrame;
        if (!frame?.url.endsWith(CONTENT_SCRIPT)) return;
        const at = positionAt(lines, sources, frame.lineNumber, frame.columnNumber);
        const key = at ? `${shortSource(at.source)}:${at.line}` : 'content script, unmapped';
        functions[key] = (functions[key] ?? 0) + ms;
      });
      perRun.push(totals);
      functionsPerRun.push(functions);
    } finally {
      await lab.close();
    }
  }
  const medians = (runs: Record<string, number>[]): Record<string, number> => {
    const result: Record<string, number> = {};
    for (const key of new Set(runs.flatMap((totals) => Object.keys(totals)))) {
      const values = runs.map((totals) => totals[key] ?? 0).sort((a, b) => a - b);
      result[key] = Number((values[Math.floor(values.length / 2)] ?? 0).toFixed(1));
    }
    return result;
  };
  const owners = medians(perRun);
  const isContent = (owner: string): boolean =>
    !['idle', 'page scripts', 'other extension script', '(program)', '(garbage collector)', 'native'].includes(owner);
  const sum = (filter: (owner: string) => boolean): number =>
    Number(
      Object.entries(owners)
        .filter(([owner]) => filter(owner))
        .reduce((total, [, ms]) => total + ms, 0)
        .toFixed(1),
    );
  return {
    path: options.path,
    theme: options.theme,
    runs: options.runs,
    owners: Object.fromEntries(Object.entries(owners).sort(([, a], [, b]) => b - a)),
    functions: Object.fromEntries(
      Object.entries(medians(functionsPerRun))
        .sort(([, a], [, b]) => b - a)
        .slice(0, FUNCTION_ROWS),
    ),
    contentScriptMs: sum(isContent),
    pageScriptMs: sum((owner) => owner === 'page scripts'),
  };
}
