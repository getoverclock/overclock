import type { SkinAdapter } from './adapter';

/** On a select from the press or the focus until it loses the focus: the kit makes it customizable meanwhile. */
const IN_USE_ATTRIBUTE = 'data-oc-select-in-use';
const WIDTH_PROPERTY = '--oc-select-kept-width';
const WITH_LIST = 'select:not([multiple], [size], .SumoUnder)';

const listening = new WeakMap<HTMLElement, AbortController>();

function start({ target }: Event): void {
  if (!(target instanceof HTMLSelectElement) || !target.matches(WITH_LIST) || target.hasAttribute(IN_USE_ATTRIBUTE))
    return;
  if (getComputedStyle(target).getPropertyValue('field-sizing') !== 'content')
    target.style.setProperty(WIDTH_PROPERTY, `${String(target.getBoundingClientRect().width)}px`);
  target.setAttribute(IN_USE_ATTRIBUTE, '');
}

function end(select: HTMLElement): void {
  select.removeAttribute(IN_USE_ATTRIBUTE);
  select.style.removeProperty(WIDTH_PROPERTY);
}

/** Lets every select open its list in the style of our menus, with the closed control as it was. */
export const selectList: SkinAdapter = {
  name: 'select-list',
  // The container, not the selects: the scheduler does not report a select that another adapter adds.
  selector: '#body, #facebox',
  reason:
    'A customizable select is as wide as its choice instead of its longest option, so a stylesheet alone would change the width of the closed control.',
  looks: 'skinned',
  adapt(body) {
    if (listening.has(body)) return;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    listening.set(body, listeners);
    body.addEventListener('pointerdown', start, options);
    body.addEventListener('focusin', start, options);
    body.addEventListener(
      'focusout',
      ({ target, relatedTarget }) => {
        const select = target instanceof Element && target.closest<HTMLElement>(`[${IN_USE_ATTRIBUTE}]`);
        // The open list gives the focus to an option of the select.
        if (select && !(relatedTarget instanceof Node && select.contains(relatedTarget))) end(select);
      },
      options,
    );
  },
  revert(body) {
    listening.get(body)?.abort();
    listening.delete(body);
    for (const select of body.querySelectorAll<HTMLElement>(`[${IN_USE_ATTRIBUTE}]`)) end(select);
  },
};
