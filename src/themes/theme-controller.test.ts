import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';
import { saveSettings } from '@/settings/settings';

import { LOOK_CHANGING } from './look-change';
import { previewTheme, startThemeController, THEME_PREVIEW_PORT } from './theme-controller';

const root = document.documentElement;
const classes = (): string[] =>
  ['oc-skin', 'oc-ui-dark', 'oc-theme-dark', 'oc-theme-modern', 'oc-theme-lava'].filter((c) =>
    root.classList.contains(c),
  );
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
type PortListener = (port: Browser.runtime.Port) => void;
let connect: PortListener = () => undefined;

describe('theme controller', () => {
  beforeAll(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation((listener: PortListener) => {
      connect = listener;
    });
    localStorage.clear();
    startThemeController(buildPaletteStylesheet);
    expect(root.hasAttribute(LOOK_CHANGING)).toBe(false);
  });

  it.each<[string, string | undefined, string[]]>([
    ['tokyo-night', 'tokyo-night', ['oc-skin', 'oc-ui-dark']],
    ['gruvbox-light', 'gruvbox-light', ['oc-skin']],
    ['modern', 'overclock-light', ['oc-skin']],
    ['lava', 'lava', ['oc-skin', 'oc-ui-dark']],
    ['classic', undefined, []],
  ])('draws %s with data-oc-theme %s and its classes', async (theme, id, expected) => {
    await saveSettings({ theme });
    await settle();
    expect(root.dataset.ocTheme).toBe(id);
    expect(classes()).toEqual(expected);
    expect(root.dataset.ocMode).toBe(expected.includes('oc-ui-dark') ? 'dark' : 'light');
  });

  it('keeps the last theme in the page storage for a flash-free start', async () => {
    await saveSettings({ theme: 'nord', lightTheme: 'github-light', darkTheme: 'dracula' });
    await settle();
    expect(localStorage.getItem('oc-theme')).toBe('nord');
    expect(localStorage.getItem('oc-theme-auto')).toBe('github-light dracula');
  });

  it('marks the page for Display P3 colors unless vivid colors are off', async () => {
    await saveSettings({ vividColors: true });
    await settle();
    expect(root.hasAttribute('data-oc-vivid')).toBe(true);
    await saveSettings({ vividColors: false });
    await settle();
    expect(root.hasAttribute('data-oc-vivid')).toBe(false);
  });

  it('previews a theme without saving it and restores the saved one', async () => {
    await saveSettings({ theme: 'nord' });
    await settle();
    previewTheme('catppuccin-latte');
    expect(root.dataset.ocTheme).toBe('catppuccin-latte');
    expect(classes()).toEqual(['oc-skin']);
    previewTheme(null);
    expect(root.dataset.ocTheme).toBe('nord');
  });

  it('previews the themes the popup sends over its port and restores the saved theme when the popup closes', async () => {
    await saveSettings({ theme: 'nord' });
    await settle();
    let onMessage: (message: { id: string | null }) => void = () => undefined;
    let onDisconnect: () => void = () => undefined;
    const port = {
      name: THEME_PREVIEW_PORT,
      onMessage: { addListener: (listener: typeof onMessage) => (onMessage = listener) },
      onDisconnect: { addListener: (listener: typeof onDisconnect) => (onDisconnect = listener) },
    };
    connect(port as unknown as Browser.runtime.Port);
    onMessage({ id: 'tokyo-night' });
    expect(root.dataset.ocTheme).toBe('tokyo-night');
    onDisconnect();
    expect(root.dataset.ocTheme).toBe('nord');
  });

  it('marks the page from a change of the look until the new look is drawn, and not for a save that keeps it', async () => {
    // Two frames, which take longer than any fixed time on a busy computer.
    const drawn = (): Promise<void> =>
      vi.waitFor(
        () => {
          expect(root.hasAttribute(LOOK_CHANGING)).toBe(false);
        },
        { timeout: 15_000 },
      );
    await drawn();
    await saveSettings({ theme: 'nord', cleanMode: true });
    await settle();
    expect(root.hasAttribute(LOOK_CHANGING)).toBe(false);
    const changes: (() => unknown)[] = [
      () => {
        previewTheme('overclock-light');
      },
      () => {
        previewTheme(null);
      },
      () => saveSettings({ theme: 'classic' }),
      () => saveSettings({ vividColors: true }),
    ];
    for (const change of changes) {
      await change();
      expect(root.hasAttribute(LOOK_CHANGING)).toBe(true);
      await drawn();
    }
  });
});
