import { el } from '@/core/dom/create-element';

/** Two arrows, up and down: put the tabs in another order. */
export const REORDER_ICON = ['M7.5 20V4', 'm3.5 8 4-4 4 4', 'M16.5 4v16', 'm12.5 16 4 4 4-4'];

/** The icons of the bar's tools, which the picker's small bar draws too. */
export const BAR_ICONS = {
  chevron: ['m6 9 6 6 6-6'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'],
  customize: ['M3 6h11', 'M18 6h3', 'M3 12h3', 'M10 12h11', 'M3 18h9', 'M16 18h5', 'M16 4v4', 'M8 10v4', 'M14 16v4'],
  bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
} as const;

/** A clock that runs back: the sign of My practice, and of the virtual contests in the side column. */
export const PRACTICE_ICON = ['M3.5 12a8.5 8.5 0 1 0 2.8-6.3L3.5 8.2', 'M3.5 3.7v4.5H8', 'M12 7.5V12l3 2'];

/** The tab of the My practice view (features/practice-view), which a link to its address opens on any page. */
export const PRACTICE_TAB = { key: '#oc-practice', label: 'Practice', href: '#oc-practice' } as const;

/**
 * The home link of the top bar around the home mark. The style's `--oc-bar-home` and the width of the bar say which form
 * of the mark shows; the link has one name for screen readers in every case, also while it is empty.
 */
export function homeLink(current: boolean, mark: Element | null = null): HTMLAnchorElement {
  return el(
    'a',
    { class: 'oc-home', href: '/', 'aria-label': 'Codeforces home', 'aria-current': current ? 'page' : null },
    mark,
  );
}

/** The inside of a tab: its icon, which the skin picks by the tab's `data-key`, and its label. */
export function tabParts(label: string): [icon: HTMLElement, label: HTMLElement] {
  return [
    el('span', { class: 'oc-nav__icon', 'aria-hidden': 'true' }),
    el('span', { class: 'oc-nav__label', 'data-label': label }, label),
  ];
}
