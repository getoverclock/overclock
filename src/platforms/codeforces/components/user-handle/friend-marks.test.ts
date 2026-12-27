import { beforeEach, describe, expect, it } from 'vitest';

import { applyFriendState, refreshEveryHandle, setFriendMarksOn } from './friend-marks';
import { friendStore } from './friend-store';
import { renderUserHandle } from './user-handle';

const ROW = `<table><tr><td class="contestant-cell">
  <a class="rated-user user-legendary" href="/profile/tourist"><span class="legendary-user-first-letter">t</span>ourist</a>
</td><td><a class="rated-user user-blue" href="/profile/Petr">Petr</a></td>
<td><a class="rated-user user-cyan" href="/profile/me">me</a></td></tr></table>`;

describe('friend marks', () => {
  beforeEach(async () => {
    localStorage.clear();
    setFriendMarksOn(true);
    await friendStore.start('');
    localStorage.setItem('oc-friend-list', JSON.stringify({ owner: 'me', readAt: Date.now(), handles: ['tourist'] }));
    await friendStore.start('me');
    document.body.innerHTML = ROW;
  });

  it('marks a native friend handle after the link, leaving its text, class and href', () => {
    refreshEveryHandle();
    const tourist = document.querySelector<HTMLAnchorElement>('a[href="/profile/tourist"]');
    expect(tourist?.className).toBe('rated-user user-legendary');
    expect(tourist?.textContent).toBe('tourist');
    expect(tourist?.dataset.ocUser).toBe('tourist');
    expect(tourist?.dataset.ocFriend).toBe('true');
    const mark = tourist?.nextElementSibling;
    expect(mark?.className).toBe('oc-friend-mark');
    expect(mark?.getAttribute('aria-label')).toBe('Your friend');
    expect(mark?.getAttribute('title')).toBe('Your friend');
    expect(document.querySelector('a[href="/profile/Petr"]')?.hasAttribute('data-oc-friend')).toBe(false);
    expect(document.querySelectorAll('.oc-friend-mark')).toHaveLength(1);
  });

  it('never marks the signed-in user, and is safe to run twice', () => {
    refreshEveryHandle();
    refreshEveryHandle();
    expect(document.querySelector('a[href="/profile/me"]')?.hasAttribute('data-oc-friend')).toBe(false);
    expect(document.querySelectorAll('.oc-friend-mark')).toHaveLength(1);
  });

  it('adds and removes the star on every handle of a user when the store changes', () => {
    document.body.append(renderUserHandle({ handle: 'Petr', rating: 2700 }));
    refreshEveryHandle();
    friendStore.setFriend('petr', true);
    refreshEveryHandle();
    expect(document.querySelectorAll('[data-oc-user="Petr"] + .oc-friend-mark')).toHaveLength(2);
    friendStore.setFriend('tourist', false);
    refreshEveryHandle();
    expect(document.querySelector('a[href="/profile/tourist"] + .oc-friend-mark')).toBeNull();
  });

  it('marks a star that comes to a name on the screen, so that it takes no room (D309)', () => {
    const drawn = document.querySelector<HTMLAnchorElement>('a[href="/profile/tourist"]')!;
    applyFriendState(drawn);
    expect(drawn.nextElementSibling?.hasAttribute('data-oc-late')).toBe(false);
    friendStore.setFriend('petr', true);
    refreshEveryHandle();
    const late = document.querySelector('a[href="/profile/Petr"] + .oc-friend-mark');
    expect(late?.hasAttribute('data-oc-late')).toBe(true);
    expect(drawn.nextElementSibling?.hasAttribute('data-oc-late')).toBe(false);
  });

  it('respects a place that turns the mark off, and the setting', () => {
    const own = renderUserHandle({ handle: 'tourist', rating: 3800 }, { friendMark: false });
    document.body.append(own);
    refreshEveryHandle();
    expect(own.nextElementSibling).toBeNull();
    setFriendMarksOn(false);
    expect(document.querySelectorAll('.oc-friend-mark')).toHaveLength(0);
  });
});
