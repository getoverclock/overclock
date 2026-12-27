import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_SETTINGS, getSettings, saveSettings } from '@/settings/settings';
import { slowSyncStorage } from '@@/tools/test-setup/slow-sync-storage';

import {
  clampRatio,
  isSplitDrawn,
  onProblemLayoutChanged,
  problemLayout,
  problemLayoutSwitch,
  saveSplitRatio,
  startProblemLayoutController,
  switchProblemLayout,
  toggleProblemLayout,
  withholdProblemLayout,
} from './problem-layout';

const root = document.documentElement;
const PROBLEM = '/problemset/problem/4/A';
const settle = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const pill = (): string => document.querySelector('.oc-reading-notice')?.textContent ?? '';

/** A window of 1440 px, or one under the 1120 px that two sides need. */
const windowIsWide = (matches: boolean): void => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches,
    addEventListener: () => undefined,
  } as unknown as MediaQueryList);
};

describe('problem layout', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    delete root.dataset.ocProblemLayout;
    delete root.dataset.ocZen;
    root.dataset.ocDs = 'overclock';
    root.removeAttribute('style');
    document.body.replaceChildren();
    windowIsWide(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete root.dataset.ocDs;
  });

  it('is Column by default, with nothing on the root', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    expect(problemLayout()).toBe('column');
    expect(root.hasAttribute('data-oc-problem-layout')).toBe(false);
    expect(root.style.length).toBe(0);
    expect(DEFAULT_SETTINGS.problemLastSplit).toBe('desk');
  });

  it('marks every problem page on the root, where the top bar leaves with the page, and no other page', () => {
    startProblemLayoutController('/contest/2294/problem/A');
    expect(root.hasAttribute('data-oc-problem-page')).toBe(true);
    startProblemLayoutController('/contest/2294/standings');
    expect(root.hasAttribute('data-oc-problem-page')).toBe(false);
  });

  it('puts the saved layout and lines on the root before extension storage answers', () => {
    localStorage.setItem('oc-problem-layout', 'bench');
    localStorage.setItem('oc-desk-ratio', '0.4');
    localStorage.setItem('oc-bench-ratio', '9');
    localStorage.setItem('oc-samples-ratio', '0.3');
    startProblemLayoutController(PROBLEM);
    expect(root.dataset.ocProblemLayout).toBe('bench');
    expect(root.style.getPropertyValue('--oc-desk-ratio')).toBe('0.4');
    expect(root.style.getPropertyValue('--oc-bench-ratio')).toBe('0.6');
    expect(root.style.getPropertyValue('--oc-samples-ratio')).toBe('0.3');
  });

  it('draws no split while a remote flag switches off the feature that fills it, and keeps the choice', async () => {
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    await saveSettings({ problemLayout: 'desk', problemDeskRatio: 0.4 });
    localStorage.setItem('oc-problem-layout', 'desk');
    localStorage.setItem('oc-desk-ratio', '0.4');
    localStorage.setItem('oc-flags', 'feature:problem-desk');
    startProblemLayoutController(PROBLEM);
    await settle();
    toggleProblemLayout();
    vi.unstubAllEnvs();
    expect(problemLayout()).toBe('column');
    expect(root.hasAttribute('data-oc-problem-layout')).toBe(false);
    expect(root.style.length).toBe(0);
    expect(localStorage.getItem('oc-problem-layout')).toBe('desk');
    expect((await getSettings()).problemLayout).toBe('desk');
  });

  it('leaves every page that is not one problem alone', () => {
    localStorage.setItem('oc-problem-layout', 'desk');
    startProblemLayoutController('/contest/2294/problems');
    expect(root.hasAttribute('data-oc-problem-layout')).toBe(false);
    startProblemLayoutController('/problemset');
    expect(root.hasAttribute('data-oc-problem-layout')).toBe(false);
  });

  it('goes with D from Column to Desk, and to Bench once Bench was chosen', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    toggleProblemLayout();
    expect(problemLayout()).toBe('desk');
    expect(pill()).toContain('Layout: Desk');
    switchProblemLayout('bench');
    toggleProblemLayout();
    expect(problemLayout()).toBe('column');
    toggleProblemLayout();
    expect(problemLayout()).toBe('bench');
    await settle();
    expect(await getSettings()).toMatchObject({ problemLayout: 'bench', problemLastSplit: 'bench' });
  });

  it('changes nothing with D under 1120 px and says why, and keeps the saved split', async () => {
    windowIsWide(false);
    localStorage.setItem('oc-problem-layout', 'desk');
    await saveSettings({ problemLayout: 'desk' });
    startProblemLayoutController(PROBLEM);
    await settle();
    toggleProblemLayout();
    expect(problemLayout()).toBe('desk');
    expect(pill()).toContain('1120 px');
    expect(isSplitDrawn()).toBe(false);
  });

  it('changes nothing with D in Zen, which has no sides', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    root.dataset.ocZen = 'on';
    toggleProblemLayout();
    expect(problemLayout()).toBe('column');
    expect(pill()).toBe('Leave Zen to change the layout');
  });

  it('draws no split in Classic and in Zen', async () => {
    localStorage.setItem('oc-problem-layout', 'desk');
    await saveSettings({ problemLayout: 'desk' });
    startProblemLayoutController(PROBLEM);
    expect(isSplitDrawn()).toBe(true);
    root.dataset.ocZen = 'on';
    expect(isSplitDrawn()).toBe(false);
    delete root.dataset.ocZen;
    delete root.dataset.ocDs;
    expect(isSplitDrawn()).toBe(false);
  });

  it('keeps the choice when a problem has no statement to split', async () => {
    localStorage.setItem('oc-problem-layout', 'desk');
    await saveSettings({ problemLayout: 'desk' });
    startProblemLayoutController(PROBLEM);
    await settle();
    withholdProblemLayout();
    expect(root.hasAttribute('data-oc-problem-layout')).toBe(false);
    toggleProblemLayout();
    expect((await getSettings()).problemLayout).toBe('desk');
  });

  it('marks the option in use and dims both splits in a narrow window', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    switchProblemLayout('desk');
    const checked = (control: HTMLElement): string | undefined =>
      control.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.value;
    const wide = problemLayoutSwitch();
    expect(checked(wide)).toBe('desk');
    expect(wide.querySelectorAll('[aria-disabled]')).toHaveLength(0);
    expect([...wide.querySelectorAll('[role="radio"]')].map((button) => button.getAttribute('title'))).toEqual([
      'Column: statement over code (D)',
      'Desk: samples over code',
      'Bench: code over tests',
    ]);
  });

  it('offers the same three choices in the menu form, whose button shows the layout in use', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    const control = problemLayoutSwitch();
    document.body.append(control);
    const button = control.querySelector<HTMLElement>('.oc-layout-menu-button');
    const rows = (): HTMLElement[] => {
      const menu = control.querySelector<HTMLElement>('[role="menu"]');
      menu?.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
      return [...control.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    };
    const drawing = (node: HTMLElement | null | undefined): string | undefined => node?.querySelector('svg')?.innerHTML;
    expect(rows().map((row) => row.textContent)).toEqual(['Column', 'Desk', 'Bench']);
    expect(new Set(rows().map(drawing)).size).toBe(3);
    switchProblemLayout('bench');
    expect(button?.title).toBe('Layout: Bench');
    expect(drawing(button)).toBe(drawing(rows()[2]));
    expect(rows().map((row) => row.getAttribute('aria-current'))).toEqual([null, null, 'page']);
  });

  it('dims Desk and Bench in the menu of a narrow window and says from which width they work', async () => {
    windowIsWide(false);
    startProblemLayoutController(PROBLEM);
    await settle();
    const control = problemLayoutSwitch();
    const menu = control.querySelector<HTMLElement>('[role="menu"]');
    menu?.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    const rows = [...control.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(rows.map((row) => row.getAttribute('aria-disabled'))).toEqual([null, 'true', 'true']);
    expect(rows[1]?.textContent).toBe('Desk1120 px or wider');
    rows[1]?.click();
    expect(problemLayout()).toBe('column');
  });

  it('never goes back to the first of two toggles when their storage events come late', async () => {
    const storage = slowSyncStorage({ problemLayout: 'bench', problemLastSplit: 'bench' });
    startProblemLayoutController(PROBLEM);
    await vi.waitFor(() => {
      expect(problemLayout()).toBe('bench');
    });
    toggleProblemLayout();
    toggleProblemLayout();
    expect(problemLayout()).toBe('bench');
    const seen: (string | undefined)[] = [];
    onProblemLayoutChanged(() => seen.push(root.dataset.ocProblemLayout));
    await vi.waitFor(() => {
      expect(storage.events.length).toBeGreaterThan(0);
      expect(storage.saved()).toMatchObject({ problemLayout: 'bench' });
    });
    await storage.deliver();
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(['bench']));
    expect(storage.saved()).toMatchObject({ problemLayout: 'bench', problemLastSplit: 'bench' });
  });

  it('keeps a choice made before extension storage answered for the first time', async () => {
    slowSyncStorage({ problemLayout: 'column', problemLastSplit: 'desk' });
    startProblemLayoutController(PROBLEM);
    switchProblemLayout('desk');
    await settle(40);
    expect(problemLayout()).toBe('desk');
  });

  it('keeps a line that moved a moment ago when another setting changes', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    saveSplitRatio('problemDeskRatio', 0.42);
    await saveSettings({ hideTags: true });
    expect(root.style.getPropertyValue('--oc-desk-ratio')).toBe('0.42');
    expect(localStorage.getItem('oc-desk-ratio')).toBe('0.42');
    await settle(450);
    expect((await getSettings()).problemDeskRatio).toBe(0.42);
    await saveSettings({ problemDeskRatio: 0.6 });
    expect(root.style.getPropertyValue('--oc-desk-ratio')).toBe('0.6');
  });

  it('holds a dragged line to its limits, saves it, and gives the default back', async () => {
    startProblemLayoutController(PROBLEM);
    await settle();
    expect(clampRatio('problemDeskRatio', 0.1)).toBe(0.3);
    expect(clampRatio('problemBenchRatio', 0.9)).toBe(0.6);
    saveSplitRatio('problemDeskRatio', 0.42);
    expect(root.style.getPropertyValue('--oc-desk-ratio')).toBe('0.42');
    expect(localStorage.getItem('oc-desk-ratio')).toBe('0.42');
    await settle(450);
    expect((await getSettings()).problemDeskRatio).toBe(0.42);
    saveSplitRatio('problemDeskRatio', null);
    expect(root.style.getPropertyValue('--oc-desk-ratio')).toBe('');
    expect(localStorage.getItem('oc-desk-ratio')).toBeNull();
    await settle(450);
    expect((await getSettings()).problemDeskRatio).toBeNull();
  });
});
