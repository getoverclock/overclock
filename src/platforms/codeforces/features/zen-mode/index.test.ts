import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { watchExtensionContext } from '@/core/features/extension-context';
import { playSound } from '@/core/sound/sound-player';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { getSettings } from '@/settings/settings';

import { zenMode } from '.';

vi.mock('@/core/sound/sound-player', () => ({ playSound: vi.fn() }));

/** Answers `:popover-open` itself: happy-dom has no popover support. */
function showPopover(kind: 'auto' | 'manual', role: string): void {
  const node = document.createElement('div');
  node.setAttribute('popover', kind);
  node.setAttribute('role', role);
  node.textContent = role;
  document.body.append(node);
  const matches = node.matches.bind(node);
  Object.defineProperty(node, 'matches', {
    value: (selector: string) => selector === ':popover-open' || matches(selector),
  });
}

function pressZ(): boolean {
  const event = new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('the z shortcut', () => {
  beforeAll(async () => {
    await zenMode.start(new URL('https://codeforces.com/problemset/problem/4/A'));
  });

  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = '';
  });

  it('toggles Zen while only a hover card and a tooltip show', () => {
    showPopover('manual', 'dialog');
    showPopover('manual', 'tooltip');
    expect(pressZ()).toBe(true);
  });

  it('waits while a menu popover is open', () => {
    showPopover('auto', 'menu');
    expect(pressZ()).toBe(false);
  });

  it('remembers the first time it leaves Zen', async () => {
    const leftZen = async (): Promise<unknown> =>
      (await fakeBrowser.storage.local.get(STORAGE_KEYS.leftZen))[STORAGE_KEYS.leftZen];
    const zenBecomes = (on: boolean): Promise<void> =>
      vi.waitFor(async () => {
        expect((await getSettings()).zenMode).toBe(on);
      });
    if (!document.documentElement.hasAttribute('data-oc-zen')) {
      pressZ();
      await zenBecomes(true);
    }
    expect(await leftZen()).toBeUndefined();
    pressZ();
    await zenBecomes(false);
    await vi.waitFor(async () => {
      expect(await leftZen()).toBe(true);
    });
  });

  it('plays a sound when the person turns Zen on or off', async () => {
    const isZen = (): boolean => document.documentElement.hasAttribute('data-oc-zen');
    const wasZen = isZen();
    vi.mocked(playSound).mockClear();
    for (const on of [!wasZen, wasZen]) {
      pressZ();
      await vi.waitFor(() => {
        expect(isZen()).toBe(on);
        expect(playSound).toHaveBeenLastCalledWith(on ? 'zen-entered' : 'zen-exited');
      });
      await vi.waitFor(async () => {
        expect((await getSettings()).zenMode).toBe(on);
      });
    }
    expect(playSound).toHaveBeenCalledTimes(2);
  });

  it('still leaves Zen once the extension was updated, and asks for a reload instead of entering it', async () => {
    const isZen = (): boolean => document.documentElement.hasAttribute('data-oc-zen');
    if (!isZen()) pressZ();
    await vi.waitFor(async () => {
      expect((await getSettings()).zenMode).toBe(true);
    });
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
    const { id } = fakeBrowser.runtime;
    Object.assign(fakeBrowser.runtime, { id: undefined });
    pressZ();
    expect(isZen()).toBe(false);
    pressZ();
    expect(isZen()).toBe(false);
    expect(document.querySelector('.oc-reload-notice')).not.toBeNull();
    Object.assign(fakeBrowser.runtime, { id });
  });
});
