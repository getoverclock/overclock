/** An update and another account can both ask for a reload. One notice does, because one reload solves both. */
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { isExtensionGone, watchExtensionContext } from '@/core/features/extension-context';

import { HANDLE_KEY, hasAccountChanged, watchSignedInAccount } from './signed-in-account';

const { id } = fakeBrowser.runtime;
const notices = (): string[] =>
  [...document.querySelectorAll('.oc-reload-notice span')].map((node) => node.textContent);
const updateExtension = (): void => {
  Object.assign(fakeBrowser.runtime, { id: undefined });
  isExtensionGone();
};
const otherTabShows = (handle: string): void => {
  localStorage.setItem(HANDLE_KEY, handle);
  window.dispatchEvent(new StorageEvent('storage', { key: HANDLE_KEY, newValue: handle }));
};
const dismiss = (): void => {
  document.querySelector<HTMLElement>('.oc-reload-notice-close')?.click();
};

describe('the notice of a page whose account and whose extension changed', () => {
  beforeAll(async () => {
    document.body.innerHTML =
      '<div id="header"><div class="lang-chooser"><a href="/profile/Alice">Alice</a></div></div>';
    await watchSignedInAccount();
  });
  beforeEach(() => {
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
  });
  afterEach(() => {
    while (notices().length > 0) dismiss();
    Object.assign(fakeBrowser.runtime, { id });
    otherTabShows('Alice');
  });

  it('speaks of the update when the account changed first', () => {
    otherTabShows('bob');
    expect(notices()).toEqual([expect.stringContaining('account changed')]);
    updateExtension();
    expect(notices()).toEqual([expect.stringContaining('Overclock was updated')]);
    expect(hasAccountChanged()).toBe(true);
  });

  it('speaks of the update when the account changed later, also after it was closed', () => {
    updateExtension();
    otherTabShows('bob');
    expect(notices()).toEqual([expect.stringContaining('Overclock was updated')]);
    otherTabShows('Alice');
    dismiss();
    otherTabShows('bob');
    expect(notices()).toEqual([expect.stringContaining('Overclock was updated')]);
  });
});
