import type { SkinAdapter } from './adapter';
import { SHELL_KIND_ATTRIBUTE } from './page-shell';

/**
 * On the aside until its boxes and its place are final: it keeps its room and is not drawn. With the value `place`,
 * or `reading-place` on a reading page, its boxes are final, and it waits only in a window where the aside stands under
 * the content (kit/sidebar.css).
 */
export const ASIDE_WAITS_ATTRIBUTE = 'data-oc-aside-waits';

/** What the aside waits for once the content started. A page that the table fills waits to its end. */
function waitAfterContentStarts(aside: Element): string {
  const shell = aside.closest(`[${SHELL_KIND_ATTRIBUTE}]`)?.getAttribute(SHELL_KIND_ATTRIBUTE);
  if (shell === 'full') return '';
  return shell === 'read' ? 'reading-place' : 'place';
}

function drawAside(): void {
  document.querySelector(`#sidebar[${ASIDE_WAITS_ATTRIBUTE}]`)?.removeAttribute(ASIDE_WAITS_ATTRIBUTE);
}

/**
 * Codeforces writes the aside before the content, so a slow computer paints it alone first. Two things are not known
 * then: which of its boxes Overclock replaces, which the features decide once the content starts, and where it stands
 * when it goes under the content, because every row that arrives pushes it down. It does so on a page whose table takes
 * the whole width, and on every page in a narrow window. The footer is too early for that place: at the end of parsing
 * Codeforces' script still gives an empty table its line "No items", and wide tables take their final columns.
 */
export const asideWait: SkinAdapter = {
  name: 'aside-wait',
  selector: '#sidebar, #pageContent',
  reason:
    'A stylesheet cannot tell that the page is still arriving: Chrome does not match :last-child while the parser is inside the parent.',
  looks: 'skinned',
  adapt(part) {
    if (part.id === 'sidebar') {
      if (document.readyState !== 'loading') return;
      // A short aside, such as the one of /lists, arrives in one piece with the start of the content.
      part.setAttribute(
        ASIDE_WAITS_ATTRIBUTE,
        document.querySelector('#pageContent') ? waitAfterContentStarts(part) : '',
      );
      document.addEventListener('DOMContentLoaded', drawAside, { once: true });
    } else {
      const aside = document.querySelector(`#sidebar[${ASIDE_WAITS_ATTRIBUTE}]`);
      aside?.setAttribute(ASIDE_WAITS_ATTRIBUTE, waitAfterContentStarts(aside));
    }
  },
  revert: drawAside,
};
