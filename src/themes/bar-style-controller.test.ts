import { fakeBrowser } from 'wxt/testing/fake-browser';

import { saveSettings } from '@/settings/settings';

import { onBarStyleApplied, startBarStyleController } from './bar-style-controller';
import { DEFAULT_TOP_BAR } from './bar-styles';

const root = document.documentElement;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const KEPT_MARK = { homeMark: 'ringside', homeMarkColor: 'rank' };
const attributes = (): string[] => root.getAttributeNames().filter((name) => name.startsWith('data-oc-bar'));

describe('top bar style controller', () => {
  const applied = vi.fn();
  let atStart: string[] = [];
  let chosenAtStart: (string | undefined)[] = [];

  beforeAll(() => {
    fakeBrowser.reset();
    localStorage.clear();
    // The choice of the last page, as the early copy holds it before extension storage answers.
    localStorage.setItem(
      'oc-bar-style',
      JSON.stringify({ ...DEFAULT_TOP_BAR, labels: 'icons', light: 'halo', ...KEPT_MARK }),
    );
    root.dataset.ocDs = 'overclock';
    onBarStyleApplied(applied);
    startBarStyleController();
    atStart = attributes();
    chosenAtStart = [root.dataset.ocBarLight, root.dataset.ocBarMark, root.dataset.ocBarMarkColor];
  });

  it('puts the choice of the last page on <html> in the same task, before the first paint', () => {
    expect(atStart).toEqual([
      'data-oc-bar',
      'data-oc-bar-labels',
      'data-oc-bar-light',
      'data-oc-bar-mark',
      'data-oc-bar-mark-color',
    ]);
    expect(chosenAtStart).toEqual(['halo', 'ringside', 'rank']);
  });

  it('decides the closer rows once, as the page opens, so a resize never moves the text', () => {
    expect(root.hasAttribute('data-oc-close-rows')).toBe(innerHeight < 880);
    const height = innerHeight;
    vi.stubGlobal('innerHeight', height < 880 ? 1200 : 600);
    window.dispatchEvent(new Event('resize'));
    delete root.dataset.ocDs;
    root.dataset.ocDs = 'overclock';
    expect(root.hasAttribute('data-oc-close-rows')).toBe(height < 880);
    vi.unstubAllGlobals();
  });

  it('writes nothing to the page storage for a default choice', async () => {
    await settle();
    expect(attributes()).toEqual(['data-oc-bar', 'data-oc-bar-light', 'data-oc-bar-mark']);
    expect(root.dataset.ocBarLight).toBe('spot');
    expect(localStorage.getItem('oc-bar-style')).toBeNull();
  });

  it('follows a change in the settings and tells the bar, once', async () => {
    applied.mockClear();
    await saveSettings({ topBar: { ...DEFAULT_TOP_BAR, sticky: 'never' } });
    await settle();
    expect(root.dataset.ocBarSticky).toBe('off');
    expect(JSON.parse(localStorage.getItem('oc-bar-style') ?? 'null')).toMatchObject({ sticky: 'never' });
    expect(applied).toHaveBeenCalledTimes(1);
  });

  it('takes every attribute off in Classic and brings them back with a theme', async () => {
    delete root.dataset.ocDs;
    await settle();
    expect(attributes()).toEqual([]);
    root.dataset.ocDs = 'overclock';
    await settle();
    expect(attributes()).toEqual(['data-oc-bar', 'data-oc-bar-sticky', 'data-oc-bar-light', 'data-oc-bar-mark']);
  });
});
