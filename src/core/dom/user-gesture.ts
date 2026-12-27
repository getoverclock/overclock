/**
 * Overclock draws its controls in the site's own page, where any page script can find them and press them. Controls
 * that export or change the person's data take their handlers from here, so only the person can press them.
 */

/** Runs `handler` only for an event the browser made from the person's own input, never for one a script made. */
export function byUser<E extends Event>(handler: (event: E) => void): (event: E) => void {
  return (event) => {
    if (event.isTrusted) handler(event);
  };
}

/** Calls `onChange` when the person switches the checkbox `input`, by pointer, keyboard or its label. */
export function onUserToggle(input: HTMLInputElement, onChange: (checked: boolean) => void): void {
  // After a script's `input.click()` the browser sends a trusted `change`, so only the click tells who pressed.
  let pressedByUser = false;
  input.addEventListener('click', (event) => {
    pressedByUser = event.isTrusted;
    if (!pressedByUser) event.preventDefault();
  });
  input.addEventListener('change', () => {
    if (!pressedByUser) return;
    pressedByUser = false;
    onChange(input.checked);
  });
}
