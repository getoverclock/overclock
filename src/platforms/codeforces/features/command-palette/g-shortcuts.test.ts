import { fakeBrowser } from 'wxt/testing/fake-browser';

import { onPageEvent } from '@/platforms/codeforces/page-events';
import { saveSettings } from '@/settings/settings';

import { commandPalette, openNextContest } from '.';
import type { CommandPalette } from './palette';
import { shortcutHelp } from './shortcut-help';

/** Presses `key` on the page body and tells whether a shortcut took it. */
function press(key: string): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('the key map on a problem page with the command palette switched off', () => {
  const page = { href: '', pathname: '/contest/4/problem/A' };
  const actions: string[] = [];

  beforeAll(async () => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    document.body.innerHTML =
      '<div class="lang-chooser"><a href="/profile/me">me</a></div>' +
      '<div id="sidebar"><div class="roundbox"><a href="/blog/entry/1">Tutorial</a></div></div>';
    await saveSettings({ palette: false });
    await commandPalette.start(new URL('https://codeforces.com/contest/4/problem/A'));
    vi.stubGlobal('location', page);
    onPageEvent('oc-open-practice', () => actions.push('My practice'));
  });
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ status: 'OK', result: [] })))),
    );
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('takes every "g" pair of the shortcut list, each for another place', async () => {
    const pairs = shortcutHelp().flatMap((row) => (row.keys?.[0] === 'g' && row.keys[1] ? [row.keys[1]] : []));
    expect(pairs.length).toBeGreaterThan(8);
    const places: string[] = [];
    // The next contest is looked up first, so its place arrives later than the key.
    for (const key of pairs.filter((pair) => pair !== 'n')) {
      page.href = '';
      actions.length = 0;
      press('g');
      expect(press(key), `g ${key}`).toBe(true);
      places.push(page.href || actions.join());
    }
    expect(places).not.toContain('');
    expect(new Set(places).size).toBe(places.length);
    page.href = '';
    press('g');
    expect(press('n')).toBe(true);
    await vi.waitFor(() => {
      expect(page.href).toBe('/contests');
    });
  });

  it('says at once that it looks for the next contest, and opens the contests when no answer comes', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    page.href = '';
    void openNextContest({ nextContest: () => new Promise(() => undefined) } as unknown as CommandPalette);
    await vi.advanceTimersByTimeAsync(150);
    expect(document.querySelector('.oc-toast')?.textContent).toContain('Looking for the next contest');
    expect(page.href).toBe('');
    await vi.advanceTimersByTimeAsync(2500);
    expect(page.href).toBe('/contests');
  });

  it('leaves the keys of the palette to the page', () => {
    expect(press('/')).toBe(false);
    expect(press('?')).toBe(false);
    expect(document.querySelector('.oc-palette')).toBeNull();
  });
});
