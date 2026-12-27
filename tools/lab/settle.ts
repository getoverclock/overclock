import type { Page, Request } from 'playwright';

/** The page must be still for this long, counted only while its main thread answers. */
const QUIET_MS = 1200;
/**
 * Overclock's API client starts calls 2.1 s apart and retries after at most 2.5 s, with nothing on the page or the
 * network in between. So after an API call the page must be still for longer than that.
 */
const API_QUIET_MS = 3000;
const POLL_MS = 100;
/** A tick that comes later than this means a busy main thread; the time it was busy does not count as quiet. */
const MAX_TICK_MS = 200;
export const SETTLE_LIMIT_MS = 60_000;

/** What the page itself knows. `awake` grows only while the main thread answers its timer. */
export interface PageState {
  readonly awake: number;
  /** Value of `awake` at the last change of the layout or of the element tree. */
  readonly changedAt: number;
  readonly lastChange: string;
  readonly complete: boolean;
  readonly fontsLoading: number;
  readonly mathPending: boolean;
  /** Addresses of images that the browser is still loading. A lazy image it has not started is not one of them. */
  readonly images: readonly string[];
}

/** What the lab sees from outside the page. */
export interface NetworkState {
  /** Addresses of requests without an answer. */
  readonly pending: readonly string[];
  /** Value of `awake` when an API call last started or ended, or null when the page made none. */
  readonly apiAt: number | null;
}

/** Everything that keeps the page from being settled, in words; empty when the page is settled. */
export function unsettledReasons(page: PageState, network: NetworkState): string[] {
  const reasons: string[] = [];
  if (!page.complete) reasons.push('the document is still loading');
  if (network.pending.length > 0) reasons.push(`requests without an answer: ${network.pending.join(', ')}`);
  if (page.images.length > 0) reasons.push(`images still loading: ${page.images.join(', ')}`);
  if (page.fontsLoading > 0) reasons.push(`${String(page.fontsLoading)} fonts still loading`);
  if (page.mathPending) reasons.push('MathJax is still typesetting');
  if (page.awake - page.changedAt < QUIET_MS) reasons.push(`the page still changes: ${page.lastChange}`);
  if (network.apiAt !== null && page.awake - network.apiAt < API_QUIET_MS)
    reasons.push('an Overclock API call ended a moment ago, and the next one may wait for its turn');
  return reasons;
}

interface Watch {
  awake: number;
  changedAt: number;
  lastChange: string;
}

type WatchedWindow = Window & {
  ocLabWatch?: Watch;
  MathJax?: { Hub?: { queue?: { pending?: number; running?: number; queue?: unknown[] } } };
};

/** Runs in the page, once per document. Named inner functions would need a tsx helper that the page does not have. */
function startWatch([pollMs, maxTickMs]: [number, number]): void {
  const page = window as WatchedWindow;
  if (page.ocLabWatch) return;
  const watch: Watch = { awake: 0, changedAt: 0, lastChange: 'nothing since the wait began' };
  page.ocLabWatch = watch;
  new MutationObserver((records) => {
    for (const record of records) {
      // Text-only changes (a ticking timer) do not count.
      const node = [...record.addedNodes, ...record.removedNodes].find((item) => item instanceof Element);
      if (!(node instanceof Element)) continue;
      watch.changedAt = watch.awake;
      watch.lastChange = `${node.isConnected ? 'added' : 'removed'} ${node.tagName.toLowerCase()}#${node.id}.${[...node.classList].join('.')}`;
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { sources?: { node: Node | null }[] })[]) {
      const moved = (entry.sources ?? []).map(({ node }) => (node instanceof Element ? node : node?.parentElement));
      const native = moved.find((node) => node && !node.closest('.countdown'));
      if (!native) continue;
      watch.changedAt = watch.awake;
      watch.lastChange = `moved ${native.tagName.toLowerCase()}#${native.id}.${[...native.classList].join('.')}`;
    }
  }).observe({ type: 'layout-shift' });
  let last = performance.now();
  let height = -1;
  setInterval(() => {
    const now = performance.now();
    watch.awake += Math.min(now - last, maxTickMs);
    last = now;
    const current = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    if (current === height) return;
    watch.lastChange = `page height ${String(height)} to ${String(current)}`;
    watch.changedAt = watch.awake;
    height = current;
  }, pollMs);
}

