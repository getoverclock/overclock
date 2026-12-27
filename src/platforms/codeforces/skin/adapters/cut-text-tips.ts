import type { SkinAdapter } from './adapter';

const OWN_TIP_ATTRIBUTE = 'data-oc-cut-tip';
/** How far above the pointer the box that cuts the text can be: a word in a link in a line in a cell. */
const LEVELS_UP = 6;

const listeners = new WeakMap<HTMLElement, (event: Event) => void>();

/** Whether the element ends its text with "…" now. */
function endsInEllipsis(element: Element): boolean {
  const { textOverflow, webkitLineClamp } = getComputedStyle(element);
  if (textOverflow === 'ellipsis') return element.scrollWidth > element.clientWidth + 1;
  return /^\d+$/.test(webkitLineClamp) && element.scrollHeight > element.clientHeight + 1;
}

/** The attribute keeps the tooltip that Codeforces gave the element, or nothing. */
function takeBackTip(element: Element): void {
  const native = element.getAttribute(OWN_TIP_ATTRIBUTE);
  if (native) element.setAttribute('title', native);
  else element.removeAttribute('title');
  element.removeAttribute(OWN_TIP_ATTRIBUTE);
}

function tipCutText(target: Element, page: HTMLElement): void {
  let element: Element | null = target;
  for (let level = 0; element && element !== page && level < LEVELS_UP; level += 1, element = element.parentElement) {
    const isOwnTip = element.hasAttribute(OWN_TIP_ATTRIBUTE);
    const native = element.getAttribute(isOwnTip ? OWN_TIP_ATTRIBUTE : 'title') ?? '';
    if (!endsInEllipsis(element)) {
      if (isOwnTip) takeBackTip(element);
      if (isOwnTip || native) return;
      continue;
    }
    const words = element.textContent.replace(/\s+/g, ' ').trim();
    if (!isOwnTip && native.replace(/\s+/g, ' ').includes(words)) return;
    // "Group description" and the meaning of a tag stay, after the words that are cut.
    const tip = native ? `${words}\n${native}` : words;
    if (element.getAttribute('title') !== tip) element.setAttribute('title', tip);
    if (!isOwnTip) element.setAttribute(OWN_TIP_ATTRIBUTE, native);
    return;
  }
}

/** A text that a line of ours cuts with "…" says itself in full in a tooltip. */
export const cutTextTips: SkinAdapter = {
  name: 'cut-text-tips',
  selector: '#body',
  reason: 'Whether a text fits its line is known only once it is laid out, and a stylesheet cannot write a tooltip.',
  looks: 'skinned',
  adapt(page) {
    const onPointer = (event: Event): void => {
      if (event.target instanceof Element) tipCutText(event.target, page);
    };
    listeners.set(page, onPointer);
    page.addEventListener('pointerover', onPointer, { passive: true });
  },
  revert(page) {
    const onPointer = listeners.get(page);
    if (onPointer) page.removeEventListener('pointerover', onPointer);
    listeners.delete(page);
    for (const element of page.querySelectorAll(`[${OWN_TIP_ATTRIBUTE}]`)) takeBackTip(element);
  },
};
