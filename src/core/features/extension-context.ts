/**
 * When the extension is reloaded, updated or turned off, the script that already runs in an open tab loses it:
 * every `browser.*` call then throws "Extension context invalidated". The page itself keeps working. This module
 * notices the loss, stops the old script from touching the extension, and asks the user to reload the page,
 * which starts the new script.
 */
import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';

import { el } from '@/core/dom/create-element';
import { shortcutKey } from '@/core/dom/keyboard';
import { isKeptForReload, keepAllTextsNow, onTextKeptForReload, textsAfterReload } from '@/core/features/reload-text';

let context: ContentScriptContext | undefined;
let notice: HTMLElement | undefined;
let noticeText: HTMLElement | undefined;
let reloadButton: HTMLButtonElement | undefined;
let unkeptText = '';
let layerWatch: MutationObserver | undefined;
/** The open dialogs that lie over the page, the newest last. */
let layers: HTMLDialogElement[] = [];

const BLOCKED_EVENTS = ['pointerdown', 'mousedown', 'click', 'keydown', 'input', 'change', 'submit'] as const;
const OWN_ELEMENT = '.oc, [class^="oc-"], [class*=" oc-"]';
/** A box of the site that has a class of ours. What stands in it is ours only inside a nearer element of ours. */
const SITE_BOX = '[class*="oc-native-"]';
/** A control that goes on without the extension: its handlers touch nothing but the page. The value is its name. */
const WORKS_ALONE = '[data-oc-works-alone]';
/** `data-oc-holds-control` is on a host whose shadow root holds one control: no rule and no look of the page gets in. */
const CONTROL = 'a[href], button, input, select, textarea, label, summary, [role="button"], [data-oc-holds-control]';
/** A control that needs the extension and is switched off without it. */
const OFF = 'data-oc-off';
/** The look of it, as a class, because a rule for the attribute alone could reach a control of the site in Classic. */
const LOOKS_OFF = 'oc-off';
const TEXT_FIELD =
  'textarea, input:not([type]), input:is([type="text"], [type="search"], [type="number"], [type="url"])';
const PAGE_FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/** An update tells an open page nothing, so the page looks. It costs no request and no read of storage. */
const LOOK_EVERY_MS = 2000;
/** In the page, because every script of a tab has its own copy of this module. */
const GONE_EVENT = 'oc-extension-gone';
/** Keys whose shortcut goes on without the extension. */
const keysThatWorkAlone = new Set<string>();
/** The text fields of the site that the person typed in. */
const typedInSite = new Set<HTMLTextAreaElement>();

/**
 * Starts watching. Call once, first thing in the content script. `unkept` matches a form with text that is not kept over
 * a reload; the notice then asks to copy it.
 */
export function watchExtensionContext(ctx: ContentScriptContext, unkept: string): void {
  context = ctx;
  unkeptText = unkept;
  const look = (): void => {
    if (document.visibilityState === 'visible') isExtensionGone();
  };
  const looking = setInterval(look, LOOK_EVERY_MS);
  ctx.onInvalidated(() => {
    clearInterval(looking);
    showReloadNotice();
    document.dispatchEvent(new Event(GONE_EVENT));
    switchOffWhatNeedsExtension();
  });
  document.addEventListener(
    'input',
    ({ target }) => {
      if (target instanceof HTMLTextAreaElement && !isOwnElement(target)) typedInSite.add(target);
    },
    { capture: true, passive: true },
  );
  // The person writes on beside the open notice, so what it says about the texts follows them.
  onTextKeptForReload(() => {
    refreshNotice();
  });
  for (const type of BLOCKED_EVENTS) window.addEventListener(type, stopOverclockInput, true);
  document.addEventListener('visibilitychange', look);
  // The browser can bring back a whole page from before the update.
  window.addEventListener('pageshow', look);
}

/** Calls `listener` once this tab's script has lost the extension. Returns how to stop waiting for that. */
export function onExtensionGone(listener: () => void): () => void {
  const onGone = (): void => {
    // A script of the page can send this event too.
    if (!isExtensionGone()) return;
    stop();
    listener();
  };
  const stop = (): void => {
    document.removeEventListener(GONE_EVENT, onGone);
  };
  document.addEventListener(GONE_EVENT, onGone);
  return stop;
}

/**
 * True once this tab's script has lost the extension. Code that reaches the extension without a click (timers,
 * tab and page events) checks it first. Reading it also stops the timers and listeners WXT tracks. A script that the tab
 * loads later (`src/entrypoints/notes-view.ts`) has its own copy of this module without a context, and asks the browser.
 */
