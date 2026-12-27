import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cached } from '@/core/storage/cache';
import { getUserInfo } from '@/platforms/codeforces/api/queries';
import { ratingHistoryCacheKey, userInfoCacheKey } from '@/platforms/codeforces/api/stored-person';
import { onOwnRatingChanged } from '@/platforms/codeforces/own-rating';
import { DEFAULT_SETTINGS, type RatingDisplay, saveSettings } from '@/settings/settings';

import { SiteBar } from './site-bar';
import { mountAccountMenu } from './user-menu';

vi.mock('@/platforms/codeforces/api/queries', () => ({ getUserInfo: vi.fn() }));

const HEADER = `
  <div id="header"><div class="lang-chooser"><div></div><div>
    <a href="/profile/someone">someone</a> | <a href="/abc/logout">Logout</a>
  </div></div></div>`;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function mount(
  ratingDisplay: RatingDisplay,
  rating?: number,
  { avatar = '', inBar = true, fails = false } = {},
): { rating: HTMLElement; button: HTMLElement } {
  vi.mocked(getUserInfo).mockResolvedValue({ value: { handle: 'someone', rating, avatar }, at: 1 });
  if (fails) vi.mocked(getUserInfo).mockRejectedValue(new Error('refused'));
  document.body.innerHTML = HEADER;
  const bar = new SiteBar();
  const topBar = { ...DEFAULT_SETTINGS.topBar, rating: inBar };
  mountAccountMenu(bar, { ratingDisplay, topBar, practicePage: true });
  document.body.append(bar.root);
  const [number, button] = [
    bar.tools.querySelector<HTMLElement>('.oc-account__rating'),
    bar.tools.querySelector<HTMLElement>('.oc-account'),
  ];
  if (!number || !button) throw new Error('no account button');
  return { rating: number, button };
}

describe('the rating in the account button', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          // No layout in happy-dom.
        }

        disconnect(): void {
          // Nothing is observed.
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps its place until the first answer, then shows the number at once on the next page', async () => {
    const first = mount('shown', 1424);
    expect([first.rating.hidden, first.rating.textContent]).toEqual([false, '']);
    await settle();
    expect(first.rating.textContent).toBe('1424');
    expect(mount('shown', 1424).rating.textContent).toBe('1424');
  });

  it('takes a rating that is stored after the first answer failed, and tells the rank up moment once', async () => {
    const changed = vi.fn();
    const stop = onOwnRatingChanged(changed);
    const { rating, button } = mount('shown', 1424, { fails: true });
    await settle();
    expect(rating.textContent).toBe('');
    await cached(ratingHistoryCacheKey('other'), 1000, () => Promise.resolve([{ newRating: 2900 }]));
    await settle();
    expect(rating.textContent).toBe('');

    await cached(ratingHistoryCacheKey('Someone'), 1000, () =>
      Promise.resolve([{ newRating: 1300 }, { newRating: 1424 }]),
    );
    await cached(userInfoCacheKey('someone'), 1000, () => Promise.resolve({ handle: 'someone', rating: 1424 }));
    await settle();
    stop();
    expect([rating.hidden, rating.textContent]).toEqual([false, '1424']);
    expect(button.getAttribute('aria-label')).toBe('someone, specialist, rating 1424. Open the account menu');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('does not set the rating back to an account answer that is older than the stored rating history', async () => {
    await cached(ratingHistoryCacheKey('someone'), 1000, () => Promise.resolve([{ newRating: 1500 }]));
    const { rating } = mount('shown', 1424);
    await settle();
    expect(rating.textContent).toBe('1500');
  });

  it('takes no node out when a newer number comes, because Chrome would cut the Undo step of someone who types', async () => {
    const { button, rating } = mount('shown', 1424);
    await settle();
    const taken: Node[] = [];
    const watcher = new MutationObserver((records) => {
      for (const { removedNodes } of records) taken.push(...removedNodes);
    });
    watcher.observe(button, { childList: true, subtree: true });
    await cached(ratingHistoryCacheKey('someone'), 1000, () => Promise.resolve([{ newRating: 1500 }]));
    await settle();
    watcher.disconnect();
    expect(rating.textContent).toBe('1500');
    expect(taken).toEqual([]);
  });

  it('takes away the empty place when the later answer has no rating', async () => {
    const { rating } = mount('shown', undefined, { fails: true });
    await settle();
    expect(rating.hidden).toBe(false);
    await cached(ratingHistoryCacheKey('someone'), 1000, () => Promise.resolve([]));
    await settle();
    expect(rating.hidden).toBe(true);
  });

  it('forgets the number when another person signs in', async () => {
    mount('shown', 1424);
    await settle();
    localStorage.setItem('oc-own-rating', 'other:2900');
    expect(mount('shown', 1424).rating.textContent).toBe('');
  });

  it('shows only the colour of the ring in the colour mode, and neither while ratings are hidden', async () => {
    const color = mount('color', 1424);
    await settle();
    expect([color.rating.hidden, color.rating.textContent]).toEqual([true, '']);
    expect(color.button.style.getPropertyValue('--rank')).toBe('var(--rank-cyan)');
    expect(color.button.getAttribute('aria-label')).toBe('someone, specialist. Open the account menu');

    const hidden = mount('hidden', 1424);
    await settle();
    expect(hidden.rating.textContent).toBe('');
    expect(hidden.button.style.getPropertyValue('--rank')).toBe('');
    expect(hidden.button.getAttribute('aria-label')).toBe('someone. Open the account menu');
  });

  it('follows a change of the mode on the open page', async () => {
    const { rating } = mount('shown', 1424);
    await settle();
    await saveSettings({ ratingDisplay: 'hidden' });
    await settle();
    expect([rating.hidden, rating.textContent]).toEqual([true, '']);
  });

  it('leaves the number out of the button and its name when the bar is asked not to show it', async () => {
    const { rating, button } = mount('shown', 1424, { inBar: false });
    await settle();
    expect([rating.hidden, rating.textContent]).toEqual([true, '']);
    expect(button.getAttribute('aria-label')).toBe('someone, specialist. Open the account menu');
  });

  it('shows the initial until the picture has loaded, and keeps it when the picture fails', async () => {
    const pictures: HTMLImageElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((name: string) => {
      const node = create(name);
      if (node instanceof HTMLImageElement) pictures.push(node);
      return node;
    });
    const { button } = mount('shown', 1424, { avatar: 'https://userpic.example/someone.jpg' });
    await settle();
    vi.restoreAllMocks();
    const avatar = button.querySelector('.oc-account__avatar');
    expect(pictures.length).toBeGreaterThan(0);
    for (const picture of pictures) picture.dispatchEvent(new Event('error'));
    expect([avatar?.textContent, avatar?.querySelector('img')]).toEqual(['S', null]);
    for (const picture of pictures) picture.dispatchEvent(new Event('load'));
    expect(avatar?.querySelector('img')).not.toBeNull();
  });

  it('gives an unrated person no empty place once the answer is there, on the first page and on the next', async () => {
    const first = mount('shown');
    await settle();
    expect(first.rating.hidden).toBe(true);
    expect(mount('shown').rating.hidden).toBe(true);
  });
});
