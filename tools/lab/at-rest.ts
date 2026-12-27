import type { CDPSession, Page } from 'playwright';

/** What a page does while nobody touches it. Counts, so a slow machine changes nothing. */
export interface RestCounts {
  /** Changes of the document, also those that Codeforces' own scripts make. */
  readonly mutations: number;
  readonly timers: number;
  readonly animationFrames: number;
  readonly styleRuns: number;
  readonly layoutRuns: number;
  /** Calls of functions in the scripts of the extension. */
  readonly ownCalls: number;
}

/**
 * The most that a page at rest may do in 10 seconds. Codeforces' own scripts fire about 200 timers in that time, and a
 * turning spinner makes up to 60 style runs a second. A listener that answers its own change does thousands or hangs.
 */
export const REST_LIMITS: RestCounts = {
  mutations: 60,
  timers: 500,
  animationFrames: 60,
  styleRuns: 700,
  layoutRuns: 60,
  ownCalls: 5000,
};

const SETTLE_MS = 3000;

interface TraceEvent {
  readonly name: string;
  readonly args?: { readonly data?: { readonly frame?: string } };
}

async function withinMs<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The page does not come to rest: its scripts never let it answer'));
    }, ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function readMetrics(session: CDPSession): Promise<Map<string, number>> {
  const { metrics } = await session.send('Performance.getMetrics');
  return new Map(metrics.map(({ name, value }) => [name, value]));
}

/** Counts what `page` does in `seconds` without a touch, after it had time to settle. Rejects when it hangs. */
export async function countAtRest(page: Page, seconds = 10): Promise<RestCounts> {
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  const session = await page.context().newCDPSession(page);
  const events: TraceEvent[] = [];
  session.on('Tracing.dataCollected', ({ value }) => events.push(...(value as unknown as TraceEvent[])));

  const start = async (): Promise<Map<string, number>> => {
    await page.evaluate(() => {
      const counted = { mutations: 0 };
      new MutationObserver((records) => {
        counted.mutations += records.length;
      }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      Object.assign(globalThis, { labAtRest: counted });
    });
    await session.send('Performance.enable');
    await session.send('Profiler.enable');
    await session.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
    await session.send('Tracing.start', {
      transferMode: 'ReportEvents',
      traceConfig: { includedCategories: ['devtools.timeline'] },
    });
    return readMetrics(session);
  };
  const before = await withinMs(start(), 15_000);
  const startedAt = Date.now();
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));

  const end = async (): Promise<RestCounts> => {
    const after = await readMetrics(session);
    // On a busy computer a count runs longer than asked, for one page more than for the other.
    const shareOfAskedTime = (): number => Math.min(1, (seconds * 1000) / (Date.now() - startedAt));
    const traced = shareOfAskedTime();
    const isComplete = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve));
    await session.send('Tracing.end');
    await isComplete;
    const { result } = await session.send('Profiler.takePreciseCoverage');
    const covered = shareOfAskedTime();
    const { frameTree } = await session.send('Page.getFrameTree');
    const mutations = await page.evaluate(
      () => (globalThis as unknown as { labAtRest: { mutations: number } }).labAtRest.mutations,
    );
    const observed = shareOfAskedTime();
    const added = (name: string): number => (after.get(name) ?? 0) - (before.get(name) ?? 0);
    const happened = (name: string): number =>
      events.filter((event) => event.name === name && event.args?.data?.frame === frameTree.frame.id).length;
    const ownCalls = result
      .filter(({ url }) => url.startsWith('chrome-extension:'))
      .flatMap(({ functions }) => functions)
      .reduce((sum, { ranges }) => sum + (ranges[0]?.count ?? 0), 0);
    return {
      mutations: Math.round(mutations * observed),
      timers: Math.round(happened('TimerFire') * traced),
      animationFrames: Math.round(happened('FireAnimationFrame') * traced),
      styleRuns: Math.round(added('RecalcStyleCount') * traced),
      layoutRuns: Math.round(added('LayoutCount') * traced),
      ownCalls: Math.round(ownCalls * covered),
    };
  };
  const counts = await withinMs(end(), 20_000);
  await session.detach();
  return counts;
}

/**
 * The counts of 10 seconds that are over the limits, in words; empty for a page at rest. `native` is what the same page
 * does without Overclock, such as the countdowns of Codeforces, and does not count.
 */
export function whatNeverRests(counts: RestCounts, native?: RestCounts): string[] {
  return (Object.keys(REST_LIMITS) as (keyof RestCounts)[])
    .filter((name) => counts[name] - (native?.[name] ?? 0) > REST_LIMITS[name])
    .map(
      (name) =>
        `${name}: ${String(counts[name])}, ${String(native?.[name] ?? 0)} without Overclock, at most ${String(REST_LIMITS[name])} more`,
    );
}
