import { flagsOnPage } from '@/core/availability/page-start';
import { settingFlag } from '@/core/availability/remote-flags';
import { svg } from '@/core/dom/create-element';

import { friendStore } from './friend-store';
import { ANY_USER_HANDLE, handleOfLink, NATIVE_USER_HANDLE, OWN_USER_HANDLE } from './user-handle';

const MARKS_OFF_KEY = 'oc-friend-marks-off';
const MARK_CLASS = 'oc-friend-mark';
/**
 * Its own tag, not a span: a span inserted into a table matches the `span` in the skin's `:has(span)` rules and
 * restyles the whole table, about 10 ms on a 200 row standings page.
 */
const MARK_TAG = 'oc-friend-mark';
const MARK_LABEL = 'Your friend';
const STAR_PATH = 'M12 2.8l2.75 5.57 6.15.9-4.45 4.33 1.05 6.12L12 16.83l-5.5 2.89 1.05-6.12L3.1 9.27l6.15-.9z';

let marksOn = readMarksOn();

function readMarksOn(): boolean {
  if (flagsOnPage().has(settingFlag('friendMarks'))) return false;
  try {
    return globalThis.localStorage.getItem(MARKS_OFF_KEY) !== '1';
  } catch {
    return true;
  }
}

/** Turns the friend marks on or off for every handle, and keeps the choice for the next page's first paint. */
export function setFriendMarksOn(on: boolean): void {
  try {
    if (on) globalThis.localStorage.removeItem(MARKS_OFF_KEY);
    else globalThis.localStorage.setItem(MARKS_OFF_KEY, '1');
  } catch {
    // Without localStorage the choice still applies to this page.
  }
  if (on === marksOn) return;
  marksOn = on;
  refreshEveryHandle();
}

/** The star after a friend's handle: 11 px, its own gold, named for screen readers. */
export function friendMark(): HTMLElement {
  const mark = document.createElement(MARK_TAG);
  mark.className = MARK_CLASS;
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', MARK_LABEL);
  mark.title = MARK_LABEL;
  mark.append(
    svg('svg', { viewBox: '0 0 24 24', width: 11, height: 11, 'aria-hidden': 'true', focusable: 'false' }, [
      svg('path', { d: STAR_PATH }),
    ]),
  );
  return mark;
}

/** The handle a link stands for: its `data-oc-user`, else its profile href. Sets `data-oc-user` on native links. */
export function upgradeHandleLink(link: HTMLElement): string | null {
  const known = link.dataset.ocUser;
  if (known) return known;
  const handle = link instanceof HTMLAnchorElement ? handleOfLink(link) : null;
  if (handle) link.dataset.ocUser = handle;
  return handle;
}

/**
 * Writes a friend's state (`data-oc-friend="true"`, absent for everyone else) and puts the star right after a friend's handle, as a sibling,
 * so the link itself keeps its text, class and href. A star that `comesLate` to a name on the screen takes no room.
 */
export function applyFriendState(link: HTMLElement, comesLate = false): void {
  const handle = upgradeHandleLink(link);
  if (!handle) return;
  const shows =
    marksOn &&
    friendStore.known &&
    link.dataset.ocMark !== 'off' &&
    handle.toLowerCase() !== friendStore.ownerHandle &&
    friendStore.isFriend(handle);
  const friend = friendStore.known && handle.toLowerCase() !== friendStore.ownerHandle && friendStore.isFriend(handle);
  if (friend !== (link.dataset.ocFriend === 'true')) {
    if (friend) link.dataset.ocFriend = 'true';
    else delete link.dataset.ocFriend;
  }
  const next = link.nextElementSibling;
  const hasMark = next?.classList.contains(MARK_CLASS) ?? false;
  if (shows && !hasMark) {
    const mark = friendMark();
    mark.toggleAttribute('data-oc-late', comesLate);
    link.after(mark);
  } else if (!shows && hasMark) next?.remove();
}

/** Brings every handle on the page to the store's current state, after a list read, an add or a remove. */
export function refreshEveryHandle(): void {
  for (const link of document.querySelectorAll<HTMLElement>(
    `${NATIVE_USER_HANDLE}, ${OWN_USER_HANDLE}, ${ANY_USER_HANDLE}`,
  ))
    applyFriendState(link, true);
}
