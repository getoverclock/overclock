/** The popup element `selector` finds under `parent`; throws when the markup lacks it. */
export function requireElement(selector: string, parent: ParentNode = document): HTMLElement {
  const node = parent.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`The popup has no ${selector} element`);
  return node;
}
