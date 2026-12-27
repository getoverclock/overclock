import { type Children, el } from '@/core/dom/create-element';

import { lineIcon } from './line-icon';
import { takeScrollbarRoom } from './scrollbar-room';
import { makeSheetResizable, type SheetWidthSetting } from './side-sheet-resize';

export interface SideSheetOptions {
  readonly title: Children;
  readonly body: Children;
  readonly actions?: Children;
  /** CSS width, for example `"720px"`. */
  readonly width?: string;
  /** Accessible name; defaults to `title` when it is text. */
  readonly label?: string;
  readonly onClose?: () => void;
  /** Gives the sheet a drag handle on its inner edge and keeps the chosen width in this setting. */
  readonly widthSetting?: SheetWidthSetting;
  /** Makes the page behind inert and keeps focus inside the sheet; a click beside the sheet closes it. */
  readonly modal?: boolean;
}

export interface SideSheet {
  readonly element: HTMLElement;
  close(): void;
}

const openSheets = new WeakMap<Element, SideSheet>();

/** Closes the sheet that is open. */
export function closeSideSheet(): void {
  const open = document.querySelector('.oc-sheet[data-oc-sheet]');
  if (open) openSheets.get(open)?.close();
}

/** The cross of every close button. */
export const CLOSE_ICON = ['M18 6 6 18', 'm6 6 12 12'];

/**
 * Opens a panel on the right edge of the page. Unless `modal`, the page behind stays usable. Only one sheet is
 * open at a time: opening one closes the previous. Escape closes it and focus returns to where it was.
 */
export function openSideSheet({
  title,
  body,
  actions,
  width,
  label,
  onClose,
  widthSetting,
  modal = false,
}: SideSheetOptions): SideSheet {
  closeSideSheet();
  const returnFocus = document.activeElement;
  const closeButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
      title: 'Close (Esc)',
      'aria-label': 'Close',
      'data-oc-works-alone': 'close-side-sheet',
    },
    lineIcon(CLOSE_ICON, 16),
  );
  const element = el(
    'dialog',
    {
      class: 'oc oc-sheet',
      'aria-label': label ?? (typeof title === 'string' ? title : 'Details'),
      'data-oc-sheet': '',
      style: width ? { width } : null,
    },
    [
      el('div', { class: 'oc-sheet__head' }, [
        el('div', { class: 'oc-sheet__title' }, title),
        el('div', { class: 'oc-sheet__actions' }, [actions, closeButton]),
      ]),
      body,
    ],
  );
  let closed = false;
  let stopResizing = (): void => undefined;
  let giveScrollbarRoomBack = (): void => undefined;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    // Text being edited in the sheet ends its own editing first; the next Escape closes the sheet.
    if (event.target instanceof Element && event.target.closest('[data-oc-own-escape]')) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  function close(): void {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    stopResizing();
    document.documentElement.classList.remove('oc-sheet-open');
    document.documentElement.style.removeProperty('--oc-sheet-w');
    element.removeAttribute('data-oc-sheet');
    // The exit transition runs after close(); the node goes when it ends, or at once when nothing moves.
    const exit = (parseFloat(getComputedStyle(element).transitionDuration) || 0) * 1000;
    element.close();
    window.setTimeout(() => {
      element.remove();
      // Not before: the sheet would jump to the left while it leaves.
      giveScrollbarRoomBack();
    }, exit + 50);
    onClose?.();
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  }

  const sheet: SideSheet = { element, close };
  openSheets.set(element, sheet);
  closeButton.addEventListener('click', close);
  document.addEventListener('keydown', onKeyDown, true);
  document.body.append(element);
  if (widthSetting) stopResizing = makeSheetResizable(element, widthSetting);
  if (modal) {
    // A click on the backdrop targets the dialog itself, outside its box.
    element.addEventListener('click', (event) => {
      const box = element.getBoundingClientRect();
      const outside =
        event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
      if (event.target === element && outside) close();
    });
    giveScrollbarRoomBack = takeScrollbarRoom();
    element.showModal();
  } else element.show();
  document.documentElement.classList.add('oc-sheet-open');
  document.documentElement.style.setProperty('--oc-sheet-w', `${element.offsetWidth.toString()}px`);
  closeButton.focus();
  return sheet;
}
