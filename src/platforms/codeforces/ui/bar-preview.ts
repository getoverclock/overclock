import { el } from '@/core/dom/create-element';
import { copyOfMark } from '@/platforms/codeforces/home-marks/drawing';
import { barAttributes, DEFAULT_TOP_BAR, normalizeBarStyle, type TabLight } from '@/themes/bar-styles';

import { BAR_ICONS, homeLink, tabParts } from './bar-parts';
import { runTabRow } from './bar-row';
import { lineIcon } from './line-icon';

/** The tabs of the small bar, each with its place in the order they give way (`data-pri` of the real tabs). */
const PREVIEW_TABS = [
  ['/', 'Home', '2'],
  ['/contests', 'Contests', '1b'],
  ['/problemset', 'Problemset', '1'],
  ['/ratings', 'Rating', '3'],
] as const;
const CURRENT_TAB = '/problemset';

/** What the small bar takes from the page's own bar. */
export interface PreviewSources {
  /** The home mark that the bar shows; null while it is not drawn yet. */
  readonly mark: Element | null;
  /** The account button of the bar; null for a guest. */
  readonly account: Element | null;
  /** False while the command palette is off, when the bar has no Jump to. */
  readonly hasJump: boolean;
}

function previewTools({ account, hasJump }: PreviewSources): HTMLElement {
  const picture = account?.querySelector('.oc-account__avatar')?.cloneNode(true);
  const rank = account instanceof HTMLElement ? account.style.getPropertyValue('--rank') : '';
  return el('div', { class: 'oc-tools' }, [
    ...(hasJump ? [el('span', { class: 'oc-jump' }, [lineIcon(BAR_ICONS.search, 16)])] : []),
    el('span', { class: 'oc-bar__icon-button' }, lineIcon(BAR_ICONS.customize, 16)),
    el('span', { class: 'oc-tools__bell' }, el('span', { class: 'oc-tools__bell-link' }, lineIcon(BAR_ICONS.bell, 16))),
    el('span', { class: 'oc-account', style: rank ? { '--rank': rank } : null }, [
      picture ?? el('span', { class: 'oc-account__avatar' }, 'C'),
      lineIcon(BAR_ICONS.chevron, 14),
    ]),
  ]);
}

/** The box that gives a bar the look of a style and a light, on a page that uses others. Nothing in it can be used. */
function previewWrap(styleId: string, light: TabLight, bar: HTMLElement): HTMLElement {
  const wrap = el(
    'div',
    {
      class: 'oc-bar-wrap',
      'data-oc-bar-preview': styleId,
      'data-oc-bar-light': barAttributes({ ...DEFAULT_TOP_BAR, style: normalizeBarStyle(styleId), light })[
        'data-oc-bar-light'
      ],
      'aria-hidden': 'true',
    },
    bar,
  );
  wrap.inert = true;
  return wrap;
}

/** A piece of the bar with one current tab in the light `light`, for the picker of the lights. */
export function tabLightPreview(styleId: string, light: TabLight): HTMLElement {
  const tab = el('span', { class: 'oc-nav__item', 'data-current': '' }, tabParts('Home'));
  const nav = el('div', { class: 'oc-nav', style: { '--oc-nav-w': '100%' } }, [
    el('span', { class: 'oc-nav__marker' }),
    tab,
  ]);
  return previewWrap(styleId, light, el('header', { class: 'oc-bar' }, nav));
}

/**
 * A small bar in the top bar style `styleId`, for the picker, with the tab light `light` if the style takes one. It is built from the parts of the real bar and placed by
 * the same routine, so it shows the style's own home slot, its current tab and all four tools, and a new style needs
 * no drawing of its own. Nothing in it can take a click or the focus, and a screen reader skips it.
 */
export function barPreview(styleId: string, light: TabLight, sources: PreviewSources): HTMLElement {
  const marker = el('span', { class: 'oc-nav__marker' });
  const tabs = PREVIEW_TABS.map(([key, label, priority]) =>
    el(
      'a',
      {
        class: 'oc-nav__item',
        'data-key': key,
        'data-label': label,
        'data-pri': priority,
        'aria-current': key === CURRENT_TAB ? 'page' : null,
      },
      tabParts(label),
    ),
  );
  const chevron = lineIcon(BAR_ICONS.chevron, 14);
  chevron.classList.add('oc-nav__chev');
  const [moreIcon, moreLabel] = tabParts('More');
  const more = el('span', { class: 'oc-nav__item oc-nav__more', 'data-label': 'More' }, [moreIcon, moreLabel, chevron]);
  const nav = el('div', { class: 'oc-nav' }, [marker, ...tabs, more]);
  const tools = previewTools(sources);
  const home = homeLink(false, sources.mark && copyOfMark(sources.mark));
  const bar = el('header', { class: 'oc-bar' }, [home, nav, tools]);
  const wrap = previewWrap(styleId, light, bar);
  runTabRow({ wrap, bar, home: [home], nav, marker, more, moreLabel, tools });
  return wrap;
}
