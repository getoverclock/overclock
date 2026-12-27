import { type Choices, GROUPINGS, SORTINGS } from './toolbar';

/** The site's own `localStorage`: it answers before the first paint, which extension storage may not. */
const KEY = 'oc-friends-page';

/** The Friends page as the last visit left it. */
export interface LastVisit {
  readonly choices: Choices;
  /** Height of the page content in px, so that a list that waits for its order already has its room. */
  readonly height: number;
}

export function readLastVisit(): LastVisit | null {
  try {
    const { choices, height } = JSON.parse(localStorage.getItem(KEY) ?? 'null') as LastVisit;
    const isKnown =
      GROUPINGS.some(([grouping]) => grouping === choices.friendsGroup) &&
      SORTINGS.some(([sorting]) => sorting === choices.friendsSort);
    return isKnown && Number.isFinite(height) ? { choices, height } : null;
  } catch {
    return null;
  }
}

export function rememberVisit(visit: LastVisit): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(visit));
  } catch {
    // The site may block storage; the page then starts from Codeforces' order.
  }
}
