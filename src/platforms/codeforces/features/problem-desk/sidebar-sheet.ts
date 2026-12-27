import { el } from '@/core/dom/create-element';
import { isSplitDrawn, onProblemLayoutChanged } from '@/platforms/codeforces/problem-layout';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

const SIDEBAR_ICON = [
  'M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4z',
  'M15 4v16',
];

/**
 * "Sidebar" at the right end of the tab row of a split: it shows Codeforces' side column as a sheet over the right
 * side. The column is drawn as a sheet by CSS and never moves in the page.
 */
export function sidebarButton(sidebar: HTMLElement): HTMLElement {
  const isOpen = (): boolean => sidebar.hasAttribute('data-oc-sheet-open');
  const show = (open: boolean): void => {
    sidebar.toggleAttribute('data-oc-sheet-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  const button = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm',
      type: 'button',
      title: 'Tags, contest, materials and submissions',
      'aria-expanded': 'false',
      'aria-controls': 'sidebar',
      'data-oc-works-alone': 'sidebar-sheet',
      onclick: () => {
        show(!isOpen());
      },
    },
    [lineIcon(SIDEBAR_ICON, 14), 'Sidebar'],
  );
  document.addEventListener('pointerdown', (event) => {
    if (!isOpen() || !(event.target instanceof Node)) return;
    if (sidebar.contains(event.target) || button.contains(event.target)) return;
    // A menu or a dialog that the sheet opened is drawn outside it.
    if (event.target instanceof Element && event.target.closest('[popover], dialog, .oc-toasts')) return;
    show(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !isOpen() || !isSplitDrawn()) return;
    event.preventDefault();
    show(false);
    button.focus();
  });
  onProblemLayoutChanged(() => {
    if (isOpen() && !isSplitDrawn()) show(false);
  });
  return button;
}