/** Runs in the page. */
function readState(): PageState {
  const page = window as WatchedWindow;
  const watch = page.ocLabWatch ?? { awake: 0, changedAt: 0, lastChange: 'a new document' };
  const math = page.MathJax?.Hub?.queue;
  return {
    ...watch,
    complete: document.readyState === 'complete',
    fontsLoading: [...document.fonts].filter((font) => font.status === 'loading').length,
    mathPending: !!math && ((math.pending ?? 0) > 0 || (math.running ?? 0) > 0 || (math.queue?.length ?? 0) > 0),
    images: [...document.images]
      .filter((image) => !image.complete && image.loading !== 'lazy')
      .map((image) => image.currentSrc || image.src),
  };
}

export interface Settler {
  /** Resolves when the page is settled, or throws with everything that did not settle. */
  settle(limitMs?: number): Promise<void>;
}

const settlers = new WeakMap<Page, Settler>();

/** Watches the page's requests. Call it before the page navigates; later calls return the same watch. */
export function watchPage(page: Page): Settler {
  const existing = settlers.get(page);
  if (existing) return existing;
  const pending = new Map<Request, string>();
  let apiEvents = 0;
  const isApi = (request: Request): boolean => new URL(request.url()).pathname.startsWith('/api/');
  page.on('request', (request) => {
    pending.set(request, request.url());
    if (isApi(request)) apiEvents++;
  });
  const answered = (request: Request): void => {
    pending.delete(request);
    if (isApi(request)) apiEvents++;
  };
  page.on('requestfinished', answered);
  page.on('requestfailed', answered);
  // Code that gets an error answer often leaves its body unread, and then the browser never calls the request finished.
  page.on('response', (response) => {
    if (response.status() >= 400) answered(response.request());
  });
  let countedEvents = 0;
  let apiAt: number | null = null;
  const settler: Settler = {
    async settle(limitMs = SETTLE_LIMIT_MS) {
      const started = Date.now();
      await page.evaluate(startWatch, [POLL_MS, MAX_TICK_MS] satisfies Parameters<typeof startWatch>[0]);
      for (;;) {
        const state = await page.evaluate(readState);
        if (apiEvents !== countedEvents) apiAt = state.awake;
        countedEvents = apiEvents;
        // A step that opened another document starts its clock at zero again.
        if (apiAt !== null && apiAt > state.awake) apiAt = state.awake;
        const reasons = unsettledReasons(state, { pending: [...pending.values()], apiAt });
        if (reasons.length === 0) return;
        if (Date.now() - started > limitMs)
          throw new Error(`${page.url()} did not settle in ${String(limitMs / 1000)} s: ${reasons.join('; ')}`);
        await page.waitForTimeout(POLL_MS);
      }
    },
  };
  settlers.set(page, settler);
  return settler;
}

/**
 * Loads the images that the browser would load only near the viewport, and waits until every image can be drawn. A
 * full-page capture shows them all, so without this the capture itself starts their load.
 */
export async function settleImages(page: Page): Promise<void> {
  const late = await page.evaluate(() => {
    const lazy = [...document.images].filter((image) => image.loading === 'lazy');
    for (const image of lazy) image.loading = 'eager';
    return lazy.filter((image) => !image.complete).length;
  });
  if (late > 0) await watchPage(page).settle();
  await page.evaluate(() =>
    Promise.all(
      [...document.images]
        .filter((image) => image.complete && image.naturalWidth > 0)
        // A picture that cannot be decoded is drawn as broken on every load.
        .map((image) => image.decode().catch(() => undefined)),
    ).then(() => undefined),
  );
}
