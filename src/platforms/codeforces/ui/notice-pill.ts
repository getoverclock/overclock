import { el } from '@/core/dom/create-element';
import { areSingleKeysOn } from '@/platforms/codeforces/shortcut-keys';

const SHOWN_MS = 2500;

let hideTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Says `text` in a pill at the bottom center for 2.5 s, with `key` as the way back while single-key shortcuts are on.
 * For a key or a palette command that changes the page where no control for it is in view.
 */
export function showNoticePill(text: string, key?: string): void {
  const shown = document.querySelector<HTMLElement>('.oc-reading-notice');
  const notice = shown ?? el('div', { class: 'oc oc-reading-notice', role: 'status', 'aria-live': 'polite' });
  if (!shown) document.body.append(notice);
  notice.replaceChildren(
    text,
    ...(key && areSingleKeysOn() ? [el('kbd', { class: 'oc-kbd' }, key.toUpperCase()), 'to switch back'] : []),
  );
  notice.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    notice.hidden = true;
  }, SHOWN_MS);
}
