import { logError } from '@/core/features/error-log';

import { EARLY_PARTS, type SkinAdapter } from './adapter';

/** Work done by the skin adapter scheduler since it started on this page. */
export interface SkinAdapterStats {
  /** Observer callbacks handled. */
  batches: number;
  /** Added elements tested against the union selector. */
  nodesSeen: number;
  /** Added elements that matched the union selector or contain a match. */
  unionHits: number;
  /** Time spent finding elements to adapt, in milliseconds. */
  matchMs: number;
  /** Per adapter: elements adapted and time spent inside `adapt`. */
  adapters: Record<string, { elements: number; ms: number }>;
}

interface AdapterState {
  readonly adapter: SkinAdapter;
  readonly stats: { elements: number; ms: number };
  /** Elements adapted in the current activation. */
  adapted: WeakSet<Element>;
  /** Adapted elements to revert when the adapter's look ends. Filled only for adapters with `revert` that follow a look. */
  readonly revertible: Set<WeakRef<HTMLElement>>;
}

const STATS_MIRROR_DELAY_MS = 500;

let currentStats: SkinAdapterStats = createStats([]);

/** A copy of the current scheduler measurements. */
export function getSkinAdapterStats(): SkinAdapterStats {
  const adapters: SkinAdapterStats['adapters'] = {};
  for (const [name, stats] of Object.entries(currentStats.adapters)) adapters[name] = { ...stats };
  return { ...currentStats, adapters };
}

const DROPDOWN_PARTS = new Set(['select', 'optgroup', 'option']);

/**
 * Runs every adapter that matches the page on the elements already parsed, then on every element added later, with
 * one MutationObserver for the life of the page. Each element is adapted at most once per adapter per activation.
 * Adapters that follow a look watch `<html>`: they revert when their look ends and adapt again when it comes
 * back. Starts at `document_start`. Returns a function that stops the scheduler.
 */
