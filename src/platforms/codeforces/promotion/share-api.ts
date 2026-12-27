import { loadTabScript } from '@/platforms/codeforces/tab-scripts';

import type { Promotion } from './rank-record';

export interface ShareCardRequest {
  readonly promotion: Promotion;
  readonly handle: string;
}

/** What `src/entrypoints/share-card.ts` leaves on the window of the content scripts, once it is loaded. */
export interface ShareCardScript {
  /** Opens the window over everything else and resolves when it is closed. */
  open(request: ShareCardRequest): Promise<void>;
}

declare global {
  interface Window {
    ocShareCard?: ShareCardScript;
  }
}

/** Loads the share window at its first press, so a page that shares nothing pays nothing for it. */
export async function openShareCard(request: ShareCardRequest): Promise<void> {
  if (!window.ocShareCard) await loadTabScript('share-card');
  if (!window.ocShareCard) throw new Error('The share window did not load');
  return window.ocShareCard.open(request);
}
