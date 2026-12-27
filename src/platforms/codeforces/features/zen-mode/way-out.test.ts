import { fakeBrowser } from 'wxt/testing/fake-browser';

import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { cacheZen } from '@/platforms/codeforces/zen-state';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { zenMode } from '.';
import { BAR_HIDE_DELAY_MS, BAR_SHOWN_AT_START_MS } from './bar-visibility';

const leave = (): HTMLElement | null => document.querySelector('.oc-zen-leave');
const bar = (): HTMLElement => document.querySelector<HTMLElement>('.oc-zen-bar')!;
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

/** Loads a problem page in Zen, as after a reload: `z` was pressed on an earlier page. */
async function loadInZen(): Promise<void> {
  await saveSettings({ zenMode: true });
  cacheZen(DEFAULT_SETTINGS.zenItems);
  await zenMode.start(new URL('https://codeforces.com/problemset/problem/4/A'));
  await settle();
}

describe('the way out of Zen after a page load', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    document.body.innerHTML = '<div id="pageContent"></div>';
  });

  afterEach(() => {
    cacheZen(null);
    vi.useRealTimers();
  });

  it('keeps the bar until the first input, and the small button beside and without it', async () => {
    await loadInZen();
    await vi.advanceTimersByTimeAsync(BAR_SHOWN_AT_START_MS * 10);
    expect(bar().dataset.ocShown).toBe('true');
    expect(leave()?.textContent).toContain('Zen: press');
    expect(bar().hasAttribute('data-oc-way-out')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
    await vi.advanceTimersByTimeAsync(BAR_HIDE_DELAY_MS);
    expect(bar().dataset.ocShown).toBe('false');
    expect(leave()).not.toBeNull();
    expect(bar().contains(leave())).toBe(false);
  });

  it('counts a pointer move as the first input', async () => {
    await loadInZen();
    document.dispatchEvent(new PointerEvent('pointermove', { clientY: 400 }));
    await vi.advanceTimersByTimeAsync(BAR_HIDE_DELAY_MS);
    expect(bar().dataset.ocShown).toBe('false');
  });

  it('leaves Zen on a press of the button, and draws it no more once the user knows the way', async () => {
    await loadInZen();
    clickFromPageScript(leave());
    await settle();
    expect((await getSettings()).zenMode).toBe(true);
    // Earlier tests in this file left their own listeners, so storage says what one page would.
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.leftZen]: true });
    document.body.innerHTML = '<div id="pageContent"></div>';
    await loadInZen();
    expect(bar()).not.toBeNull();
    expect(bar().hasAttribute('data-oc-way-out')).toBe(false);
    expect(leave()).toBeNull();
  });
});
