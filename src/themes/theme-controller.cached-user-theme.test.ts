import { fakeBrowser } from 'wxt/testing/fake-browser';

import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';

import { startThemeController } from './theme-controller';
import { themeFileJson } from './theme-file';
import type { PaletteTheme } from './theme-model';
import { findPaletteTheme } from './themes';

const fileOf = (theme: PaletteTheme): unknown => themeFileJson(theme, '');

describe('theme controller with a cached user theme', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation(() => undefined);
    localStorage.clear();
    document.querySelector('#oc-user-themes')?.remove();
  });

  it('draws the user theme at start, before extension storage answers', () => {
    const nord = findPaletteTheme('nord')!;
    localStorage.setItem('oc-user-themes', JSON.stringify([fileOf({ ...nord, id: 'user-my-nord', name: 'My Nord' })]));
    localStorage.setItem('oc-theme', 'user-my-nord');
    startThemeController(buildPaletteStylesheet);
    expect(document.documentElement.dataset.ocTheme).toBe('user-my-nord');
    expect(document.documentElement.dataset.ocMode).toBe('dark');
    expect(document.querySelector('#oc-user-themes')?.textContent).toContain('user-my-nord');
  });

  it('draws only the cached entries that pass the theme checks, since page scripts can write the cache', () => {
    const nord = findPaletteTheme('nord')!;
    const good = fileOf({ ...nord, id: 'user-my-nord', name: 'My Nord' });
    const unsafeColor: unknown = JSON.parse(
      JSON.stringify(fileOf({ ...nord, id: 'user-bad-color' })).replaceAll(nord.colors.bg, 'red} html{display:none'),
    );
    const unsafeName = fileOf({ ...nord, id: 'user-bad-name', name: 'x */ html{display:none} /*' });
    const builtInId = fileOf({ ...nord, name: 'Not mine' });
    const oldCacheEntry = { ...nord, id: 'user-old-cache' };
    localStorage.setItem(
      'oc-user-themes',
      JSON.stringify([null, 'text', { id: 'user-empty' }, unsafeColor, unsafeName, builtInId, oldCacheEntry, good]),
    );
    localStorage.setItem('oc-theme', 'user-my-nord');
    expect(() => {
      startThemeController(buildPaletteStylesheet);
    }).not.toThrow();
    const css = document.querySelector('#oc-user-themes')?.textContent ?? '';
    expect(css).toContain("html[data-oc-theme='user-my-nord']");
    expect(css).not.toContain('user-bad-color');
    expect(css).not.toContain('user-bad-name');
    expect(css).not.toContain('user-old-cache');
    expect(css).not.toContain('display:none');
    expect(css).not.toContain('Not mine');
    expect(findPaletteTheme('user-bad-color')).toBeUndefined();
    expect(document.documentElement.dataset.ocTheme).toBe('user-my-nord');
  });
});
