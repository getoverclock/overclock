/** Who is signed in, as far as this browser knows without asking Codeforces: every page with a header leaves its handle. */
import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import { isExtensionGone, onExtensionGone, showReloadNotice } from '@/core/features/extension-context';

import { currentHandle } from './session';

/** The site's own `localStorage`: a page reads it before its header is parsed, and other tabs hear of a change. */
export const HANDLE_KEY = 'oc-bar-handle';

/** The handle that the last page with a header named: empty when signed out, null when no page said it yet. */
export function lastNamedHandle(): string | null {
  try {
    return localStorage.getItem(HANDLE_KEY);
  } catch {
    // The site may block storage.
    return null;
  }
}

const HEADER = '#header .lang-chooser';

/** The Back button shows a page as it was, with the account of that time. */
const isPageOfEarlier = (): boolean => {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return navigation?.type === 'back_forward';
};

/** Keeps the handle of this page for the pages and tabs after it. */
export function rememberHandle(handle: string): void {
  if (isPageOfEarlier() && lastNamedHandle() !== null) return;
  try {
    // An empty entry says "signed out", which no entry does not.
    if (localStorage.getItem(HANDLE_KEY) !== handle) localStorage.setItem(HANDLE_KEY, handle);
  } catch {
    // The site may block storage; the pages without a header then show nobody.
  }
}

/** The handle of this page, or while its header is not parsed, and on a page without one, the one named last. */
export const knownHandle = (): string =>
  currentHandle() ||
  (document.readyState !== 'loading' && document.querySelector(HEADER) ? '' : (lastNamedHandle() ?? ''));

/** On `html` while another account is signed in than the one this page was made for. Styles then hide what is personal. */
const OTHER_ACCOUNT_ATTRIBUTE = 'data-oc-other-account';

let notice: HTMLElement | null = null;
const listeners = new Set<() => void>();

/**
 * True when another tab showed another account, or none, since this page came. Its session is then not the one of the
 * person whose name stands here, so nothing may be sent from it. Read from the page, because a script that the tab loads
 * later has its own copy of this module.
 */
export const hasAccountChanged = (): boolean => document.documentElement.hasAttribute(OTHER_ACCOUNT_ATTRIBUTE);

/** Calls `listener` each time the account changes under this page. */
export function onAccountChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export class AccountChanged extends Error {
  constructor() {
    super('The signed-in account changed. Reload the page.');
  }
}

export function showAccountNotice(): void {
  // One reload solves both, so one notice asks for it, and the one of an update also says which text to copy first.
  if (document.querySelector('.oc-reload-notice')) return;
  if (isExtensionGone()) {
    showReloadNotice();
    return;
  }
  notice = el('div', { class: 'oc oc-reload-notice', role: 'status' }, [
    el('span', {}, 'The signed-in account changed in another tab. Reload the page to go on.'),
    el(
      'button',
      {
        class: 'oc-btn oc-btn-primary',
        onclick: () => {
          location.reload();
        },
      },
      'Reload',
    ),
    el(
      'button',
      {
        class: 'oc-btn oc-btn-ghost oc-reload-notice-close',
        'aria-label': 'Dismiss',
        title: 'Dismiss',
        onclick: () => {
          notice?.remove();
        },
      },
      '×',
    ),
  ]);
  document.body.append(notice);
}

function compareAccounts(): void {
  const own = currentHandle();
  const named = lastNamedHandle();
  // A page of nobody holds nothing personal.
  const isNow = !!own && named !== null && named.toLowerCase() !== own.toLowerCase();
  if (isNow === hasAccountChanged()) return;
  document.documentElement.toggleAttribute(OTHER_ACCOUNT_ATTRIBUTE, isNow);
  if (!isNow) {
    notice?.remove();
    return;
  }
  showAccountNotice();
  for (const listener of [...listeners]) listener();
}

/**
 * Notices that the person signed out or in with another account in another tab, by what that tab left in the storage of
 * the site. Asks Codeforces nothing. A page from the Back button compares when it comes back.
 */
export async function watchSignedInAccount(): Promise<void> {
  if (window.top !== window) return;
  await whenDocumentReady();
  if (document.querySelector(HEADER)) rememberHandle(currentHandle());
  onExtensionGone(() => notice?.remove());
  compareAccounts();
  window.addEventListener('storage', (event) => {
    if (event.key === HANDLE_KEY || event.key === null) compareAccounts();
  });
  window.addEventListener('pageshow', compareAccounts);
  document.addEventListener('visibilitychange', compareAccounts);
}
