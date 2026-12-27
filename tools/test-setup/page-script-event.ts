/** `event` as the browser marks one that a page script made: not trusted. */
export function pageScriptEvent<E extends Event>(event: E): E {
  Object.defineProperty(event, 'isTrusted', { value: false });
  return event;
}

/** Presses `target` as a page script does with `target.click()`. */
export function clickFromPageScript(target: Element | null | undefined): void {
  if (!target) throw new Error('Nothing to click');
  target.dispatchEvent(pageScriptEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
}
