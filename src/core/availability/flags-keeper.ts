/**
 * Service worker side of the remote flags: asks for the file at most once per 3 hours and keeps the last good one. A
 * build without an address asks nothing and sets no alarm. What a new file changes is applied by the availability
 * keeper, which follows the stored file.
 */
import { browser } from 'wxt/browser';

import { flagsAddress } from './flags-address';
import { FLAGS_KEY, MAX_FLAGS_BYTES, parseFlags, type StoredFlags } from './remote-flags';

const ASK_ALARM = 'oc-remote-flags';
const PERIOD_MS = 3 * 3_600_000;
const ANSWER_LIMIT_MS = 10_000;

/** The body as text, or null when it is longer than a flags file can be. Reads no more than it has to. */
async function readShortBody(answer: Response): Promise<string | null> {
  const reader = answer.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_FLAGS_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function readStored(): Promise<StoredFlags> {
  const stored = await browser.storage.local.get<Record<string, StoredFlags | undefined>>(FLAGS_KEY);
  return { askedAt: stored[FLAGS_KEY]?.askedAt ?? 0, file: stored[FLAGS_KEY]?.file ?? null };
}

/** Asks for the file when the last request is 3 hours old, and sets the alarm for the next one. */
export async function askForFlags(address: string, isKnown: (name: string) => boolean): Promise<void> {
  const { askedAt, file } = await readStored();
  const now = Date.now();
  // A time in the future comes from a clock that was wrong then.
  const isDue = askedAt > now || now - askedAt >= PERIOD_MS;
  await browser.alarms.create(ASK_ALARM, { when: isDue ? now + PERIOD_MS : askedAt + PERIOD_MS });
  if (!isDue) return;
  // Saved before the request, so a worker that is stopped in the middle does not ask again at its next start.
  await browser.storage.local.set({ [FLAGS_KEY]: { askedAt: now, file } satisfies StoredFlags });
  const answer = await fetch(address, {
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
  });
  if (!answer.ok) return;
  const text = await readShortBody(answer);
  const next = text === null ? null : parseFlags(text, isKnown);
  if (next) await browser.storage.local.set({ [FLAGS_KEY]: { askedAt: now, file: next } satisfies StoredFlags });
}

/** Starts asking for the remote flags. `isKnown` tells the names this version has something to switch off for. */
export function startRemoteFlags(isKnown: (name: string) => boolean): void {
  const address = flagsAddress();
  if (!address) return;
  // One at a time: the start of the worker, an install and the alarm can come together.
  let asked = Promise.resolve();
  const ask = (): void => {
    // No network, a server that is down or a refused file: the last good file stays, and the alarm asks again.
    asked = asked.then(() => askForFlags(address, isKnown)).catch(() => undefined);
  };
  browser.runtime.onInstalled.addListener(ask);
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ASK_ALARM) ask();
  });
  ask();
}
