import { sleep } from '@/core/async/sleep';
import type { SoundMoment } from '@/core/sound/moments';
import { playSound } from '@/core/sound/sound-player';
import { updateStoredValue } from '@/core/storage/stored-value';

import { STORAGE_KEYS } from './storage-keys';

/** The sound moments a verdict plays. */
export type VerdictSound = Extract<SoundMoment, 'verdict-accepted' | 'verdict-rejected' | 'verdict-compile-error'>;

/** The sound of a verdict: Accepted, a compilation error, or any other rejection. */
export function verdictSound(verdict: string): VerdictSound {
  if (verdict === 'OK') return 'verdict-accepted';
  return verdict === 'COMPILATION_ERROR' ? 'verdict-compile-error' : 'verdict-rejected';
}

/** Submissions whose verdict sound already played, by id, with the time. Old entries drop after an hour. */
export type SoundClaims = Record<string, number>;

/** Records that the sound of `id` plays now. False when another tab already played it. */
export function claimVerdictSound(claims: SoundClaims, id: string, now: number): boolean {
  for (const [key, at] of Object.entries(claims)) if (now - at > 3_600_000) Reflect.deleteProperty(claims, key);
  if (id in claims) return false;
  claims[id] = now;
  return true;
}

async function claim(id: string): Promise<boolean> {
  let claimed = false;
  await updateStoredValue<SoundClaims>(STORAGE_KEYS.verdictSounds, (claims = {}) => {
    claimed = claimVerdictSound(claims, id, Date.now());
    return claims;
  });
  return claimed;
}

/**
 * Plays the verdict sound of submission `id` in exactly one tab, then speaks `text`, the verdict as the page writes it.
 * The focused tab claims it first; other visible tabs wait a moment so the focused one wins, and hidden tabs wait
 * longer. The voice waits for the verdict sound to end by itself.
 */
export async function playVerdictSoundOnce(id: string | number, sound: VerdictSound, text?: string): Promise<void> {
  const visible = document.visibilityState === 'visible';
  await sleep(visible && document.hasFocus() ? 0 : visible ? 250 : 700);
  if (!(await claim(String(id)))) return;
  playSound(sound);
  if (text) playSound('message-spoken', { text });
}
