import type { SkinAdapter } from './adapter';

const FOCUSED_AT_LOAD = 'data-oc-focused-at-load';

let stopWatching: (() => void) | undefined;

function isField(target: EventTarget | null): target is HTMLElement {
  return (
    target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
  );
}

/**
 * Marks a field that a Codeforces script focused before the user touched the page, so it shows no focus ring at
 * rest. The first key press or pointer press anywhere removes every mark.
 */
export const fieldFocusAtLoad: SkinAdapter = {
  name: 'field-focus-at-load',
  selector: 'body',
  reason:
    'Codeforces focuses a field from script when a submit, search or settings page loads, and Chrome counts that focus as :focus-visible, so a stylesheet cannot tell it from a focus the user made.',
  looks: 'skinned',
  when: 'parsed',
  adapt() {
    if (stopWatching) return;
    const onFocusIn = (event: FocusEvent): void => {
      if (isField(event.target)) event.target.setAttribute(FOCUSED_AT_LOAD, '');
    };
    const onUserInput = (): void => stopWatching?.();
    if (isField(document.activeElement)) document.activeElement.setAttribute(FOCUSED_AT_LOAD, '');
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('keydown', onUserInput, true);
    document.addEventListener('pointerdown', onUserInput, true);
    stopWatching = () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('keydown', onUserInput, true);
      document.removeEventListener('pointerdown', onUserInput, true);
      for (const field of document.querySelectorAll(`[${FOCUSED_AT_LOAD}]`)) field.removeAttribute(FOCUSED_AT_LOAD);
      stopWatching = undefined;
    };
  },
  revert() {
    stopWatching?.();
  },
};
