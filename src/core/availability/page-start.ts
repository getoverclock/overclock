/**
 * Decides at `document_start` whether Overclock runs on this page, and which parts of it. Extension storage answers
 * after the first frame may be drawn, so a copy of the answer lives in the site's own `localStorage`. The service
 * worker writes the copy into every open tab when it changes, and each page load checks it against extension storage.
 */
import { browser } from 'wxt/browser';

import { type Availability, AVAILABILITY_KEYS, availabilityFrom } from './availability';
import { flagsAddress } from './flags-address';
import { ALL_FLAG } from './remote-flags';

/** `1`, or the time in milliseconds at which the pause ends. No entry means Overclock runs. */
const PAUSED_COPY_KEY = 'oc-paused';
/** The names of the remote flags that apply, with a space between them. */
const FLAGS_COPY_KEY = 'oc-flags';

/** The entries of the copy, each with its key: a value, or null for no entry. */
export type PageCopy = readonly (readonly [key: string, value: string | null])[];

/** What the copy must hold for `availability`. */
export function pageCopyOf({ pause, isStopped, off }: Availability): PageCopy {
  // A stop by a remote flag has no end of its own, so it wins over the end of a pause.
  const end = off.has(ALL_FLAG) ? null : pause?.until;
  return [
    [PAUSED_COPY_KEY, isStopped ? String(end ?? 1) : null],
    [FLAGS_COPY_KEY, [...off].join(' ') || null],
  ];
}

/** Writes the copy on the page it runs in. The service worker sends this function to tabs, so it uses nothing else. */
export function writePageCopy(copy: PageCopy): void {
  try {
    for (const [key, value] of copy) {
      if (value === null) localStorage.removeItem(key);
      else if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    }
  } catch {
    // The site may block storage; each page then waits for extension storage.
  }
}

/** Whether the copy says that Overclock is stopped. Null when the page cannot read its storage. */
export function isStoppedOnPage(now = Date.now()): boolean | null {
  try {
    const copy = localStorage.getItem(PAUSED_COPY_KEY);
    return copy === '1' || Number(copy) > now;
  } catch {
    return null;
  }
}

/** The remote flags of the copy, for what must be decided before the first frame. */
export function flagsOnPage(): ReadonlySet<string> {
  if (!flagsAddress()) return new Set();
  try {
    return new Set(localStorage.getItem(FLAGS_COPY_KEY)?.split(' '));
  } catch {
    return new Set();
  }
}

/**
 * Runs `start` unless Overclock is stopped, and then nothing: no mark, no listener. Extension storage has the last
 * word. When it switches off what the copy did not, that happened while no Codeforces tab was open, and only a
 * reload takes it off this page again. The reload comes in the first milliseconds, before the person can have done
 * anything here.
 */
export async function startUnlessPaused(start: () => Promise<void>): Promise<void> {
  const stoppedOnPage = isStoppedOnPage();
  const flagged = flagsOnPage();
  const run = (): void => {
    void start();
    // Back and Forward can show a page as it was before the pause, without a load.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && isStoppedOnPage()) location.reload();
    });
  };
  if (stoppedOnPage === false) run();
  const availability = await browser.storage.local
    .get<Record<string, unknown>>(AVAILABILITY_KEYS)
    .then((stored) => availabilityFrom(stored))
    // Without an answer the copy decides.
    .catch(() => null);
  const isStopped = availability?.isStopped ?? stoppedOnPage === true;
  if (import.meta.env.DEV && isStopped) performance.mark('oc:paused');
  if (!isStopped && stoppedOnPage !== false) run();
  if (!availability) return;
  writePageCopy(pageCopyOf(availability));
  if (stoppedOnPage !== false || navigator.userActivation.hasBeenActive) return;
  const kept = flagsOnPage();
  const lateFlags = [...availability.off].filter((name) => !flagged.has(name));
  // A page that cannot keep the copy would reload for ever.
  if (isStopped ? isStoppedOnPage() : lateFlags.some((name) => kept.has(name))) location.reload();
}