export function isExtensionGone(): boolean {
  if (context) return context.isInvalid;
  return (browser as Partial<typeof browser> | undefined)?.runtime?.id === undefined;
}

/** Lets the shortcut `key` (a letter in lower case) work on after an update. Its handler must need only the page. */
export function letKeyWorkAlone(key: string): void {
  keysThatWorkAlone.add(key);
}

const worksAlone = (control: Element | null): boolean =>
  (control?.closest(WORKS_ALONE)?.getAttribute('data-oc-works-alone') ?? 'false') !== 'false';

/**
 * Shows which controls no longer work, also those that are drawn later. A control without a mark is off, so a new one
 * that nobody thought about says why it does nothing instead of being dead.
 */
function switchOffWhatNeedsExtension(): void {
  const judge = (control: Element): void => {
    if (control.matches('label, summary')) return;
    const isOff =
      isOwnElement(control) &&
      !worksAlone(control) &&
      !control.closest('.oc-reload-notice') &&
      !isLinkOfSite(control) &&
      !leadsSomewhere(control);
    if (isOff === control.hasAttribute(OFF)) return;
    control.toggleAttribute(OFF, isOff);
    control.classList.toggle(LOOKS_OFF, isOff);
    if (isOff) control.setAttribute('aria-disabled', 'true');
    else control.removeAttribute('aria-disabled');
    // What the person wrote stays, and can be copied.
    if (control.matches(TEXT_FIELD)) control.toggleAttribute('readonly', isOff);
  };
  const judgeAll = (root: Element): void => {
    if (root.matches(CONTROL)) judge(root);
    for (const control of root.querySelectorAll(CONTROL)) judge(control);
  };
  judgeAll(document.documentElement);
  new MutationObserver((changes) => {
    for (const { type, target, addedNodes } of changes) {
      if (type === 'attributes') judgeAll(target as Element);
      for (const node of addedNodes) if (node instanceof Element && node.isConnected) judgeAll(node);
    }
  }).observe(document, { subtree: true, childList: true, attributeFilter: ['data-oc-works-alone'] });
}

/** Keeps a click or key on Overclock's own controls from reaching handlers that would call the lost extension. */
function stopOverclockInput(event: Event): void {
  if (!isExtensionGone()) return;
  const target = event.target instanceof Element ? event.target : null;
  // Icons of ours stand inside controls of the site, so the control decides and not the icon.
  const pressed = target?.closest(CONTROL) ?? target;
  if (pressed?.closest('.oc-reload-notice')) return;
  if (worksAlone(pressed)) return;
  // Esc and a press beside a dialog only close, and a layer that cannot be closed blocks the page.
  if (event instanceof KeyboardEvent ? event.key === 'Escape' : target instanceof HTMLDialogElement) return;
  const own = isOwnElement(pressed);
  const typingInPage = event.type === 'keydown' && !own && !!target?.closest(PAGE_FIELD);
  if (!own && (event.type !== 'keydown' || typingInPage)) return;
  if (event instanceof KeyboardEvent && isKeyOfPage(event, target, own)) return;
  if (isLinkOfSite(pressed)) return;
  event.stopImmediatePropagation();
  // The browser opens a list and moves a slider by itself, and nothing would come of the choice.
  const changesByItself = own && pressed?.matches(`select[${OFF}], input[type="range"][${OFF}]`);
  if (changesByItself && (event.type === 'mousedown' || (event instanceof KeyboardEvent && event.key !== 'Tab')))
    event.preventDefault();
  // The browser follows a link by itself: only our own handlers have to stay out.
  if (own && event.type === 'click' && !leadsSomewhere(pressed)) {
    event.preventDefault();
    // A closed notice comes back: a button that does nothing needs a reason.
    showReloadNotice();
  }
}

/** A key that needs no extension: a shortcut that said so, a press on a control of the site, a way through a menu. */
function isKeyOfPage(event: KeyboardEvent, target: Element | null, own: boolean): boolean {
  if (keysThatWorkAlone.has(shortcutKey(event).toLowerCase()) && !target?.closest(PAGE_FIELD)) return true;
  if (!own) return (event.key === 'Enter' || event.key === ' ') && !!target?.closest(CONTROL);
  return /^(?:Arrow|Home$|End$)/.test(event.key) && !!target?.closest('[role="menu"]');
}

