import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag, settingFlag } from '@/core/availability/remote-flags';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

/** The site's own `localStorage` keeps that the palette is off, so the first paint already keeps "Find user". */
const PALETTE_OFF_KEY = 'oc-palette-off';

let findsPeople = true;
const listeners = new Set<() => void>();

/** Whether Ctrl K opens on this page, so a person can find any user without the "Find user" box of Codeforces. */
export function isPaletteFindingPeople(): boolean {
  return findsPeople;
}

/** Calls `redraw` whenever the palette is switched on or off, in any tab. Returns a stop. */
export function onPaletteFindingPeopleChanged(redraw: () => void): () => void {
  listeners.add(redraw);
  return () => {
    listeners.delete(redraw);
  };
}

function apply(next: boolean): void {
  if (next === findsPeople) return;
  findsPeople = next;
  for (const redraw of listeners) redraw();
}

/** Knows before the first paint whether the palette runs, and follows the setting. Starts before the skin adapters. */
export function startPalettePeopleSearch(): void {
  const flags = flagsOnPage();
  // The feature starts once per page load, so a flag that took it away holds until the next one.
  const isFeatureOff = flags.has(featureFlag('command-palette'));
  let isSavedOff = false;
  try {
    isSavedOff = localStorage.getItem(PALETTE_OFF_KEY) === '1';
  } catch {
    // The site may block storage; the setting then applies a moment later from extension storage.
  }
  apply(!isFeatureOff && !isSavedOff && !flags.has(settingFlag('palette')));
  const follow = ({ palette }: Settings): void => {
    try {
      if (palette) localStorage.removeItem(PALETTE_OFF_KEY);
      else localStorage.setItem(PALETTE_OFF_KEY, '1');
    } catch {
      // As above.
    }
    apply(palette && !isFeatureOff);
  };
  void getSettings().then(follow);
  onSettingsChanged(follow);
}
