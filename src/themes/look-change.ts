/**
 * On `<html>` while the page changes from one look to another. The kit runs no transition meanwhile (kit/page.css), and
 * the contrast guard measures only without it, so no code reads a color that is half way between two looks.
 */
export const LOOK_CHANGING = 'data-oc-look-changing';

let running = 0;

/**
 * Call with every change of the drawn look. The state ends when the browser has drawn the new look: `sheets` have
 * arrived, and one whole frame passed after that. In a hidden tab that is the first frame after it is shown.
 */
export function startLookChange(sheets: Promise<unknown> = Promise.resolve()): void {
  running++;
  document.documentElement.setAttribute(LOOK_CHANGING, '');
  const end = (): void => {
    running--;
    if (running === 0) document.documentElement.removeAttribute(LOOK_CHANGING);
  };
  const endAfterNextFrame = (): void => {
    // The first callback runs before its frame is styled, so only the second one comes after the new look is drawn.
    requestAnimationFrame(() => requestAnimationFrame(end));
  };
  void sheets.then(endAfterNextFrame, endAfterNextFrame);
}
