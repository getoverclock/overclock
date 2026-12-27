// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { playSound } from '@/core/sound/sound-player';
import { peekFavourite, rememberFavourites } from '@/platforms/codeforces/api/favourites';
import { startFavouriteIconController } from '@/platforms/codeforces/favourite-icon';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { tellUnsentFavourite } from '@/platforms/codeforces/unsent-favourite';
import { saveSettings } from '@/settings/settings';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { favouriteButton } from './favourite-button';

vi.mock('@/core/sound/sound-player', () => ({ playSound: vi.fn() }));

const problem = parseProblemRoute('/contest/2294/problem/A')!;
const star = { contestId: 2294, index: 'A', entityId: '4553052', saved: false };
const CONTEST_PAGE =
  '<table><tr><td class="id"><a href="/contest/2294/problem/A">A</a></td><td><img class="toggle-favourite remove-favourite" data-type="PROBLEM" data-entityId="4553052"></td></tr></table>';

const fetchMock = vi.fn<typeof fetch>();
const posts = (): string[] =>
  fetchMock.mock.calls.flatMap(([, init]) => (init?.method === 'POST' ? [init.body as string] : []));
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50);

function mount(): HTMLButtonElement {
  const button = favouriteButton(problem, 'me');
  document.body.replaceChildren(button);
  return button;
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.useFakeTimers();
  vi.mocked(playSound).mockClear();
  fetchMock
    .mockReset()
    .mockImplementation((_, init) =>
      Promise.resolve(init?.method === 'POST' ? Response.json({ success: 'true' }) : new Response(CONTEST_PAGE)),
    );
  vi.stubGlobal('fetch', fetchMock);
  document.head.innerHTML = '<meta name="X-Csrf-Token" content="tok"/>';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('favouriteButton', () => {
  it('shows the cached state on load without a request', async () => {
    await rememberFavourites('me', [{ ...star, saved: true }], Date.now());
    const button = mount();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(button.title).toBe('Saved in your Codeforces favourites. Click to remove it.');
    expect(button.getAttribute('aria-label')).toBe('Saved in your Codeforces favourites. Click to remove it.');
    expect(button.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads the contest page only after 3 idle seconds and never posts by itself', async () => {
    const button = mount();
    await vi.advanceTimersByTimeAsync(2900);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(button.title).toBe('Saved in your Codeforces favourites. Click to remove it.');
    expect(posts()).toEqual([]);
  });

  it('saves nothing when a page script clicks it', async () => {
    await rememberFavourites('me', [star], Date.now());
    const button = mount();
    await settle();
    clickFromPageScript(button);
    await settle();
    expect(posts()).toEqual([]);
    expect(button.title).toBe('Save to your Codeforces favourites');
  });

  it('saves on a click, remembers it and plays a sound', async () => {
    await rememberFavourites('me', [star], Date.now());
    const button = mount();
    await settle();
    button.click();
    expect(button.title).toBe('Saving to your Codeforces favourites');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.hasAttribute('data-oc-saved')).toBe(true);
    expect(button.hasAttribute('data-oc-confirmed')).toBe(false);
    await settle();
    expect(button.title).toBe('Saved in your Codeforces favourites. Click to remove it.');
    expect(button.getAttribute('aria-busy')).toBe('false');
    expect(button.hasAttribute('data-oc-confirmed')).toBe(true);
    expect(posts()).toHaveLength(1);
    expect(posts()[0]).toContain('entityId=4553052&type=PROBLEM&isFavourite=true');
    expect((await peekFavourite('me', problem)).saved).toBe(true);
    expect(playSound).toHaveBeenCalledExactlyOnceWith('toggle-on');
  });

  it('puts the old state back, says why and plays the failure sound when Codeforces refuses', async () => {
    await rememberFavourites('me', [star], Date.now());
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    const button = mount();
    await settle();
    button.click();
    await settle();
    expect(button.title).toBe('Save to your Codeforces favourites');
    expect(button.querySelector('svg')?.getAttribute('fill')).toBe('none');
    expect((await peekFavourite('me', problem)).saved).toBe(false);
    expect(playSound).toHaveBeenCalledExactlyOnceWith('action-failed');
    const toast = document.querySelector('.oc-toast--failed')?.textContent;
    expect(toast).toContain('Could not save to favourites');
    expect(toast).toContain('Codeforces refused the change.');
  });

  it('reads the id at once for a click, and posts nothing when the problem turns out to be saved', async () => {
    const button = mount();
    button.click();
    await settle();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(posts()).toEqual([]);
    expect(button.title).toBe('Saved in your Codeforces favourites. Click to remove it.');
  });

  it('tries again on every click after a failed read, and says which of the two went wrong', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 502 }));
    const button = mount();
    button.click();
    await settle();
    expect(document.querySelector('.oc-toast')?.textContent).toContain('Could not reach Codeforces. Try again.');
    document.querySelector('.oc-toast')?.remove();
    fetchMock.mockResolvedValueOnce(new Response('<table></table>'));
    button.click();
    await settle();
    const toast = document.querySelector('.oc-toast');
    expect(toast?.textContent).toContain('Codeforces has no favourite for this problem.');
    expect(toast?.querySelector('a')?.getAttribute('href')).toBe('/contest/2294');
    fetchMock.mockResolvedValueOnce(new Response(CONTEST_PAGE.replace('remove-', 'add-')));
    button.click();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(button.title).toBe('Saved in your Codeforces favourites. Click to remove it.');
  });

  it('leaves word for the next page when the page closes before the id is known, and never sends by itself', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const button = mount();
    button.click();
    await settle();
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    document.body.innerHTML = '<div class="lang-chooser"><a href="/profile/me">me</a></div>';
    await tellUnsentFavourite();
    expect(document.querySelector('.oc-toast')?.textContent).toContain('Not saved to favourites');
    expect(posts()).toEqual([]);
    document.body.replaceChildren();
    await tellUnsentFavourite();
    expect(document.querySelector('.oc-toast')).toBeNull();
  });

  it('follows a change made in another tab', async () => {
    await rememberFavourites('me', [star], Date.now());
    const button = mount();
    await settle();
    await rememberFavourites('me', [{ ...star, saved: true }], Date.now());
    await settle();
    expect(button.title).toBe('Saved in your Codeforces favourites. Click to remove it.');
  });

  it('answers the palette with a message, because Zen mode hides the button', async () => {
    await rememberFavourites('me', [star], Date.now());
    mount();
    await settle();
    emitPageEvent('oc-toggle-favourite');
    await settle();
    expect(document.querySelector('.oc-toast')?.textContent).toContain('Saved to your Codeforces favourites');
  });

  it('ends on the last state asked for when the user clicks again during the request', async () => {
    await rememberFavourites('me', [star], Date.now());
    const button = mount();
    await settle();
    button.click();
    await Promise.resolve();
    button.click();
    await settle();
    expect(button.title).toBe('Save to your Codeforces favourites');
    expect((await peekFavourite('me', problem)).saved).toBe(false);
  });

  it('takes the icon the user picks at once', async () => {
    startFavouriteIconController();
    const button = mount();
    await settle();
    const starPath = button.querySelector('path')?.getAttribute('d');
    await saveSettings({ favouriteIcon: 'bookmark' });
    await settle();
    expect(button.querySelector('path')?.getAttribute('d')).not.toBe(starPath);
    expect(button.textContent).toBe('SaveSaved');
    await saveSettings({ favouriteIcon: 'star' });
    await settle();
    expect(button.querySelector('path')?.getAttribute('d')).toBe(starPath);
  });
});
