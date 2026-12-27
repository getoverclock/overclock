import { el } from '@/core/dom/create-element';
import { hasAsideColumn } from '@/platforms/codeforces/aside-column';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';
import { isRepeatedAsideBox } from './aside-blocks';

/** Attribute on `#sidebar` while it stands at the end of a page without an aside column, and on each box it shows there. */
const END_ATTRIBUTE = 'data-oc-aside-end';
const OPEN_ATTRIBUTE = 'data-oc-open';
const CHEVRON_ICON = ['m6 9 6 6 6-6'];

const rows = new WeakMap<Element, HTMLElement>();

/** The title of a box without Codeforces' arrow, or the head of its first table when it has no title. */
function nameOf(box: Element): string {
  const caption = box.querySelector('.caption');
  const own = [...(caption?.childNodes ?? [])].filter((node) => node instanceof Text).map((node) => node.data);
  const name = [own.join(' '), caption?.textContent, box.querySelector('th')?.textContent]
    .map((text) => (text ?? '').replace('\u2192', '').replace(/\s+/g, ' ').trim())
    .find(Boolean);
  return name ?? 'More from Codeforces';
}

/**
 * On a page without an aside column a box that Overclock does not know goes to the end of the page, closed under a row
 * with its name. It cannot stand beside the content there, and nobody would find it if it were hidden. The kit draws the
 * aside under the content, so the box stays where it is in the document and its scripts keep working.
 */
export const asideEnd: SkinAdapter = {
  name: 'aside-end',
  selector: '#sidebar > :not(script, style, link, template, .oc)',
  reason: 'Only what a box holds tells that Overclock has no place for it, and its row opens and closes on a click.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => !hasAsideColumn(url.pathname),
  adapt(box) {
    const isShown = box.textContent.trim() !== '' || box.querySelector('img, iframe, video') !== null;
    const isBareForm = box.matches('form:not(.sidebox)');
    if (!isShown || isBareForm || isRepeatedAsideBox(box)) return;
    const row = el(
      'button',
      {
        class: 'oc oc-end-row',
        type: 'button',
        'aria-expanded': 'false',
        'data-oc-works-alone': 'fold-of-aside',
        onclick: () => {
          row.setAttribute('aria-expanded', String(box.toggleAttribute(OPEN_ATTRIBUTE)));
        },
      },
      [nameOf(box), lineIcon(CHEVRON_ICON, 14)],
    );
    rows.set(box, row);
    box.before(row);
    box.setAttribute(END_ATTRIBUTE, '');
    box.parentElement?.setAttribute(END_ATTRIBUTE, '');
  },
  revert(box) {
    rows.get(box)?.remove();
    rows.delete(box);
    box.removeAttribute(END_ATTRIBUTE);
    box.removeAttribute(OPEN_ATTRIBUTE);
    box.parentElement?.removeAttribute(END_ATTRIBUTE);
  },
};
