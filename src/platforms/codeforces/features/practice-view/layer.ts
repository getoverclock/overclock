/** Lays the view over the page: under Overclock's site bar when there is one, else over the whole window. */

import { markViewOpen } from '@/platforms/codeforces/ui/open-view';

/** Surfaces that open above the view and keep working: dialogs, menus, tooltips, toasts and the reload notice. */
const ABOVE_THE_VIEW = 'dialog, [popover], .oc-toasts, .oc-reload-notice, script, style, link';
const BAR = '.oc-bar-wrap';
/** Rows end this far under the bar when they scroll away. */
const UNDER_BAR_PX = 8;
const SCROLLBAR_WIDTH = '--oc-view-scrollbar';

/** The bottom edge of the site bar, or null without a bar across the top: Classic, Zen mode, a bar on another side. */
function barBottom(): number | null {
  const box = document.querySelector(BAR)?.getBoundingClientRect();
  if (!box?.height || box.top > innerHeight / 2 || box.height > innerHeight / 2) return null;
  return Math.max(0, box.bottom);
}

/**
 * Makes the page under `view` inert and keeps `view` clear of the site bar. `onForm` says whether the view covers the
 * whole window and needs a head of its own. The returned function gives the page back as it was.
 */
export function coverPage(view: HTMLElement, onForm: (coversWindow: boolean) => void): () => void {
  const root = document.documentElement;
  const madeInert = new Set<Element>();
  const setInert = (element: Element, inert: boolean): void => {
    if (inert === madeInert.has(element) || (inert && element.hasAttribute('inert'))) return;
    element.toggleAttribute('inert', inert);
    if (inert) madeInert.add(element);
    else madeInert.delete(element);
  };
  const place = (): void => {
    const bottom = barBottom();
    view.style.setProperty('--oc-practice-top', `${(bottom ?? 0).toString()}px`);
    view.style.setProperty('--oc-practice-band', `${(bottom === null ? 0 : bottom + UNDER_BAR_PX).toString()}px`);
    root.style.setProperty(SCROLLBAR_WIDTH, `${(view.offsetWidth - view.clientWidth).toString()}px`);
    for (const child of document.body.children) {
      if (child === view || child.matches(ABOVE_THE_VIEW)) continue;
      setInert(child, bottom === null || !(child.matches(BAR) || child.querySelector(BAR)));
    }
    onForm(bottom === null);
  };

  root.classList.add('oc-view-open');
  const unmark = markViewOpen('practice');
  place();
  // The bar's box also changes when the look does, for example from Classic to a theme.
  const watch = new ResizeObserver(place);
  const bar = document.querySelector(BAR);
  if (bar) watch.observe(bar);
  window.addEventListener('resize', place);

  return () => {
    watch.disconnect();
    window.removeEventListener('resize', place);
    for (const element of [...madeInert]) setInert(element, false);
    root.classList.remove('oc-view-open');
    unmark();
    root.style.removeProperty(SCROLLBAR_WIDTH);
  };
}
