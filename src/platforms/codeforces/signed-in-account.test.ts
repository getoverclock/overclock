import '@@/tools/test-setup/popover-methods';

import { createCommandPalette } from './features/command-palette/palette';
import { fetchNow, inBackground } from './request-pace';
import {
  AccountChanged,
  hasAccountChanged,
  knownHandle,
  onAccountChanged,
  rememberHandle,
  watchSignedInAccount,
} from './signed-in-account';

const HANDLE_KEY = 'oc-bar-handle';

const header = (handle: string): string =>
  `<div id="header"><div class="lang-chooser">${handle ? `<a href="/profile/${handle}">${handle}</a>` : '<a href="/enter">Enter</a>'}</div></div>`;

/** What this tab hears when another tab shows a page of `handle`. */
function otherTabShows(handle: string): void {
  localStorage.setItem(HANDLE_KEY, handle);
  window.dispatchEvent(new StorageEvent('storage', { key: HANDLE_KEY, newValue: handle }));
}

const arrivedBy = (type: string): void => {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as unknown as PerformanceEntry]);
};

describe('the signed-in account', () => {
  const changed = vi.fn();
  const fetchMock = vi.fn(() => Promise.resolve(new Response('')));

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  beforeAll(async () => {
    document.body.innerHTML = header('Alice');
    await watchSignedInAccount();
    onAccountChanged(changed);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = header('Alice');
    otherTabShows('Alice');
    changed.mockClear();
    fetchMock.mockClear();
  });

  it('is left by each page for the other tabs', () => {
    expect(localStorage.getItem(HANDLE_KEY)).toBe('Alice');
    expect(hasAccountChanged()).toBe(false);
    expect(document.querySelector('.oc-reload-notice')).toBeNull();
  });

  it.each(['bob', ''])('hides what is personal and asks for a reload when another tab shows "%s"', (handle) => {
    otherTabShows(handle);
    expect(hasAccountChanged()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(document.documentElement.hasAttribute('data-oc-other-account')).toBe(true);
    expect(document.querySelector('.oc-reload-notice')?.textContent).toContain('Reload the page');
  });

  it('sends nothing from the page of the account before', async () => {
    otherTabShows('bob');
    await expect(fetchNow('/data/submit')).rejects.toBeInstanceOf(AccountChanged);
    await expect(inBackground(() => fetch('/x'))).rejects.toBeInstanceOf(AccountChanged);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes the open palette and opens no other', async () => {
    const palette = createCommandPalette({ kind: 'home' } as never);
    await palette.show();
    expect(palette.isOpen()).toBe(true);
    otherTabShows('bob');
    expect(palette.isOpen()).toBe(false);
    await palette.show();
    expect(palette.isOpen()).toBe(false);
  });

  it('is quiet about the same account in other letters, and comes back with it', () => {
    otherTabShows('alice');
    expect(hasAccountChanged()).toBe(false);
    otherTabShows('bob');
    otherTabShows('Alice');
    expect(hasAccountChanged()).toBe(false);
    expect(document.documentElement.hasAttribute('data-oc-other-account')).toBe(false);
    expect(document.querySelector('.oc-reload-notice')).toBeNull();
  });

  it('is compared again when the browser brings a kept page back, which hears no storage event', () => {
    localStorage.setItem(HANDLE_KEY, 'bob');
    expect(hasAccountChanged()).toBe(false);
    window.dispatchEvent(new Event('pageshow'));
    expect(hasAccountChanged()).toBe(true);
  });

  it('is not taken from a page of the Back button, which can be older than the change', () => {
    localStorage.setItem(HANDLE_KEY, 'bob');
    arrivedBy('back_forward');
    rememberHandle('Alice');
    expect(localStorage.getItem(HANDLE_KEY)).toBe('bob');
    arrivedBy('reload');
    rememberHandle('Alice');
    expect(localStorage.getItem(HANDLE_KEY)).toBe('Alice');
  });

  it('comes from the header of the page before the one named last', () => {
    localStorage.setItem(HANDLE_KEY, 'bob');
    expect(knownHandle()).toBe('Alice');
    document.body.innerHTML = header('');
    expect(knownHandle()).toBe('');
    document.body.innerHTML = '';
    expect(knownHandle()).toBe('bob');
  });
});
