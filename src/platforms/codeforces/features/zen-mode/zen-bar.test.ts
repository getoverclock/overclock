// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';

import { createZenBar } from './zen-bar';

describe('Zen items popover', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML =
      '<div class="oc-problem-head"><span class="oc-problem-head__tools"><span class="oc oc-problem-head__toolbar"><span class="oc-timer"></span></span></span></div>';
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          return undefined;
        }
        disconnect(): void {
          return undefined;
        }
      },
    );
  });

  it('shows each saved item as a switch and saves a change without touching the other items', async () => {
    await saveSettings({ zenMode: true, zenItems: { ...DEFAULT_SETTINGS.zenItems, ratingAndTags: true } });
    const bar = createZenBar(parseProblemRoute('/contest/2294/problem/A')!);
    bar.show((await getSettings()).zenItems);
    const switches = [...document.querySelectorAll<HTMLInputElement>('.oc-zen-items input[role=switch]')];
    const labels = [...document.querySelectorAll('.oc-zen-items__row')].map(
      (row) => row.querySelector('.oc-zen-items__text > span')?.textContent,
    );
    expect(labels).toEqual([
      'Problem letters',
      'Problem timer',
      'Keep the timer visible while reading',
      'Submit strip',
      'Rating and tags',
      'Hide the bar while I read',
      'Contest time line',
      'Show my rank during a contest',
    ]);
    expect(switches.slice(0, 6).map((input) => input.checked)).toEqual([true, true, false, true, true, true]);

    switches[3]!.click();
    await vi.waitFor(async () => {
      expect((await getSettings()).zenItems.submitStrip).toBe(false);
    });
    expect((await getSettings()).zenItems).toEqual({
      ...DEFAULT_SETTINGS.zenItems,
      ratingAndTags: true,
      submitStrip: false,
    });
  });

  it('shows the contest settings as they are saved and saves a change to them', async () => {
    HTMLElement.prototype.showPopover = vi.fn();
    await saveSettings({ zenMode: true, contestTimeLine: false });
    const bar = createZenBar(parseProblemRoute('/contest/2294/problem/A')!);
    bar.show((await getSettings()).zenItems);
    document.querySelector<HTMLButtonElement>('.oc-zen-bar__actions > .oc-button--icon')!.click();
    const switches = [...document.querySelectorAll<HTMLInputElement>('.oc-zen-items input[role=switch]')].slice(6);
    await vi.waitFor(() => {
      expect(switches.map((input) => input.checked)).toEqual([false, false]);
    });

    switches[1]!.click();
    await vi.waitFor(async () => {
      expect((await getSettings()).showMyRankInContest).toBe(true);
    });
    expect((await getSettings()).contestTimeLine).toBe(false);
  });

  it('takes the timer and the note from the head while Zen is on and gives them back after', () => {
    const bar = createZenBar(parseProblemRoute('/problemset/problem/4/A')!);
    bar.show(DEFAULT_SETTINGS.zenItems);
    expect(document.querySelector('.oc-zen-bar__timer .oc-problem-head__toolbar')).not.toBeNull();
    expect(document.querySelector('.oc-zen-bar a[href="/contest/4/my"]')?.textContent).toBe('My submissions');
    expect(document.querySelector('.oc-zen-bar a[href$="/standings"]')).toBeNull();
    bar.hide();
    expect(document.querySelector('.oc-problem-head__tools > .oc-problem-head__toolbar')).not.toBeNull();
    expect(document.querySelector('.oc-zen-bar')).toBeNull();
  });
});
