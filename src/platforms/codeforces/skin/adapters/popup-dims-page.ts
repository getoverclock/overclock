import type { SkinAdapter } from './adapter';

/** On `html` while an overlay of a Codeforces popup dims the page. */
export const PAGE_DIMMED_ATTRIBUTE = 'data-oc-page-dimmed';

const OVERLAYS = '#facebox_overlay, #cboxOverlay';

const isShown = (overlay: HTMLElement): boolean => overlay.style.display !== 'none';

function markPage(): void {
  const isDimmed = [...document.querySelectorAll<HTMLElement>(OVERLAYS)].some(isShown);
  document.documentElement.toggleAttribute(PAGE_DIMMED_ATTRIBUTE, isDimmed);
}

const watchers = new WeakMap<HTMLElement, MutationObserver>();

/** Facebox adds its overlay for each popup and removes it; colorbox keeps one and switches its display. */
export const popupDimsPage: SkinAdapter = {
  name: 'popup-dims-page',
  selector: OVERLAYS,
  reason:
    'Only the color of the root fills the room of the scrollbar, and :has() on html restyles the whole page on every insertion.',
  looks: 'skinned',
  adapt(overlay) {
    const watcher = new MutationObserver(() => {
      markPage();
      if (!overlay.isConnected) watcher.disconnect();
    });
    watcher.observe(overlay, { attributes: true, attributeFilter: ['style'] });
    if (overlay.parentNode) watcher.observe(overlay.parentNode, { childList: true });
    watchers.set(overlay, watcher);
    markPage();
  },
  revert(overlay) {
    watchers.get(overlay)?.disconnect();
    document.documentElement.removeAttribute(PAGE_DIMMED_ATTRIBUTE);
  },
};
