import { fakeBrowser } from 'wxt/testing/fake-browser';

import { commands } from '@/platforms/codeforces/features/command-palette/commands';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';

import {
  readingWidthToggle,
  startReadingWidthController,
  switchReadingWidth,
  switchReadingWidthWithNotice,
} from './reading-width';

const root = document.documentElement;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('reading width', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    delete root.dataset.ocReading;
    document.body.replaceChildren();
  });

  it('defaults to comfortable, with no attribute on the root', async () => {
    startReadingWidthController();
    await settle();
    expect((await getSettings()).readingWidth).toBe('comfortable');
    expect(root.hasAttribute('data-oc-reading')).toBe(false);
  });

  it('applies the copy in the page storage before extension storage answers', () => {
    localStorage.setItem('oc-reading', 'narrow');
    startReadingWidthController();
    expect(root.dataset.ocReading).toBe('narrow');
  });

  it('follows a change saved in another tab and keeps the page copy current', async () => {
    startReadingWidthController();
    await settle();
    await saveSettings({ readingWidth: 'narrow' });
    await settle();
    expect(root.dataset.ocReading).toBe('narrow');
    expect(localStorage.getItem('oc-reading')).toBe('narrow');
  });

  it('switches at once from the control, saves the choice and names the state in the tooltip', async () => {
    startReadingWidthController();
    await settle();
    const button = readingWidthToggle('sm');
    document.body.append(button);
    expect(button.title).toBe('Reading width: comfortable. Press W for narrow.');
    button.click();
    expect(root.dataset.ocReading).toBe('narrow');
    expect(button.title).toBe('Reading width: narrow. Press W for comfortable.');
    await settle();
    expect((await getSettings()).readingWidth).toBe('narrow');
    switchReadingWidth('comfortable');
    expect(root.hasAttribute('data-oc-reading')).toBe(false);
  });

  const notice = (): HTMLElement | null => document.querySelector('.oc-reading-notice');

  it('says the new width for 2.5 s when the key switches it, with the key to switch back', () => {
    vi.useFakeTimers();
    switchReadingWidthWithNotice('narrow');
    expect(notice()?.hidden).toBe(false);
    expect(notice()?.getAttribute('aria-live')).toBe('polite');
    expect(notice()?.textContent).toBe('Reading width: narrowWto switch back');
    vi.advanceTimersByTime(2500);
    expect(notice()?.hidden).toBe(true);
    vi.useRealTimers();
  });

  it('says the new width when a palette command switches it', () => {
    const items = commands({
      settings: DEFAULT_SETTINGS,
      handle: '',
      rating: 0,
      problems: null,
      solved: new Set(),
      openThemes: () => undefined,
    });
    items.find((item) => item.title === 'Reading width: narrow')?.run?.();
    expect(root.dataset.ocReading).toBe('narrow');
    expect(notice()?.textContent).toContain('Reading width: narrow');
  });

  it('shows no notice for the on-page button, where the user sees the control change', () => {
    switchReadingWidth('comfortable');
    const button = readingWidthToggle('sm');
    document.body.append(button);
    button.click();
    expect(root.dataset.ocReading).toBe('narrow');
    expect(notice()).toBeNull();
  });
});
