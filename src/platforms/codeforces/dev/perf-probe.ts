/**
 * Development builds only: records what Overclock costs on a page, so a browser script can read it with the
 * `oc-dev-perf` message. It counts the content script's own timers, observer callbacks, storage reads and API
 * calls by wrapping them in this script's isolated world, which the page's scripts never see.
 */
import { browser } from 'wxt/browser';

import { contrastGuardCost } from '@/themes/contrast-guard';

interface StorageRead {
  readonly area: string;
  readonly keys: string;
  readonly bytes: number;
  readonly ms: number;
  readonly at: number;
}

interface CallbackCount {
  calls: number;
  ms: number;
}

// Set in startPerfProbe, so production builds, which never call it, keep nothing of this module.
let scriptStart = 0;
let nativeObserverClass: typeof MutationObserver;
let nativeSetTimeout: typeof setTimeout;
const storageReads: StorageRead[] = [];
const fetches: { url: string; at: number; ms: number }[] = [];
const callbacks = new Map<string, CallbackCount>();
const longFrames: { at: number; ms: number; blockingMs: number; overclockMs: number; scripts: string[] }[] = [];
const shifts: { at: number; value: number; sources: string[] }[] = [];
let lastOverclockMutation = 0;

function describe(node: Node | null | undefined): string {
  if (!node) return '?';
  const element = node instanceof Element ? node : node.parentElement;
  if (!element) return node.nodeName;
  const id = element.id ? `#${element.id}` : '';
  const classes = [...element.classList]
    .slice(0, 2)
    .map((name) => `.${name}`)
    .join('');
  return `${element.tagName.toLowerCase()}${id}${classes}`;
}

function labelOf(callback: unknown): string {
  return typeof callback === 'function' ? callback.toString().replace(/\s+/g, ' ').slice(0, 90) : String(callback);
}

function counted<F extends (...args: never[]) => unknown>(kind: string, callback: F): F {
  const label = `${kind}: ${labelOf(callback)}`;
  return ((...args: Parameters<F>) => {
    const begin = performance.now();
    try {
      return callback(...args);
    } finally {
      const count = callbacks.get(label) ?? { calls: 0, ms: 0 };
      count.calls++;
      count.ms += performance.now() - begin;
      callbacks.set(label, count);
    }
  }) as F;
}

function wrapStorageArea(area: 'local' | 'sync'): void {
  const storage = browser.storage[area];
  const get = storage.get.bind(storage) as (keys?: unknown) => Promise<Record<string, unknown>>;
  (storage as unknown as { get: unknown }).get = async (keys?: unknown) => {
    const begin = performance.now();
    const result = await get(keys);
    storageReads.push({
      area,
      keys: keys === null || keys === undefined ? '(all)' : JSON.stringify(keys).slice(0, 80),
      bytes: JSON.stringify(result).length,
      ms: Math.round(performance.now() - begin),
      at: Math.round(begin),
    });
    return result;
  };
}

function wrapGlobals(): void {
  const setTimeoutNative = window.setTimeout.bind(window);
  const setIntervalNative = window.setInterval.bind(window);
  const rafNative = window.requestAnimationFrame.bind(window);
  const ricNative = window.requestIdleCallback.bind(window);
  const fetchNative = window.fetch.bind(window);
  const observerClass = window.MutationObserver;
  window.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) =>
    setTimeoutNative(
      typeof handler === 'function' ? counted('timeout', handler as () => void) : handler,
      ms,
      ...rest,
    )) as typeof window.setTimeout;
  window.setInterval = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) =>
    setIntervalNative(
      typeof handler === 'function' ? counted(`interval ${String(ms)}ms`, handler as () => void) : handler,
      ms,
      ...rest,
    )) as typeof window.setInterval;
  window.requestAnimationFrame = (callback) => rafNative(counted('frame', callback));
  window.requestIdleCallback = (callback, options) => ricNative(counted('idle', callback), options);
  window.MutationObserver = class extends observerClass {
    constructor(callback: MutationCallback) {
      super(counted('observer', callback));
    }
  };
  window.fetch = async (input, init) => {
    const begin = performance.now();
    try {
      return await fetchNative(input, init);
    } finally {
      fetches.push({
        url: (input instanceof Request ? input.url : input.toString()).slice(0, 120),
        at: Math.round(begin),
        ms: Math.round(performance.now() - begin),
      });
    }
  };
}

