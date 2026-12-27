import type { FriendStore } from './friend-store';

const ANSWER_WAIT_MS = 10_000;

/**
 * The star Codeforces shows now. After every saved click its script hides the pressed star and adds a new one behind
 * it, so a star read earlier is the wrong one to read or press.
 */
export const shownStar = (box: Element): HTMLImageElement | null =>
  [...box.querySelectorAll<HTMLImageElement>('img.friendStar')]
    .filter((star) => star.style.display !== 'none')
    .at(-1) ?? null;

const isFriendStar = (star: Element): boolean => star.classList.contains('removeFriend');

/** The row or the profile box a star stands in names its person. */
function personOf(star: Element): { readonly box: Element; readonly handle: string } | null {
  const box = star.closest('tr, .userbox');
  const handle = box?.querySelector('a.rated-user')?.textContent.trim();
  return box && handle ? { box, handle } : null;
}

/** Takes what the star of an open profile says, which is newer than the kept list. */
export function takeProfileStar(store: FriendStore, page: ParentNode): void {
  const box = page.querySelector('.userbox');
  const star = box && shownStar(box);
  const person = star && personOf(star);
  if (person) store.setFriend(person.handle, isFriendStar(star));
}

/** Records every star Codeforces saves on this page: a press counts once Codeforces shows the new star. */
export function followStarClicks(store: FriendStore, page: Document): void {
  page.addEventListener(
    'click',
    ({ target }) => {
      const pressed = target instanceof Element && target.matches('img.friendStar') ? target : null;
      const person = pressed && personOf(pressed);
      if (!person) return;
      const { box, handle } = person;
      const saved = new MutationObserver(() => {
        const star = shownStar(box);
        if (!star || star === pressed) return;
        stop();
        store.setFriend(handle, isFriendStar(star));
      });
      const timer = setTimeout(() => {
        stop();
      }, ANSWER_WAIT_MS);
      const stop = (): void => {
        saved.disconnect();
        clearTimeout(timer);
      };
      saved.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    },
    { capture: true },
  );
}
