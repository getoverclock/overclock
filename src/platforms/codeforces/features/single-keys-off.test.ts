import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getSettings, saveSettings } from '@/settings/settings';

import { commandPalette } from './command-palette';
import { fullScreen } from './full-screen';
import { practiceView } from './practice-view';
import { problemPeek } from './problem-peek';
import { zenMode } from './zen-mode';

/** Presses `key` on the page body and tells whether a shortcut took it. */
function taken(key: string, modifiers: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

const PROBLEM_ROWS = ['A', 'B']
  .map((index) => `<tr><td class="id"><a>${index}</a></td><td><a href="/contest/1/problem/${index}">x</a></td></tr>`)
  .join('');

describe('the setting "Single-key shortcuts" switched off', () => {
  const sendMessage = vi.fn(() => Promise.resolve(undefined));

  beforeAll(async () => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(sendMessage);
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ status: 'OK', result: { problems: [], problemStatistics: [] } })),
        ),
      ),
    );
    await saveSettings({ singleKeyShortcuts: false });
    document.body.innerHTML = `<table class="problems">${PROBLEM_ROWS}</table>`;
    const problem = new URL('https://codeforces.com/contest/1/problem/A');
    void practiceView.start(problem);
    await Promise.all([commandPalette.start(problem), zenMode.start(problem), fullScreen.start(problem)]);
    await problemPeek.start(new URL('https://codeforces.com/contest/1'));
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-peek-btn')).not.toBeNull();
      expect(document.documentElement.dataset.ocSingleKeys).toBe('off');
    });
  });

  it('ignores every key without Ctrl or Cmd', async () => {
    for (const key of ['z', 's', 'f', 'j', 'k', ' ', '[', ']', '/', '?', 'g'])
      expect(taken(key), `the key ${key}`).toBe(false);
    taken('g');
    expect(taken('s'), 'g s').toBe(false);
    taken('g');
    expect(taken('p'), 'g p').toBe(false);
    taken('g');
    expect(taken('r'), 'g r').toBe(false);
    expect((await getSettings()).zenMode).toBe(false);
    expect(document.querySelector('.oc-row-focus')).toBeNull();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('shows no hint for the list keys', () => {
    expect(document.querySelector('.oc-peek-hint')).toBeNull();
    expect(document.querySelector<HTMLElement>('.oc-peek-btn')?.title).toBe('Peek at the statement');
  });

  it('keeps Ctrl K for the palette', async () => {
    // The palette reads the institutes of the package.
    globalThis.fetch = () => Promise.resolve(new Response('{}'));
    expect(taken('k', { ctrlKey: true })).toBe(true);
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-palette')).not.toBeNull();
    });
    taken('k', { ctrlKey: true });
    await vi.waitFor(() => {
      expect(document.querySelector('dialog')).toBeNull();
    });
  });

  it('gives the keys back as soon as the setting is on again', async () => {
    await saveSettings({ singleKeyShortcuts: true });
    await vi.waitFor(() => {
      expect(document.documentElement.dataset.ocSingleKeys).toBeUndefined();
    });
    expect(document.querySelector('.oc-peek-hint')?.textContent).toContain('peek');
    expect(document.querySelector<HTMLElement>('.oc-peek-btn')?.title).toBe('Peek at the statement (Space)');
    expect(taken('j')).toBe(true);
    expect(document.querySelectorAll('.oc-row-focus')).toHaveLength(1);
    expect(taken('z')).toBe(true);
  });
});
