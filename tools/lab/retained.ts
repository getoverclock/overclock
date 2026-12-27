import type { CDPSession } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';
import { parseInteractionStep, runInteractionStep } from './interact';

/** What the tab holds after a garbage collection: the page, its scripts and the content script together. */
export interface Held {
  readonly round: number;
  readonly heapMb: number;
  readonly nodes: number;
  readonly listeners: number;
}

export interface RetainedReport {
  readonly build: string;
  readonly held: readonly Held[];
  /** Added per round in the second half of the rounds, when every cache that fills once is full. */
  readonly perRound: { readonly heapKb: number; readonly nodes: number; readonly listeners: number };
  readonly faults: readonly string[];
}

/** A surface may keep a node or two for the next opening, but not one more for every round. */
const MAX_NODES_PER_ROUND = 1;
const MAX_LISTENERS_PER_ROUND = 0.5;
const MAX_HEAP_KB_PER_ROUND = 40;
const AFTER_STEP_MS = 60;
const AFTER_ROUND_MS = 250;
/** Closed surfaces leave in idle time or after their motion. */
const BEFORE_READ_MS = 1500;

async function readHeld(session: CDPSession, round: number): Promise<Held> {
  // Two passes: the first one frees wrappers that hold DOM nodes, the second one the nodes.
  await session.send('HeapProfiler.collectGarbage');
  await session.send('HeapProfiler.collectGarbage');
  const { nodes, jsEventListeners } = await session.send('Memory.getDOMCounters');
  const { usedSize } = await session.send('Runtime.getHeapUsage');
  return { round, heapMb: Math.round(usedSize / 1e4) / 100, nodes, listeners: jsEventListeners };
}

/** Growth between the middle and the last reading, and the limits it breaks. */
export function growthPerRound(held: readonly Held[]): Pick<RetainedReport, 'perRound' | 'faults'> {
  const middle = held[1];
  const last = held[2];
  if (!middle || !last || last.round <= middle.round)
    throw new Error('needs readings after 1, the middle and all rounds');
  const each = (now: number, before: number): number =>
    Math.round(((now - before) / (last.round - middle.round)) * 100) / 100;
  const perRound = {
    heapKb: each(last.heapMb * 1000, middle.heapMb * 1000),
    nodes: each(last.nodes, middle.nodes),
    listeners: each(last.listeners, middle.listeners),
  };
  const faults = [
    ...(perRound.nodes > MAX_NODES_PER_ROUND ? [`${String(perRound.nodes)} DOM nodes kept per round`] : []),
    ...(perRound.listeners > MAX_LISTENERS_PER_ROUND ? [`${String(perRound.listeners)} listeners kept per round`] : []),
    ...(perRound.heapKb > MAX_HEAP_KB_PER_ROUND ? [`${String(perRound.heapKb)} kB of heap kept per round`] : []),
  ];
  return { perRound, faults };
}

/** Runs the steps `rounds` times on one page with real input and reads what the tab still holds afterwards. */
export async function measureRetained(options: {
  launch: LaunchOptions;
  builds: readonly string[];
  path: string;
  theme: string;
  rounds: number;
  steps: readonly string[];
}): Promise<{ ok: boolean; reports: RetainedReport[] }> {
  if (options.rounds < 4) throw new Error('--rounds needs 4 or more: the growth is read over their second half');
  const steps = options.steps.map(parseInteractionStep);
  if (steps.length === 0) throw new Error('needs at least one --do step');
  await ensureMirror();
  const reports: RetainedReport[] = [];
  for (const build of options.builds) {
    const lab = await launchLab({ ...options.launch, build });
    try {
      const { page } = await openLabPage(lab.context, options.path, options.theme);
      const session = await lab.context.newCDPSession(page);
      const held: Held[] = [];
      const reads = [1, Math.ceil(options.rounds / 2), options.rounds];
      for (let round = 1; round <= options.rounds; round++) {
        for (const step of steps) {
          await runInteractionStep(page, step);
          await page.waitForTimeout(AFTER_STEP_MS);
        }
        await page.waitForTimeout(AFTER_ROUND_MS);
        if (!reads.includes(round)) continue;
        await page.waitForTimeout(BEFORE_READ_MS);
        held.push(await readHeld(session, round));
      }
      reports.push({ build, held, ...growthPerRound(held) });
    } finally {
      await lab.close();
    }
  }
  return { ok: reports.every(({ faults }) => faults.length === 0), reports };
}
