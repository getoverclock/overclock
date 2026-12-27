import { fakeBrowser } from 'wxt/testing/fake-browser';

import { saveSettings } from '@/settings/settings';

import { previewDesignSystem, startDesignSystemController } from './design-system-controller';
import { normalizeDesignSystem } from './design-systems';

const root = document.documentElement;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('design system controller', () => {
  beforeAll(() => {
    fakeBrowser.reset();
    localStorage.clear();
    startDesignSystemController(() => undefined);
  });

  it('sets data-oc-ds only while a palette theme is drawn', async () => {
    await settle();
    expect(root.dataset.ocDs).toBeUndefined();

    root.dataset.ocTheme = 'nord';
    await settle();
    expect(root.dataset.ocDs).toBe('overclock');

    delete root.dataset.ocTheme;
    await settle();
    expect(root.dataset.ocDs).toBeUndefined();
  });

  it('follows the saved design system and keeps it in the page storage for a flash-free start', async () => {
    root.dataset.ocTheme = 'nord';
    await saveSettings({ designSystem: 'rail' });
    await settle();
    expect(root.dataset.ocDs).toBe('rail');
    expect(localStorage.getItem('oc-ds')).toBe('rail');
  });

  it('previews a design system without saving it and restores the saved one', async () => {
    root.dataset.ocTheme = 'nord';
    await saveSettings({ designSystem: 'overclock' });
    await settle();
    previewDesignSystem('rail');
    expect(root.dataset.ocDs).toBe('rail');
    previewDesignSystem(null);
    expect(root.dataset.ocDs).toBe('overclock');
  });

  it('falls back to the default for an unknown id', () => {
    expect(normalizeDesignSystem('nope')).toBe('overclock');
    expect(normalizeDesignSystem(null)).toBe('overclock');
  });
});
