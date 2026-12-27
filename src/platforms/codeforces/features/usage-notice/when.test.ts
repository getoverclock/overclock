import { afterEach, describe, expect, it, vi } from 'vitest';

import { whenIdleFor } from '@/platforms/codeforces/person-idle';

import { isCardPage, isQuietMoment, whenSeenFor } from './when';

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  document.documentElement.removeAttribute('data-oc-zen');
  vi.useRealTimers();
});

describe('isCardPage', () => {
  it.each(['/', '/problemset', '/problemset/page/2', '/profile/tourist'])('allows %s', (path) => {
    expect(isCardPage(path)).toBe(true);
  });

  it.each([
    '/problemset/problem/4/A',
    '/problemset/status',
    '/problemset/standings',
    '/contests',
    '/problemset/submit',
    '/problemset/customtest',
    '/contest/2000/submit',
    '/contest/2000',
    '/contest/2000/problem/A',
    '/gym/100001',
    '/group/abc/contest/5/problem/A',
  ])('keeps away from %s', (path) => {
    expect(isCardPage(path)).toBe(false);
  });
});

describe('isQuietMoment', () => {
  it('is false in Zen mode, while a contest runs and while a practice timer runs', () => {
    expect(isQuietMoment()).toBe(true);
    document.body.innerHTML = '<span class="oc-timer is-running"></span>';
    expect(isQuietMoment()).toBe(false);
    document.body.innerHTML = '<span class="oc-timer is-paused"></span>';
    expect(isQuietMoment()).toBe(true);
    document.documentElement.setAttribute('data-oc-zen', '');
    expect(isQuietMoment()).toBe(false);
    document.documentElement.removeAttribute('data-oc-zen');
    document.body.innerHTML = '<span class="countdown before-contest-2000-finish">1:00:00</span>';
    expect(isQuietMoment()).toBe(false);
    document.body.replaceChildren();
    sessionStorage.setItem('oc-contest-clock:2000', JSON.stringify({ endsAt: Date.now() + 1000 }));
    expect(isQuietMoment()).toBe(false);
    sessionStorage.setItem('oc-contest-clock:2000', JSON.stringify({ endsAt: Date.now() - 1000 }));
    expect(isQuietMoment()).toBe(true);
  });
});

describe('whenSeenFor', () => {
  it('counts only the time the page is in front', () => {
    vi.useFakeTimers();
    const seen = vi.fn();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    whenSeenFor(5000, seen);
    vi.advanceTimersByTime(3000);
    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60_000);
    expect(seen).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(1999);
    expect(seen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(seen).toHaveBeenCalledOnce();
    visibility.mockRestore();
  });

  it('waits until the person touched nothing for a while', async () => {
    vi.useFakeTimers();
    const idle = vi.fn();
    void whenIdleFor(3000).then(idle);
    await vi.advanceTimersByTimeAsync(2000);
    window.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(idle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(idle).toHaveBeenCalledOnce();
  });
});
