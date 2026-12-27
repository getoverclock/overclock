import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { settingRows } from '@/platforms/codeforces/settings-ui/settings-sections';

import { createCommandPalette } from './palette';

vi.mock('@/platforms/codeforces/settings-ui/settings-sections', async (importActual) => {
  const actual = await importActual<{ settingRows: typeof settingRows }>();
  return { ...actual, settingRows: vi.fn(actual.settingRows) };
});

/** An open palette that reads nothing from Codeforces. */
async function openPalette() {
  fakeBrowser.reset();
  document.body.replaceChildren();
  vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
  vi.stubGlobal(
    'fetch',
    // The files of the extension itself always answer; Codeforces never does.
    vi.fn((url: string) =>
      url.includes('institutions') ? Promise.resolve(new Response('')) : new Promise(() => undefined),
    ),
  );
  const palette = createCommandPalette({ kind: 'other' });
  await palette.show();
  const input = document.querySelector<HTMLInputElement>('.oc-palette input');
  const list = document.querySelector<HTMLElement>('.oc-palette__list');
  if (!input || !list) throw new Error('no palette');
  const type = (text: string): void => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };
  const press = (key: string): void => {
    vi.spyOn(Event.prototype, 'isTrusted', 'get').mockReturnValue(true);
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };
  return { palette, list, type, press, rows: () => list.querySelectorAll('.oc-palette__item').length };
}

describe('typing in the palette', () => {
  it('draws the first screen of a long list, and the rest once the user scrolls or moves there', async () => {
    const { type, press, list, rows } = await openPalette();
    type('>');
    expect(rows()).toBe(14);
    list.dispatchEvent(new Event('scroll'));
    expect(rows()).toBeGreaterThan(50);
    type('>');
    expect(rows()).toBe(14);
    press('ArrowUp');
    const last = list.querySelector('.is-active');
    expect(last).toBe([...list.querySelectorAll('.oc-palette__item')].at(-1));
    expect(rows()).toBeGreaterThan(50);
  });

  it('builds the commands once per open, not for every key', async () => {
    const { palette, type } = await openPalette();
    // The reads of the open have ended and are drawn.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    vi.mocked(settingRows).mockClear();
    for (const text of ['>', '>t', '>ti', '>tim', 'timer']) type(text);
    // Once for the switches and once for the settings with choices.
    expect(settingRows).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.oc-palette__list')?.textContent).toContain('Practice timer');
    vi.mocked(settingRows).mockClear();
    await palette.show('>');
    expect(settingRows).toHaveBeenCalled();
  });
});
