import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  DEFAULT_SETTINGS,
  getSavedSettings,
  getSettings,
  onSettingsChanged,
  redrawForSettingsView,
  saveSettings,
  setSettingsView,
} from '@/settings/settings';

import type { ContestInfoById } from './api/queries';
import { settingsDuringRun, virtualSecondsLeft } from './virtual-contest';

const NOW = 2_000_000_000_000;
const HOUR = 3600;
const start = (hoursAgo: number): number => NOW / 1000 - hoursAgo * HOUR;
const contests = {
  1: [2 * HOUR, start(1000), 'Old round', 1],
  2: [2 * HOUR, start(1), 'Round that runs now', 0],
  3: [2 * HOUR, start(30), 'Round over since the catalog was read', 0],
} as unknown as ContestInfoById;

describe('virtualSecondsLeft', () => {
  it('takes the countdown of a round that is over as the own virtual run', () => {
    expect(virtualSecondsLeft(1, 600, contests, NOW)).toBe(600);
    expect(virtualSecondsLeft(3, 600, contests, NOW)).toBe(600);
  });

  it('leaves a live round, a page without a countdown and an unknown contest alone', () => {
    expect(virtualSecondsLeft(2, 600, contests, NOW)).toBeNull();
    expect(virtualSecondsLeft(1, null, contests, NOW)).toBeNull();
    expect(virtualSecondsLeft(9, 600, contests, NOW)).toBeNull();
    expect(virtualSecondsLeft(1, 600, null, NOW)).toBeNull();
  });
});

describe('settingsDuringRun', () => {
  const on = { ...DEFAULT_SETTINGS, hideRatingsInVirtual: true, ratingDisplay: 'color' } as const;

  it('hides ratings until the run ends and then gives the chosen mode back', () => {
    expect(settingsDuringRun(on, NOW + 1, NOW).ratingDisplay).toBe('hidden');
    expect(settingsDuringRun(on, NOW, NOW).ratingDisplay).toBe('color');
  });

  it('is off by default', () => {
    expect(DEFAULT_SETTINGS.hideRatingsInVirtual).toBe(false);
    expect(settingsDuringRun(DEFAULT_SETTINGS, NOW + 1, NOW).ratingDisplay).toBe('shown');
  });
});

it('overrides what a page works with and never what is saved', async () => {
  fakeBrowser.reset();
  await saveSettings({ hideRatingsInVirtual: true, ratingDisplay: 'color' });
  let running = true;
  setSettingsView((settings) => settingsDuringRun(settings, running ? NOW + 1 : 0, NOW));
  const seen: string[] = [];
  const stop = onSettingsChanged((settings) => seen.push(settings.ratingDisplay));
  expect((await getSettings()).ratingDisplay).toBe('hidden');
  expect((await getSavedSettings()).ratingDisplay).toBe('color');
  running = false;
  redrawForSettingsView();
  await vi.waitFor(() => {
    expect(seen.at(-1)).toBe('color');
  });
  stop();
  setSettingsView((settings) => settings);
});
