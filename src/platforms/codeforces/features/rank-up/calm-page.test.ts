import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { isAnyContestRunning } from '@/platforms/codeforces/contest-clock';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { isBusyPath, isCalmMoment, isPageCalm } from './calm-page';

vi.mock('@/platforms/codeforces/contest-clock', () => ({ isAnyContestRunning: vi.fn(() => Promise.resolve(false)) }));

beforeEach(() => {
  fakeBrowser.reset();
  Element.prototype.checkVisibility = () => true;
  history.replaceState(null, '', '/');
});
afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-oc-zen');
  vi.mocked(isAnyContestRunning).mockResolvedValue(false);
});

describe('isBusyPath', () => {
  it.each([
    '/contest/2157/problem/D',
    '/problemset/problem/4/A',
    '/contest/2157/submit',
    '/contest/2157/my',
    '/contest/2157/status',
    '/contest/2157/submission/300000001',
    '/contest/2157/hacks',
    '/contestRegistration/2160/register',
    '/enter',
    '/usertalk',
    '/settings/general',
    '/blog/entry/123/edit',
  ])('keeps the moment away from %s', (path) => {
    expect(isBusyPath(path)).toBe(true);
  });

  it.each([
    '/',
    '/contests',
    '/problemset',
    '/profile/oc_ada',
    '/contest/2157/standings',
    '/blog/entry/123',
    '/ratings',
  ])('allows it on %s', (path) => {
    expect(isBusyPath(path)).toBe(false);
  });
});

describe('isCalmMoment', () => {
  it('is true on a page where nothing happens', async () => {
    expect(await isCalmMoment()).toBe(true);
  });

  it('waits while the person types or has text that is not sent', () => {
    document.body.innerHTML = '<textarea>old</textarea>';
    const field = document.querySelector('textarea');
    expect(isPageCalm()).toBe(true);
    field?.focus();
    expect(isPageCalm()).toBe(false);
    field?.blur();
    if (field) field.value = 'a comment';
    expect(isPageCalm()).toBe(false);
  });

  it('waits under an open dialog and in Zen mode', () => {
    document.body.innerHTML = '<div role="dialog">Announcement</div>';
    expect(isPageCalm()).toBe(false);
    document.body.replaceChildren();
    document.documentElement.setAttribute('data-oc-zen', '');
    expect(isPageCalm()).toBe(false);
  });

  it('waits for a verdict and for the end of a round', async () => {
    const live = { subs: { 1: { id: 1, key: '4A' } }, owner: null };
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.liveVerdicts]: live });
    expect(await isCalmMoment()).toBe(false);
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.liveVerdicts]: { subs: {}, owner: null } });
    vi.mocked(isAnyContestRunning).mockResolvedValue(true);
    expect(await isCalmMoment()).toBe(false);
  });
});
