import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { onPageEvent } from '@/platforms/codeforces/page-events';
import { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { getSettings } from '@/settings/settings';

import { commandPalette } from '.';
import { shortcutHelp } from './shortcut-help';

/** Answers `:popover-open` itself: happy-dom has no popover support. */
function showPopover(kind: 'auto' | 'manual', role: string): void {
  const node = document.createElement('div');
  node.setAttribute('popover', kind);
  node.setAttribute('role', role);
  node.textContent = role;
  document.body.append(node);
  const matches = node.matches.bind(node);
  Object.defineProperty(node, 'matches', {
    value: (selector: string) => selector === ':popover-open' || matches(selector),
  });
}

function press(key: string): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

const pressSlash = (): boolean => press('/');

// One listener per page, so both groups share the page of the first one.
beforeAll(async () => {
  await commandPalette.start(new URL('https://codeforces.com/contests'));
});

describe('the "g" shortcuts on every page (U-81)', () => {
  const page = { href: '', pathname: '/contests' };

  beforeEach(() => {
    page.href = '';
    vi.stubGlobal('location', page);
    document.body.innerHTML = '<div class="lang-chooser"><a href="/profile/me">me</a></div>';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['p', '/problemset'],
    ['o', '/contests'],
    ['u', '/profile/me'],
  ])('opens a page for g %s', (key, href) => {
    press('g');
    expect(press(key)).toBe(true);
    expect(page.href).toBe(href);
  });

  it('does nothing for an unknown second key, and the key after it starts anew', () => {
    press('g');
    expect(press('x')).toBe(false);
    expect(press('p')).toBe(false);
    expect(page.href).toBe('');
  });

  it('opens My practice for g r and nothing else', () => {
    const opened = vi.fn();
    const stop = onPageEvent('oc-open-practice', opened);
    press('g');
    expect(press('p')).toBe(true);
    expect(opened).not.toHaveBeenCalled();
    page.href = '';
    press('g');
    expect(press('r')).toBe(true);
    expect(opened).toHaveBeenCalledOnce();
    expect(page.href).toBe('');
    stop();
  });

  it('leaves g r to the page and out of the shortcut list while a flag keeps My practice off', () => {
    const listed = (): boolean => shortcutHelp().some(({ keys }) => keys?.join(' ') === 'g r');
    expect(listed()).toBe(true);
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    localStorage.setItem('oc-flags', 'feature:practice-view');
    press('g');
    expect(press('r')).toBe(false);
    expect(listed()).toBe(false);
    localStorage.removeItem('oc-flags');
    vi.unstubAllEnvs();
  });

  it('opens no profile for a signed-out visitor', () => {
    document.body.replaceChildren();
    press('g');
    expect(press('u')).toBe(false);
    expect(page.href).toBe('');
  });
});

describe('Ctrl K', () => {
  it('has the focus in the field before the next key, whatever storage does, so no typed letter is lost', async () => {
    fakeBrowser.reset();
    // Every page reads the settings once before the shortcut works.
    await getSettings();
    const never = (): Promise<never> => new Promise(() => undefined);
    vi.spyOn(fakeBrowser.storage.sync, 'get').mockImplementation(never);
    vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation(never);
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(never);
    const open = (): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    };
    open();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement?.matches('.oc-palette input')).toBe(true);
    open();
    vi.restoreAllMocks();
  });
});

describe('the / shortcut', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ status: 'OK', result: { problems: [], problemStatistics: [] } })),
        ),
      ),
    );
    document.body.innerHTML = '';
  });

  it('waits while a dialog is open', () => {
    const dialog = document.createElement('dialog');
    dialog.textContent = 'dialog';
    document.body.append(dialog);
    dialog.show();
    expect(pressSlash()).toBe(false);
  });

  it('waits while a modal dialog or the solutions viewer is open', () => {
    const dialog = document.createElement('dialog');
    dialog.textContent = 'dialog';
    document.body.append(dialog);
    dialog.showModal();
    expect(pressSlash()).toBe(false);
    dialog.close();
    const viewer = document.createElement('dialog');
    viewer.className = 'oc oc-dialog oc-solview';
    viewer.textContent = 'solution';
    document.body.append(viewer);
    viewer.showModal();
    expect(pressSlash()).toBe(false);
  });

  it('opens the palette while a side sheet is open, since the page beside the sheet stays usable', () => {
    const sheet = openSideSheet({ title: 'Problem', body: 'statement' });
    expect(pressSlash()).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    sheet.close();
  });

  it('waits while a menu popover is open', () => {
    showPopover('auto', 'menu');
    expect(pressSlash()).toBe(false);
  });

  it('opens the palette while only a hover card and a tooltip show', () => {
    showPopover('manual', 'dialog');
    showPopover('manual', 'tooltip');
    expect(pressSlash()).toBe(true);
  });
});
