import { fakeBrowser } from 'wxt/testing/fake-browser';

import { settingRows, SettingsSections } from '@/platforms/codeforces/settings-ui/settings-sections';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { siteHeader } from '.';
import { mountClassicNotesEntry } from './classic-notes-entry';

vi.mock('@/platforms/codeforces/api/queries', () => ({
  getUserInfo: vi.fn(() => Promise.resolve({ value: { handle: 'someone', avatar: '' } })),
}));

const PAGE = `
  <div id="body"><div id="header"><div class="lang-chooser"><div></div><div>
    <a href="/profile/someone">someone</a> | <a href="/abc/logout">Logout</a>
  </div></div></div>
  <div class="menu-box"><ul class="menu-list main-menu-list"><li><a href="/">Home</a></li></ul></div>
  <div id="pageContent"></div></div><div id="footer"></div>`;

/** Draws the top bar while `flags` hold, and gives its tabs and the rows of its account menu. */
async function entriesWith(flags: string): Promise<{ tabs: string[]; menu: string[] }> {
  localStorage.setItem('oc-flags', flags);
  document.body.innerHTML = PAGE;
  await siteHeader.start(new URL('https://codeforces.com/'));
  // happy-dom has no popovers, so the menu gets the event that fills it.
  const opening = Object.assign(new Event('beforetoggle'), { newState: 'open' });
  document.querySelector('.oc-account + [role="menu"]')?.dispatchEvent(opening);
  const texts = (selector: string): string[] =>
    [...document.querySelectorAll(selector)].map((node) => node.textContent.trim());
  return { tabs: texts('.oc-bar a'), menu: texts('.oc-barmenu__item') };
}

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
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('leave the top bar and the account menu', async () => {
    const on = await entriesWith('');
    expect(on.tabs).toContain('Practice');
    expect(on.menu).toEqual(expect.arrayContaining(['My practice', 'Notes']));
    const off = await entriesWith('feature:practice-view feature:notes-view');
    expect(off.tabs).not.toContain('Practice');
    expect(off.menu).toContain('Profile');
    expect(off.menu).not.toContain('My practice');
    expect(off.menu).not.toContain('Notes');
  });

  it('leave the palette and stay as a disabled row of Customize: submitting from VS Code', async () => {
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
    const label = 'Submit from VS Code';
    const draw = async (off: ReadonlySet<string>): Promise<{ inPalette: boolean; rows: (boolean | undefined)[] }> => {
      const sections = new SettingsSections(DEFAULT_SETTINGS, {
        notifications: { isGranted: () => Promise.resolve(true), request: null },
        backup: { openExport: () => undefined, openImport: () => undefined },
        switchedOff: off,
        onSaved: () => undefined,
      });
      const nodes = (await sections.moreSections()).flatMap((node) => [...node.querySelectorAll('.oc-settings__row')]);
      return {
        // The palette makes its setting commands from this list alone.
        inPalette: settingRows(DEFAULT_SETTINGS, off).some((row) => row.label === label),
        rows: nodes.filter((row) => row.textContent.includes(label)).map((row) => row.querySelector('input')?.disabled),
      };
    };
    expect(await draw(new Set())).toEqual({ inPalette: true, rows: [false] });
    expect(await draw(new Set(['feature:editor-submit']))).toEqual({ inPalette: false, rows: [true] });
  });

  it('leave the main menu of Classic', async () => {
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('4A')]: { text: 'Even', t: 1, name: 'A. Watermelon' } });
    localStorage.setItem('oc-flags', 'feature:notes-view');
    const item = document.createElement('li');
    await mountClassicNotesEntry(item);
    expect(item.childElementCount).toBe(0);
  });
});