function observeTimeline(): void {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      blockingDuration: number;
      scripts: { sourceURL: string; duration: number; invoker: string }[];
    })[]) {
      const own = entry.scripts.filter((script) => script.sourceURL.startsWith('chrome-extension://'));
      longFrames.push({
        at: Math.round(entry.startTime),
        ms: Math.round(entry.duration),
        blockingMs: Math.round(entry.blockingDuration),
        overclockMs: Math.round(own.reduce((sum, script) => sum + script.duration, 0)),
        scripts: entry.scripts
          .filter((script) => script.duration > 5)
          .map(
            (script) => `${script.sourceURL.split('/').pop() ?? ''} ${script.invoker} ${Math.round(script.duration)}ms`,
          ),
      });
    }
  }).observe({ type: 'long-animation-frame', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources: { node?: Node }[];
    })[]) {
      if (entry.hadRecentInput) continue;
      shifts.push({
        at: Math.round(entry.startTime),
        value: Number(entry.value.toFixed(4)),
        sources: entry.sources.map((source) => describe(source.node)),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

const isOverclockNode = (node: Node): boolean => {
  const element = node instanceof Element ? node : node.parentElement;
  return !!element?.closest('[class*="oc-"], .oc');
};

function watchOverclockMutations(): void {
  new nativeObserverClass((records) => {
    for (const record of records) {
      if (isOverclockNode(record.target) || [...record.addedNodes].some(isOverclockNode)) {
        lastOverclockMutation = performance.now();
        return;
      }
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
}

/** Starts recording. Call first thing in the content script, before any feature starts. */
export function startPerfProbe(): void {
  scriptStart = performance.now();
  nativeObserverClass = window.MutationObserver;
  nativeSetTimeout = window.setTimeout.bind(window) as typeof setTimeout;
  wrapStorageArea('local');
  wrapStorageArea('sync');
  observeTimeline();
  watchOverclockMutations();
  wrapGlobals();
}

/** Everything recorded since the script started. */
export function perfReport(): Record<string, unknown> {
  const features = performance
    .getEntriesByType('measure')
    .filter((entry) => entry.name.startsWith('oc:'))
    .map((entry) => ({
      name: entry.name.slice(3),
      syncMs: Number(((entry as PerformanceMeasure).detail as { syncMs: number }).syncMs.toFixed(2)),
      doneAt: Math.round(entry.startTime + entry.duration),
      totalMs: Math.round(entry.duration),
    }));
  const paint = performance.getEntriesByName('first-contentful-paint')[0];
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  return {
    url: location.pathname,
    theme: [...document.documentElement.classList].filter((name) => name.startsWith('oc-')).join(' '),
    scriptStart: Math.round(scriptStart),
    firstContentfulPaint: paint ? Math.round(paint.startTime) : null,
    domContentLoaded: navigation ? Math.round(navigation.domContentLoadedEventEnd) : null,
    load: navigation ? Math.round(navigation.loadEventEnd) : null,
    lastOverclockMutation: Math.round(lastOverclockMutation),
    features,
    longFrames,
    layoutShifts: shifts,
    cumulativeShift: Number(shifts.reduce((sum, shift) => sum + shift.value, 0).toFixed(4)),
    storageReads,
    fetches,
    extensionFiles: resources
      .filter((entry) => entry.name.startsWith('chrome-extension://'))
      .map((entry) => ({ file: entry.name.split('/').slice(3).join('/'), at: Math.round(entry.startTime) })),
    callbacks: Object.fromEntries(callbacks),
    contrastGuard: { ...contrastGuardCost, ms: Number(contrastGuardCost.ms.toFixed(1)) },
  };
}

/**
 * Counts the content script's timer and observer callbacks, and DOM writes anywhere in the page, over `ms`
 * milliseconds. Meant for an idle page: nothing should run.
 */
export async function measureIdle(ms: number): Promise<Record<string, unknown>> {
  callbacks.clear();
  const writes = new Map<string, number>();
  const observer = new nativeObserverClass((records) => {
    for (const record of records) {
      const key = `${record.type} ${describe(record.target)}`;
      writes.set(key, (writes.get(key) ?? 0) + 1);
    }
  });
  observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
  const readsBefore = storageReads.length;
  const fetchesBefore = fetches.length;
  const guardBefore = { ...contrastGuardCost };
  await new Promise((resolve) => nativeSetTimeout(resolve, ms));
  observer.disconnect();
  const own = [...callbacks];
  return {
    ms,
    callbacks: Object.fromEntries(own),
    callbackCount: own.reduce((sum, [, count]) => sum + count.calls, 0),
    domWrites: Object.fromEntries(writes),
    domWriteCount: [...writes.values()].reduce((sum, count) => sum + count, 0),
    storageReads: storageReads.slice(readsBefore),
    fetches: fetches.slice(fetchesBefore),
    contrastGuard: {
      ms: Number((contrastGuardCost.ms - guardBefore.ms).toFixed(1)),
      wakes: contrastGuardCost.wakes - guardBefore.wakes,
      observerCalls: contrastGuardCost.observerCalls - guardBefore.observerCalls,
    },
  };
}
