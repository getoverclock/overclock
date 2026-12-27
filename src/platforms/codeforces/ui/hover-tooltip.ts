import { el } from '@/core/dom/create-element';

import { PROFILE_SHEET_CLASS } from './profile-sheet';

/** For a drawing whose parts are no elements: it says itself what is under the pointer. */
export interface HoverTooltip {
  /** Shows the text of `target`, also when the text changed since the last call. */
  show(target: Element): void;
  hide(): void;
}

/**
 * One tooltip for `root`. Any element inside root with a title or data-tip shows its text here on hover and on
 * keyboard focus, above the element (below it when the window has no room above) and never past the window edge.
 * It lives in the top layer, so no panel or chart box clips it.
 */
export function attachHoverTooltip(root: HTMLElement): HoverTooltip {
  const tip = el('div', { class: 'oc oc-tooltip oc-pi-tip', popover: 'manual', role: 'tooltip' });
  document.body.append(tip);
  let anchor: Element | null = null;
  const hide = (): void => {
    anchor = null;
    if (tip.matches(':popover-open')) tip.hidePopover();
  };
  const show = (target: Element): void => {
    const title = target.getAttribute('title');
    if (title) {
      target.setAttribute('data-tip', title);
      target.setAttribute('aria-description', title);
      target.removeAttribute('title');
    }
    const text = target.getAttribute('data-tip');
    if (!text) return;
    // The page around an open sheet has no tips: they would draw over the sheet.
    const sheet = document.querySelector(`.${PROFILE_SHEET_CLASS}:popover-open`);
    if (sheet && !sheet.contains(target)) return;
    anchor = target;
    tip.textContent = text;
    if (!tip.matches(':popover-open')) tip.showPopover();
    const box = target.getBoundingClientRect();
    const edge = 8;
    const gap = 6;
    const left = Math.min(
      Math.max(edge, box.left + box.width / 2 - tip.offsetWidth / 2),
      window.innerWidth - tip.offsetWidth - edge,
    );
    const above = box.top - tip.offsetHeight - gap;
    tip.dataset.side = above >= edge ? 'top' : 'bottom';
    tip.style.left = `${left}px`;
    tip.style.top = `${above >= edge ? above : box.bottom + gap}px`;
  };
  const tipTarget = (node: EventTarget | null): Element | null =>
    node instanceof Element ? node.closest('[title], [data-tip]') : null;
  root.addEventListener('pointerover', (event) => {
    const target = tipTarget(event.target);
    if (target && root.contains(target) && target !== anchor) show(target);
  });
  root.addEventListener('pointerout', (event) => {
    if (anchor && !(event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) hide();
  });
  root.addEventListener('focusin', (event) => {
    const target = tipTarget(event.target);
    if (target && event.target instanceof Element && event.target.matches(':focus-visible')) show(target);
  });
  root.addEventListener('focusout', hide);
  root.addEventListener('click', hide);
  window.addEventListener('scroll', hide, { passive: true });
  return { show, hide };
}
