import { sleep } from '@/core/async/sleep';
import { updateStoredValue } from '@/core/storage/stored-value';

import { STORAGE_KEYS } from './storage-keys';

/** Contest cues that already played, by cue key, with the time. */
export type ContestSoundClaims = Record<string, number>;

/** By this age no tab can still be on time for a claimed cue, so its claim drops. */
const CLAIM_KEEP_MS = 3_600_000;

/** Records that the cue `key` plays now. False when another tab already played it. */
export function claimContestCue(claims: ContestSoundClaims, key: string, now: number): boolean {
  for (const [other, at] of Object.entries(claims)) if (now - at > CLAIM_KEEP_MS) Reflect.deleteProperty(claims, other);
  if (key in claims) return false;
  claims[key] = now;
  return true;
}

/**
 * True in exactly one tab for each cue key. The focused tab claims first; other visible tabs wait a moment so the
 * focused one wins, and hidden tabs wait longer, as the verdict sound does.
 */
export async function claimContestCueOnce(key: string): Promise<boolean> {
  const visible = document.visibilityState === 'visible';
  await sleep(visible && document.hasFocus() ? 0 : visible ? 250 : 700);
  let claimed = false;
  await updateStoredValue<ContestSoundClaims>(STORAGE_KEYS.contestSounds, (claims = {}) => {
    claimed = claimContestCue(claims, key, Date.now());
    return claims;
  });
  return claimed;
}
