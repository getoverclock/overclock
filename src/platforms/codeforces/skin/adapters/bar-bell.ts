import { el } from '@/core/dom/create-element';
import { attachBarLayer } from '@/platforms/codeforces/ui/bar-menu';
import { BAR_ICONS } from '@/platforms/codeforces/ui/bar-parts';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';

const COUNT_ID = 'oc-bell-count';

function pressWithKeyboard(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).click();
}

/**
 * The bar's own bell: a link to the notifications page. Codeforces sends no bell markup on contest, gym, problem
 * and submission pages, so the bar draws this one and swaps in Codeforces' bell, with its count and panel, when the
 * page has it.
 */
export function drawOwnBell(slot: HTMLElement, signedIn: boolean): void {
  if (!signedIn || slot.firstElementChild) return;
  slot.append(
    el(
      'a',
      {
        class: 'oc-tools__bell-link',
        href: '/notifications',
        'aria-label': 'Notifications',
        'data-label': 'Notifications',
      },
      lineIcon(BAR_ICONS.bell, 16),
    ),
  );
}

/**
 * Keeps the bell's count on the back to top button, which is what stays in view when the bar scrolls away. The name
 * of the button says it too.
 */
function showCountOnScrollTop(count: Element, signal: AbortSignal): void {
  const show = (): void => {
    const button = document.querySelector('div.button-up');
    const unread = count.textContent.trim();
    if (unread) button?.setAttribute('data-oc-unread', unread);
    else button?.removeAttribute('data-oc-unread');
    button?.setAttribute('aria-label', unread ? `Back to top, ${unread} unread notifications` : 'Back to top');
  };
  show();
  const watch = new MutationObserver(show);
  watch.observe(count, { childList: true, characterData: true, subtree: true });
  signal.addEventListener('abort', () => {
    watch.disconnect();
    document.querySelector('div.button-up')?.removeAttribute('data-oc-unread');
  });
}

/** Undoes the move of Codeforces' bell; null while the bell is in the header. */
let putBellBack: (() => void) | null = null;

/**
 * Moves Codeforces' notification bell into the bar. The bar's own button takes its place and Codeforces' node stays
 * over it for its count alone; its panel becomes a layer of the bar like the menus. Codeforces' script opens and
 * closes the panel, and marks the notifications as read, by a click on its node, so opening and closing the layer
 * click that node. Does nothing until the bell, the bar and a palette theme are all there, so the site header feature
 * calls it again after it builds the bar.
 */
export function moveBellIntoBar(): void {
  const bell = document.querySelector<HTMLElement>('#header .header-bell');
  const slot = document.querySelector('.oc-bar [data-oc-bell-slot]');
  const panel = bell?.querySelector<HTMLElement>('.bell-details');
  if (!bell || !panel || !slot || !document.documentElement.hasAttribute('data-oc-ds')) return;
  const trigger = el(
    'button',
    {
      type: 'button',
      class: 'oc-tools__bell-link',
      'aria-label': 'Notifications',
      'data-label': 'Notifications',
      'aria-describedby': COUNT_ID,
      'data-oc-works-alone': 'notifications',
    },
    lineIcon(BAR_ICONS.bell, 16),
  );
  const count = bell.querySelector('.header-bell__count');
  if (count && !count.id) count.id = COUNT_ID;
  bell.setAttribute('aria-hidden', 'true');
  slot.replaceChildren(trigger, bell);

  const listening = new AbortController();
  const { signal } = listening;
  if (count) showCountOnScrollTop(count, signal);
  const syncSite = (open: boolean): void => {
    if ((panel.style.display === 'block') !== open) bell.click();
  };
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Notifications');
  panel.tabIndex = -1;
  attachBarLayer(trigger, panel, 'dialog', {
    align: 'end',
    signal,
    focus: () => panel.querySelector<HTMLElement>('a[href]') ?? panel,
    onClosed: () => {
      syncSite(false);
    },
  });
  panel.addEventListener(
    'beforetoggle',
    (event) => {
      if (event.newState === 'open') syncSite(true);
    },
    { signal },
  );

  putBellBack = () => {
    if (panel.matches(':popover-open')) panel.hidePopover();
    syncSite(false);
    listening.abort();
    trigger.remove();
    if (count?.id === COUNT_ID) count.removeAttribute('id');
    bell.removeAttribute('aria-hidden');
    panel.classList.remove('oc-barmenu');
    for (const name of ['popover', 'role', 'aria-label', 'tabindex']) panel.removeAttribute(name);
    for (const name of ['left', 'top', '--oc-barmenu-room']) panel.style.removeProperty(name);
    bell.append(panel);
    document.querySelector('#header .lang-chooser > div:first-child')?.prepend(bell);
  };
}

/** Codeforces' script puts the bell into the header once the page is ready; palette themes show it in the bar. */
export const barBell: SkinAdapter = {
  name: 'bar-bell',
  selector: '#header .header-bell',
  reason:
    'The bell must sit in the bar with its click handlers, and its panel must close like the menus beside it; a stylesheet cannot move a node or make a div a keyboard button.',
  looks: 'skinned',
  adapt() {
    moveBellIntoBar();
  },
  revert() {
    putBellBack?.();
    putBellBack = null;
  },
};

/** Makes Codeforces' scroll to top strip a button that the keyboard can reach and press. */
export const scrollTopButton: SkinAdapter = {
  name: 'scroll-top-button',
  selector: 'div.button-up',
  reason: 'The strip is a div with a click handler; a stylesheet cannot give it a role, a name or a tab stop.',
  looks: 'skinned',
  adapt(strip) {
    strip.setAttribute('role', 'button');
    strip.setAttribute('tabindex', '0');
    if (!strip.hasAttribute('data-oc-unread')) strip.setAttribute('aria-label', 'Back to top');
    strip.addEventListener('keydown', pressWithKeyboard);
  },
  revert(strip) {
    strip.removeAttribute('role');
    strip.removeAttribute('tabindex');
    strip.removeAttribute('aria-label');
    strip.removeEventListener('keydown', pressWithKeyboard);
  },
};
