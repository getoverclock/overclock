import { fakeBrowser } from 'wxt/testing/fake-browser';

import { flagsOnPage } from '@/core/availability/page-start';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { commands } from './command-palette/commands';
import { noteItem } from './command-palette/note-rows';
import { pageActions } from './command-palette/page-actions';
import type { PaletteData } from './command-palette/palette-data';
import { shortcutHelp } from './command-palette/shortcut-help';
import { problemHead } from './problem-page/head';
import { siteHeader } from './site-header';

vi.mock('@/platforms/codeforces/api/queries', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserInfo: vi.fn(() => Promise.resolve({ value: { handle: 'someone', avatar: '' } })),
}));

const PAGE = `
  <div id="body"><div id="header"><div class="lang-chooser"><div></div><div>
    <a href="/profile/someone">someone</a> | <a href="/abc/logout">Logout</a>
  </div></div></div>
  <div class="menu-box"><ul class="menu-list main-menu-list"><li><a href="/">Home</a></li></ul></div>
  <div id="sidebar"></div><div id="pageContent"></div></div><div id="footer"></div>`;
const NOTE_WITHOUT_PAGE = { key: 'gym-X', name: 'A. Lost', text: 'Even', path: '' };

/** Everything on a problem page that opens or starts a feature from outside of it, by place and name. */
async function entriesWith(flags: string): Promise<Set<string>> {
  localStorage.setItem('oc-flags', flags);
  document.body.innerHTML = PAGE;
  document.documentElement.setAttribute('data-oc-theme', 'overclock-dark');
  await siteHeader.start(new URL('https://codeforces.com/'));
  // happy-dom has no popovers, so the menu gets the event that fills it.
  const opening = Object.assign(new Event('beforetoggle'), { newState: 'open' });
  document.querySelector('.oc-account + [role="menu"]')?.dispatchEvent(opening);
  const { root } = problemHead({
    problem: parseProblemRoute('/problemset/problem/4/A'),
    settings: DEFAULT_SETTINGS,
  } as Parameters<typeof problemHead>[0]);
  const nameOf = (node: Element): string => node.getAttribute('aria-label') ?? node.textContent.trim();
  const buttons = (place: string, scope: ParentNode, selector: string): string[] =>
    [...scope.querySelectorAll<HTMLElement>(selector)]
      .filter((node) => !node.hidden)
      .map((node) => `${place}: ${nameOf(node)}`);
  const switchedOff = flagsOnPage();
  const rows = [
    ...pageActions({
      page: { kind: 'problem', base: '/contest/4', idx: 'A' } as Parameters<typeof pageActions>[0]['page'],
      lastFail: { id: 1, key: '4A', passed: 1 } as unknown as Parameters<typeof pageActions>[0]['lastFail'],
      editorialHref: null,
      stepProblem: () => undefined,
      switchedOff,
    }),
    ...commands({
      settings: { ...DEFAULT_SETTINGS, theme: 'overclock-dark' },
      switchedOff,
      handle: 'someone',
      rating: 0,
      problems: null,
      solved: new Set(),
      openThemes: () => undefined,
    }),
    noteItem({ problems: null } as PaletteData, NOTE_WITHOUT_PAGE as Parameters<typeof noteItem>[1], 0),
  ];
  return new Set([
    ...buttons('bar', document, '.oc-bar a, .oc-tools > button'),
    ...buttons('account menu', document, '.oc-barmenu__item'),
    ...buttons('Classic menu', document, '.main-menu-list button'),
    ...buttons('problem', root, 'button:not(.oc-favourite)'),
    // The command of a setting stays: it opens the row of Customize, which says that it is off.
    ...rows
      .filter(({ info, kind }) => !info && kind !== 'Setting')
      .map(({ name, title }) => `palette: ${name ?? title}`),
    ...shortcutHelp()
      .filter(({ keys }) => keys)
      .map(({ title }) => `keys: ${title}`),
  ]);
}

/** The entries that must leave with each feature. */
const ENTRIES: Readonly<Record<string, readonly string[]>> = {
  'feature:settings-panel': [
    'bar: Customize Overclock',
    'account menu: Customize Overclock',
    'Classic menu: Customize Overclock',
    'palette: Customize Overclock',
    'palette: Home logo',
  ],
  'feature:command-palette': ['bar: Jump to'],
  'feature:notes-view': ['account menu: Notes', 'palette: Notes', 'palette: Lost'],
  'feature:practice-view': [
    'bar: Practice',
    'account menu: My practice',
    'palette: My practice',
    'keys: My practice: recent contests and problems',
  ],
  'feature:problem-desk': [
    'palette: Problem layout: Column',
    'palette: Problem layout: Desk',
    'palette: Problem layout: Bench',
    'keys: Layout: Column, or the split used last',
  ],
  'feature:zen-mode': ['problem: Zen', 'palette: Zen mode', 'keys: Zen mode: only the statement'],
  'setting:zenMode': ['problem: Zen', 'palette: Zen mode'],
  'feature:practice-timer': ['problem: Add a note'],
  'feature:problem-page': ['palette: Write and submit', 'palette: Run samples', 'keys: Write and submit'],
  'feature:live-verdict': ['palette: Last failed test'],
  'feature:full-screen': ['palette: Toggle full screen', 'keys: Full screen on and off'],
  'feature:problem-peek': ['keys: Next and previous row', 'keys: Read the statement of the selected row'],
  'feature:site-header': ['palette: Customize tabs'],
};

describe('the entries of a feature that a remote flag keeps off', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    Object.assign(fakeBrowser.storage.local, {
      getKeys: async () => Object.keys(await fakeBrowser.storage.local.get(null)),
    });
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly observe = vi.fn();
        readonly unobserve = vi.fn();
        readonly disconnect = vi.fn();
      },
    );
  });
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-oc-theme');
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(Object.entries(ENTRIES))('leave every place with %s', async (flag, entries) => {
    const on = await entriesWith('');
    expect(entries.filter((entry) => !on.has(entry))).toEqual([]);
    const off = await entriesWith(flag);
    expect(entries.filter((entry) => off.has(entry))).toEqual([]);
  });

  it('leave alone: a flag of one feature takes no entry of another', async () => {
    const on = await entriesWith('');
    for (const flag of ['feature:settings-panel', 'feature:notes-view', 'feature:zen-mode']) {
      const off = await entriesWith(flag);
      const others = Object.entries(ENTRIES)
        .filter(([name]) => name !== flag && name !== 'setting:zenMode')
        .flatMap(([, entries]) => entries)
        .filter((entry) => on.has(entry));
      expect(others.filter((entry) => !off.has(entry))).toEqual([]);
    }
  });
});