export function startSkinAdapters(adapters: readonly SkinAdapter[], root: Document = document): () => void {
  if (window.top !== window) return () => undefined;
  const url = new URL(root.URL);
  const html = root.documentElement;
  const states: AdapterState[] = [];
  for (const adapter of adapters) {
    if (adapterMatchesPage(adapter, url)) {
      states.push({ adapter, stats: { elements: 0, ms: 0 }, adapted: new WeakSet(), revertible: new Set() });
    }
  }
  const stats = createStats(states);
  currentStats = stats;

  let skinned = html.hasAttribute('data-oc-ds');
  let restyled = html.classList.contains('oc-skin');
  let parsed = root.readyState !== 'loading';
  let active: AdapterState[] = [];
  let union = '';
  let mirrorTimer: ReturnType<typeof setTimeout> | undefined;

  const isLookOn = (state: AdapterState): boolean =>
    state.adapter.looks === 'all' || (state.adapter.looks === 'restyled' ? restyled : skinned);

  const isActive = (state: AdapterState): boolean => isLookOn(state) && (parsed || state.adapter.when !== 'parsed');

  const refreshActive = (): void => {
    active = states.filter(isActive);
    union = active.map((state) => state.adapter.selector).join(',');
  };

  const mirrorStats = (): void => {
    if (!import.meta.env.DEV || mirrorTimer !== undefined) return;
    mirrorTimer = setTimeout(() => {
      mirrorTimer = undefined;
      html.dataset.ocAdapters = JSON.stringify(getSkinAdapterStats());
    }, STATS_MIRROR_DELAY_MS);
  };

  /**
   * Adapts `element`, and its descendants unless `withDescendants` is false, for the adapters in `within`, whose
   * selectors joined make `selector`.
   */
  const adaptSubtree = (
    element: Element,
    within: readonly AdapterState[],
    selector: string,
    withDescendants = true,
  ): void => {
    const started = performance.now();
    const work: [AdapterState, HTMLElement][] = [];
    const candidates = withDescendants ? [...element.querySelectorAll<HTMLElement>(selector)] : [];
    if (element.matches(selector)) candidates.unshift(element as HTMLElement);
    for (const candidate of candidates) {
      for (const state of within) {
        if (!state.adapted.has(candidate) && candidate.matches(state.adapter.selector)) work.push([state, candidate]);
      }
    }
    stats.matchMs += performance.now() - started;
    for (const [state, candidate] of work) runAdapt(state, candidate);
  };

  const scanDocument = (within: readonly AdapterState[]): void => {
    if (within.length === 0) return;
    adaptSubtree(html, within, within.map((state) => state.adapter.selector).join(','));
    mirrorStats();
  };

  const handleRecords = (allRecords: readonly MutationRecord[]): void => {
    stats.batches++;
    // The /ratings organization dropdown parses 22,000 options, each a record; no adapter targets a dropdown item.
    const records = allRecords.filter((record) => !DROPDOWN_PARTS.has((record.target as Element).localName));
    if (records.some((record) => record.type === 'attributes')) updateLook();
    const added = new Set<Node>();
    for (const record of records) for (const node of record.addedNodes) added.add(node);
    for (const record of records) {
      if (union === '') break;
      for (const node of record.addedNodes) {
        if (!(node instanceof Element) || !node.isConnected) continue;
        const started = performance.now();
        stats.nodesSeen++;
        // The parser reports every child it inserts as added too, so its subtree needs no second scan here.
        const childrenReported = node.firstElementChild !== null && added.has(node.firstElementChild);
        const hit = node.matches(union) || (!childrenReported && node.querySelector(union) !== null);
        stats.matchMs += performance.now() - started;
        if (!hit) continue;
        stats.unionHits++;
        adaptSubtree(node, active, union, !childrenReported);
      }
    }
    mirrorStats();
  };

  const updateLook = (): void => {
    const nextSkinned = html.hasAttribute('data-oc-ds');
    const nextRestyled = html.classList.contains('oc-skin');
    if (nextSkinned === skinned && nextRestyled === restyled) return;
    const wasOn = new Set(states.filter(isLookOn));
    skinned = nextSkinned;
    restyled = nextRestyled;
    for (const state of states) if (wasOn.has(state) && !isLookOn(state)) deactivate(state);
    refreshActive();
    scanDocument(states.filter((state) => !wasOn.has(state) && isActive(state)));
  };

  const earlyDone = new WeakSet<Element>();
  const adaptEarlyParts = (): void => {
    for (const part of root.querySelectorAll(EARLY_PARTS)) {
      if (earlyDone.has(part)) continue;
      // The parser writes a node after an element only once the element is closed. An adapter may add one before that.
      let next = part.nextSibling;
      while (next instanceof Element && [...next.classList].some((name) => name.startsWith('oc-')))
        next = next.nextSibling;
      if (!next) continue;
      earlyDone.add(part);
      const within = states.filter((state) => state.adapter.when === 'parsed' && isLookOn(state));
      if (within.length) adaptSubtree(part, within, within.map((state) => state.adapter.selector).join(','));
    }
  };

  // Records queued while our own callback runs come only from adapters, so they are dropped to rule out loops.
  const observer = new MutationObserver((records) => {
    handleRecords(records);
    if (!parsed) adaptEarlyParts();
    observer.takeRecords();
  });

  const onParsed = (): void => {
    const pending = observer.takeRecords();
    if (pending.length > 0) handleRecords(pending);
    parsed = true;
    refreshActive();
    scanDocument(states.filter((state) => state.adapter.when === 'parsed' && isActive(state)));
    observer.takeRecords();
  };

  refreshActive();
  scanDocument(active);
  observer.observe(root, { childList: true, subtree: true });
  // A separate target, because a second observe() call on the same node would replace the childList options.
  observer.observe(html, { attributes: true, attributeFilter: ['class', 'data-oc-ds'] });
  if (!parsed) root.addEventListener('DOMContentLoaded', onParsed, { once: true });

  return () => {
    observer.disconnect();
    root.removeEventListener('DOMContentLoaded', onParsed);
    if (mirrorTimer !== undefined) clearTimeout(mirrorTimer);
  };
}

function runAdapt(state: AdapterState, element: HTMLElement): void {
  const { adapter } = state;
  state.adapted.add(element);
  const started = performance.now();
  try {
    adapter.adapt(element);
    state.stats.elements++;
    if (adapter.looks !== 'all' && adapter.revert) state.revertible.add(new WeakRef(element));
  } catch (error) {
    logAdapterError(adapter.name, error);
  }
  state.stats.ms += performance.now() - started;
}

function deactivate(state: AdapterState): void {
  const { adapter } = state;
  for (const ref of state.revertible) {
    const element = ref.deref();
    if (!element?.isConnected) continue;
    try {
      adapter.revert?.(element);
    } catch (error) {
      logAdapterError(adapter.name, error);
    }
  }
  state.revertible.clear();
  state.adapted = new WeakSet();
}

function adapterMatchesPage(adapter: SkinAdapter, url: URL): boolean {
  try {
    return adapter.matches?.(url) ?? true;
  } catch (error) {
    logAdapterError(adapter.name, error);
    return false;
  }
}

function createStats(states: readonly AdapterState[]): SkinAdapterStats {
  const adapters: SkinAdapterStats['adapters'] = {};
  for (const state of states) adapters[state.adapter.name] = state.stats;
  return { batches: 0, nodesSeen: 0, unionHits: 0, matchMs: 0, adapters };
}

function logAdapterError(name: string, error: unknown): void {
  logError(`adapter ${name}`, error);
}
