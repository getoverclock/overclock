import { browser } from 'wxt/browser';

import { flagsAddress } from './flags-address';
import { type Pause, PAUSE_KEY, pauseAt } from './pause';
import { ALL_FLAG, FLAGS_KEY, NOTHING_OFF, type SwitchedOff, switchedOffIn } from './remote-flags';

/** The keys of `storage.local` that decide what of Overclock runs. */
export const AVAILABILITY_KEYS = [PAUSE_KEY, FLAGS_KEY];

/** What of Overclock runs in this browser now. */
export interface Availability extends SwitchedOff {
  /** Set by the person. */
  readonly pause: Pause | null;
  /** Nothing runs, by a pause or by a remote flag. */
  readonly isStopped: boolean;
}

/** Reads the values of {@link AVAILABILITY_KEYS}. A build without a flags address has no flags, whatever is stored. */
export function availabilityFrom(stored: Record<string, unknown>, now = Date.now()): Availability {
  const pause = pauseAt(stored[PAUSE_KEY], now);
  const switchedOff = flagsAddress()
    ? switchedOffIn(stored[FLAGS_KEY], browser.runtime.getManifest().version)
    : NOTHING_OFF;
  return { ...switchedOff, pause, isStopped: pause !== null || switchedOff.off.has(ALL_FLAG) };
}

export async function readAvailability(): Promise<Availability> {
  return availabilityFrom(await browser.storage.local.get<Record<string, unknown>>(AVAILABILITY_KEYS));
}
