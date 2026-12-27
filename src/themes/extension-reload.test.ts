import { fakeBrowser } from 'wxt/testing/fake-browser';

import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';

import { startDesignSystemController } from './design-system-controller';
import { startThemeController } from './theme-controller';

describe('theme and design system controllers after an extension reload', () => {
  it('start with no unhandled rejection when extension storage rejects', async () => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation(() => undefined);
    const gone = (): Promise<never> => Promise.reject(new Error('Extension context invalidated.'));
    vi.spyOn(fakeBrowser.storage.sync, 'get').mockImplementation(gone);
    vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation(gone);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    startThemeController(buildPaletteStylesheet);
    startDesignSystemController(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
