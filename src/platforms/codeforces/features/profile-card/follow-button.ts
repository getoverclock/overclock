import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { shownStar } from '@/platforms/codeforces/components/user-handle/friend-star';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

const STAR_ICON = ['m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z'];
const ANSWER_WAIT_MS = 10_000;

/** The text of a button; a narrow Compact card shows the icon alone. */
export const buttonLabel = (text: string): HTMLElement => el('span', { class: 'oc-pc-btn-label' }, text);

/** Follow or Following, as Codeforces' own star in `box` says. A click by the person presses that star once. */
export function followButton(box: Element): HTMLButtonElement | null {
  if (!shownStar(box)) return null;
  let pressed: HTMLImageElement | null = null;
  let failed = false;
  let timer = 0;
  const button = el('button', {
    type: 'button',
    class: 'oc-pc-btn',
    onclick: byUser(() => {
      const star = shownStar(box);
      if (pressed || !star) return;
      pressed = star;
      failed = false;
      timer = window.setTimeout(() => {
        pressed = null;
        failed = true;
        render();
      }, ANSWER_WAIT_MS);
      render();
      star.click();
    }),
  });
  function render(): void {
    const following = shownStar(box)?.classList.contains('removeFriend') ?? false;
    const text = pressed ? 'Saving' : failed ? 'Not saved. Try again' : following ? 'Following' : 'Follow';
    button.replaceChildren(lineIcon(STAR_ICON, 16), buttonLabel(text));
    button.setAttribute('aria-label', text);
    button.setAttribute('aria-pressed', String(following));
    // Not `disabled`, which would take the focus away from a person on the keyboard.
    button.setAttribute('aria-disabled', String(pressed !== null));
    button.title = text;
    button.classList.toggle('oc-pc-btn-failed', failed);
  }
  let seen = shownStar(box);
  new MutationObserver(() => {
    const star = shownStar(box);
    if (!star || star === seen) return;
    seen = star;
    window.clearTimeout(timer);
    pressed = null;
    failed = false;
    render();
  }).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  render();
  return button;
}
