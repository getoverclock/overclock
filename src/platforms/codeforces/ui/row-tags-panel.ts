import { el } from '@/core/dom/create-element';

import { makeBarLayer } from './bar-menu';

const BUTTON_CLASS = 'oc-more-tags';
const COUNT_ATTRIBUTE = 'data-oc-tags-all';

let panel: HTMLElement | undefined;
let trigger: HTMLButtonElement | undefined;

/** The tags of a problem row. Codeforces sometimes lists one twice. */
export function tagLinks(list: Element): HTMLAnchorElement[] {
  const seen = new Set<string | null>();
  return [...list.querySelectorAll('a')].filter((link) => {
    const href = link.getAttribute('href');
    if (seen.has(href)) return false;
    seen.add(href);
    return true;
  });
}

/** What the list of tags held before Overclock added its button. */
export const tagNodes = (list: Element): ChildNode[] =>
  [...list.childNodes].filter((node) => !(node instanceof Element && node.classList.contains(BUTTON_CLASS)));

/** Fills the panel for the row whose button is pressed, before the browser opens it for that button. */
function followPress({ target }: MouseEvent): void {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>(`button.${BUTTON_CLASS}`) : null;
  const list = button?.parentElement;
  if (!panel || !button || !list) return;
  // The browser takes the button of another row for a second press of the first one, and would only close the panel.
  if (button !== trigger && panel.matches(':popover-open')) panel.hidePopover();
  if (button !== trigger) trigger?.setAttribute('aria-expanded', 'false');
  trigger = button;
  panel.replaceChildren(
    el(
      'div',
      { class: 'oc-tagpop__tags' },
      tagLinks(list).map((link) => el('a', { class: 'oc-chip', href: link.href }, link.textContent.trim())),
    ),
  );
}

/** The one panel of the page: a list has a hundred rows. */
function tagsPanel(): HTMLElement {
  if (panel?.isConnected) return panel;
  const made = el('div', { class: 'oc oc-tagpop', role: 'dialog', 'aria-label': 'Tags of the problem' });
  makeBarLayer(made, {
    trigger: () => trigger ?? made,
    align: 'start',
    focus: () => made.querySelector('a'),
  });
  made.addEventListener('toggle', ({ newState }) => {
    trigger?.setAttribute('aria-expanded', String(newState === 'open'));
  });
  if (!panel) document.addEventListener('click', followPress, true);
  document.body.append(made);
  panel = made;
  return made;
}

/** Puts "+N" after the tags of a row that fit, or takes it away when all `total` tags show. */
export function showMoreTagsButton(list: Element, hidden: number, total: number): void {
  let button = list.querySelector<HTMLButtonElement>(`:scope > .${BUTTON_CLASS}`);
  if (hidden <= 0) {
    button?.remove();
    return;
  }
  if (!button) {
    button = el('button', {
      type: 'button',
      class: `oc ${BUTTON_CLASS}`,
      'data-oc-works-alone': 'all-tags-of-row',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
    });
    button.popoverTargetElement = tagsPanel();
  }
  // A stylesheet draws the number, so the search of the table does not find it.
  button.setAttribute(COUNT_ATTRIBUTE, String(hidden));
  button.setAttribute('aria-label', `Show all ${String(total)} tags`);
  if (list.lastElementChild !== button) list.append(button);
}
