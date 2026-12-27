import { el } from '@/core/dom/create-element';

import { timeUntil } from './contest-facts';

interface CountdownOptions {
  /** The words for the time left; those of {@link timeUntil} when left out. */
  readonly words?: (milliseconds: number) => string;
}

interface Running extends CountdownOptions {
  readonly until: number;
  readonly onZero: () => void;
}

const running = new Map<HTMLElement, Running>();
let timer: ReturnType<typeof setInterval> | undefined;
let following = false;

function tick(): void {
  const now = Date.now();
  for (const [node, entry] of running) {
    const { until, onZero, words = timeUntil } = entry;
    if (!node.isConnected) running.delete(node);
    else if (until <= now) {
      running.delete(node);
      onZero();
    } else {
      const text = words(until - now);
      if (node.textContent !== text) node.textContent = text;
    }
  }
  if (!running.size) stop();
}

function stop(): void {
  clearInterval(timer);
  timer = undefined;
}

/** One timer for every countdown; it rests while the tab is hidden. */
function runOrPause(): void {
  stop();
  if (document.hidden) return;
  tick();
  if (running.size) timer = setInterval(tick, 1000);
}

/**
 * Every time left on the page: it counts down once {@link startCountdowns} runs, all in one tick, and calls `onZero`
 * once, so nothing rests at zero.
 */
export function countdown(
  until: number,
  onZero: () => void,
  attributes: Readonly<Record<string, string>> = {},
  options: CountdownOptions = {},
): HTMLElement {
  const words = (options.words ?? timeUntil)(until - Date.now());
  const node = el('span', { ...attributes, 'data-until': until }, words);
  running.set(node, { until, onZero, ...options });
  return node;
}

/** Starts the countdowns that are in the page now. */
export function startCountdowns(): void {
  if (!following) {
    following = true;
    document.addEventListener('visibilitychange', runOrPause);
  }
  runOrPause();
}