/** A link of Codeforces that its own script answers. It can stand inside an element of ours. */
const isLinkOfSite = (control: Element | null): boolean =>
  control instanceof HTMLAnchorElement &&
  (control.hasAttribute('onclick') || /^(?:javascript:|#$)/i.test(control.getAttribute('href') ?? ''));

/** False for a link to a view that Overclock draws over this page, such as `#oc-practice`. */
function leadsSomewhere(control: Element | null): boolean {
  if (!(control instanceof HTMLAnchorElement) || !control.hasAttribute('href')) return false;
  const isThisPage = control.href.split('#')[0] === location.href.split('#')[0];
  return !isThisPage || !control.hash.startsWith('#oc-');
}

function isOwnElement(target: Element | null): boolean {
  const own = target?.closest(OWN_ELEMENT);
  if (!own || own === document.documentElement || own === document.body || own.matches(SITE_BOX)) return false;
  // A form of the site can stand in a box of ours, and a field of its form in a part of ours. It sends by itself.
  const form = target?.closest('form[action]');
  return !form || form === own || !(own.contains(form) || target?.hasAttribute('name'));
}

/** Promises a text back only when this tab holds it, and names the copy to make when it does not. */
function reloadWords(): string {
  const texts = textsAfterReload();
  return [
    'Overclock was updated or turned off. Reload the page to go on.',
    texts === 'lost' ? 'Copy your text first: this browser could not keep it.' : '',
    document.querySelector(unkeptText) ? 'Copy your message first: Overclock never keeps messages.' : '',
    hasUnkeptTextOfSite() ? 'Copy what you wrote in the form of Codeforces first.' : '',
    texts === 'kept' ? 'After an update, the code, notes and comments you wrote here are back.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

const hasUnkeptTextOfSite = (): boolean =>
  [...typedInSite].some((field) => field.isConnected && field.value.trim() !== '' && !isKeptForReload(field.value));

/**
 * Loads the page again when no typed text is lost by that. Else the notice says what to copy first, and only its own
 * button goes on. Tells whether the page goes.
 */
export function reloadUnlessTextIsLost(): boolean {
  keepAllTextsNow();
  if (textsAfterReload() === 'lost' || document.querySelector(unkeptText) || hasUnkeptTextOfSite()) {
    showReloadNotice();
    refreshNotice();
    if (reloadButton) reloadButton.textContent = RELOAD_ANYWAY;
    return false;
  }
  location.reload();
  return true;
}

const RELOAD_ANYWAY = 'Reload anyway';

function refreshNotice(): void {
  const words = reloadWords();
  if (!notice || !noticeText || noticeText.textContent === words) return;
  notice.setAttribute('role', 'status');
  noticeText.textContent = words;
  if (reloadButton) reloadButton.textContent = 'Reload';
}

/** Asks the person to load the page again. An update and a switched off extension look the same from here. */
export function showReloadNotice(): void {
  if (notice) {
    placeNotice();
    return;
  }
  noticeText = el('span', {}, reloadWords());
  reloadButton = el(
    'button',
    {
      class: 'oc-btn oc-btn-primary',
      onclick: ({ currentTarget }) => {
        if ((currentTarget as HTMLElement).textContent === RELOAD_ANYWAY) location.reload();
        else reloadUnlessTextIsLost();
      },
    },
    'Reload',
  );
  notice = el('div', { class: 'oc oc-reload-notice', role: 'status' }, [
    noticeText,
    reloadButton,
    el(
      'button',
      {
        class: 'oc-btn oc-btn-ghost oc-reload-notice-close',
        'aria-label': 'Dismiss',
        title: 'Dismiss',
        onclick: () => {
          layerWatch?.disconnect();
          layers = [];
          notice?.remove();
          notice = undefined;
        },
      },
      '×',
    ),
  ]);
  placeNotice();
  layerWatch = new MutationObserver(placeNotice);
  layerWatch.observe(document, { subtree: true, childList: true, attributeFilter: ['open'] });
}

/**
 * Keeps the notice where it can be pressed. An open dialog of ours covers the page and makes the rest of it dead, so the
 * notice goes into the newest one, and back when that closes. It never goes into a dialog of the site.
 */
function placeNotice(): void {
  if (!notice) return;
  const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((dialog) =>
    dialog.matches(':modal, :popover-open'),
  );
  layers = [...layers.filter((dialog) => open.includes(dialog)), ...open.filter((dialog) => !layers.includes(dialog))];
  const newest = layers.at(-1);
  const place = newest?.classList.contains('oc') ? newest : document.body;
  if (notice.parentElement === place) return;
  // A screen reader has read it. As a new status in the page it would be read again.
  if (notice.parentElement) notice.removeAttribute('role');
  place.append(notice);
}
