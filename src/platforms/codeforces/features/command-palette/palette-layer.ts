import { el } from '@/core/dom/create-element';

const OPEN_ATTRIBUTE = 'data-oc-palette-open';

/** Takes the palette off the screen; the page and its scrolling are back. */
export type CloseLayer = () => void;

/** Whether a modal dialog is open. It makes everything outside itself dead, so the palette over it must be modal too. */
const isOverModalDialog = (): boolean =>
  [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].some((dialog) => dialog.matches(':modal'));

/** Takes the page behind the palette out of the tree of a screen reader, all but the messages. Returns the way back. */
function hideFromReaders(dialog: HTMLElement): () => void {
  const hidden = [...document.documentElement.children, ...document.body.children].filter(
    (element) =>
      element !== dialog &&
      !element.matches('head, body, script, style, link, [aria-hidden], [aria-live], [role="status"], [role="alert"]'),
  );
  for (const element of hidden) element.setAttribute('aria-hidden', 'true');
  return () => {
    for (const element of hidden) element.removeAttribute('aria-hidden');
  };
}

/**
 * Shows the palette over the page and keeps the page behind it out of reach. It is a popover, not a modal dialog:
 * `showModal` makes the browser style every element of the page again, 5,000 on a problem list, before the first
 * frame of the palette. The rest here is what a modal dialog does by itself: no click, focus or scroll behind it.
 */
export function openLayer(dialog: HTMLDialogElement, field: HTMLInputElement, close: () => void): CloseLayer {
  const root = document.documentElement;
  root.setAttribute(OPEN_ATTRIBUTE, '');
  if (isOverModalDialog()) {
    document.body.append(dialog);
    dialog.showModal();
    return () => {
      dialog.close();
      root.removeAttribute(OPEN_ATTRIBUTE);
    };
  }
  for (const menu of document.querySelectorAll<HTMLElement>('[popover="auto"], [popover=""]')) {
    if (menu.matches(':popover-open')) menu.hidePopover();
  }
  const shield = el('div', {
    class: 'oc-palette-shield',
    popover: 'manual',
    'data-oc-works-alone': 'palette-shield',
    onclick: close,
  });
  dialog.setAttribute('popover', 'manual');
  dialog.setAttribute('aria-modal', 'true');
  document.body.append(shield, dialog);
  shield.showPopover();
  dialog.showPopover();
  dialog.setAttribute('open', '');
  field.focus({ preventScroll: true });
  const showToReaders = hideFromReaders(dialog);
  const keepFocus = ({ target }: FocusEvent): void => {
    if (dialog.isConnected && target instanceof Node && !dialog.contains(target)) field.focus({ preventScroll: true });
  };
  // The field has its own keys. These are for the focus on a button of the palette, or on nothing.
  const keepKeys = (event: KeyboardEvent): void => {
    if (!['Escape', 'Tab'].includes(event.key) || event.target === field || !dialog.isConnected) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Tab') field.focus({ preventScroll: true });
    else close();
  };
  document.addEventListener('focusin', keepFocus);
  document.addEventListener('keydown', keepKeys, true);
  return () => {
    document.removeEventListener('focusin', keepFocus);
    document.removeEventListener('keydown', keepKeys, true);
    showToReaders();
    // The palette fades out for a moment. A key pressed then belongs to the page.
    if (document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement))
      document.activeElement.blur();
    shield.remove();
    dialog.removeAttribute('open');
    dialog.hidePopover();
    root.removeAttribute(OPEN_ATTRIBUTE);
  };
}
