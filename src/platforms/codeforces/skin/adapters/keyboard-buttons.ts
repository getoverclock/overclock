import type { SkinAdapter } from './adapter';

const wired = new WeakSet<HTMLElement>();

/** Gives a clickable element that Codeforces drew without a button the keyboard part of one: Tab, Enter and Space. */
function wireAsButton(element: HTMLElement, syncExpanded: () => void): void {
  if (wired.has(element)) return;
  wired.add(element);
  element.tabIndex = 0;
  element.setAttribute('role', 'button');
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    element.click();
  });
  element.addEventListener('click', () => {
    queueMicrotask(syncExpanded);
  });
  syncExpanded();
}

/** A post's spoiler title opens its spoiler from the keyboard and says whether it is open. */
export const spoilerTitleButton: SkinAdapter = {
  name: 'spoiler-title-button',
  selector: '.spoiler > b.spoiler-title',
  reason: 'Codeforces draws a spoiler title as bold text with a click handler, outside the tab order.',
  looks: 'all',
  adapt(element) {
    wireAsButton(element, () => {
      element.setAttribute('aria-expanded', String(element.parentElement?.classList.contains('spoiler-open') ?? false));
    });
  },
};

/** The cross that hides a message of the site, or the note on a changed statement, works from the keyboard. */
export const noticeCloseButton: SkinAdapter = {
  name: 'notice-close-button',
  selector: 'span.infobar-close, span.diff-notifier-close',
  reason: 'Codeforces draws the cross as plain text with a click handler, outside the tab order and without a name.',
  looks: 'all',
  adapt(element) {
    element.setAttribute('aria-label', 'Close message');
    wireAsButton(element, () => undefined);
  },
};

/** The cross of a popup is a link around a picture, so it needs only its name. */
export const popupCloseName: SkinAdapter = {
  name: 'popup-close-name',
  selector: '#facebox a.close',
  reason: 'Codeforces draws the cross as a link around a picture without a text for it.',
  looks: 'all',
  adapt(element) {
    element.setAttribute('aria-label', 'Close');
  },
};

/** The cross of a toast, of the drafts and of a large photo works from the keyboard. */
export const popupCloseButton: SkinAdapter = {
  name: 'popup-close-button',
  selector: '#jGrowl div.close, div.drafts-popup > div.drafts-close, #cboxClose',
  reason: 'Codeforces draws the cross as a block with a click handler, outside the tab order and without a name.',
  looks: 'all',
  adapt(element) {
    element.setAttribute('aria-label', 'Close');
    wireAsButton(element, () => undefined);
  },
};

/** "Close all" of the toasts and "Use it" of a draft work from the keyboard. */
export const popupTextButton: SkinAdapter = {
  name: 'popup-text-button',
  selector: '#jGrowl div.jGrowl-closer, div.drafts-popup span.drafts-button',
  reason: 'Codeforces draws both as plain text with a click handler, outside the tab order.',
  looks: 'all',
  adapt(element) {
    wireAsButton(element, () => undefined);
  },
};

/**
 * The catalog's Hide Posts, Show Posts and Filter by Time icons work from the keyboard; the time menu says whether
 * it is open and closes on Escape.
 */
export const catalogActionButton: SkinAdapter = {
  name: 'catalog-action-button',
  selector: 'i._CatalogViewFrame_catalog-action-icon',
  reason: 'Codeforces draws the catalog actions as icon font glyphs with click handlers, outside the tab order.',
  looks: 'all',
  when: 'parsed',
  adapt(element) {
    if (wired.has(element)) return;
    if (element.title) element.setAttribute('aria-label', element.title);
    const iconAndMenu = element.parentElement;
    const menu =
      iconAndMenu && element.matches('._CatalogViewFrame_filter-time')
        ? iconAndMenu.querySelector<HTMLElement>('._CatalogViewFrame_choose-time')
        : null;
    if (!iconAndMenu || !menu) {
      wireAsButton(element, () => undefined);
      return;
    }
    const isOpen = (): boolean => menu.getAttribute('data-open') === 'true';
    const syncExpanded = (): void => {
      element.setAttribute('aria-expanded', String(isOpen()));
    };
    element.setAttribute('aria-haspopup', 'true');
    wireAsButton(element, syncExpanded);
    for (const option of menu.querySelectorAll<HTMLElement>('li')) wireAsButton(option, syncExpanded);
    iconAndMenu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !isOpen()) return;
      menu.setAttribute('data-open', 'false');
      menu.style.display = 'none';
      element.setAttribute('aria-expanded', 'false');
      if (menu.contains(document.activeElement)) element.focus();
    });
  },
};
