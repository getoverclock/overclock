import { followNextPage } from './next-page';
import { tabOfPage } from './tab-of-page';

const page = (path: string): string => new URL(path, location.origin).href;

describe('followNextPage', () => {
  const navigation = new EventTarget();
  let shown: (string | null)[] = [];
  let bar: HTMLElement;

  /** A navigation as the browser announces it; the returned function stops it. */
  const navigate = (path: string, init: Record<string, unknown> = {}): (() => void) => {
    const stopper = new AbortController();
    const event = Object.assign(new Event('navigate'), {
      destination: { url: page(path), sameDocument: false },
      hashChange: false,
      downloadRequest: null,
      signal: stopper.signal,
      ...init,
    });
    navigation.dispatchEvent(event);
    return () => {
      stopper.abort();
    };
  };
  const press = (init: PointerEventInit = {}): void => {
    bar
      .querySelector('a')
      ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse', ...init }));
  };
  const release = async (): Promise<void> => {
    window.dispatchEvent(new PointerEvent('pointerup'));
    await new Promise((done) => setTimeout(done));
  };

  /** Happy DOM does not take `persisted` from the options of the event. */
  const comeBack = (persisted: boolean): void => {
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  };

  beforeAll(() => {
    vi.stubGlobal('navigation', navigation);
    bar = document.createElement('header');
    bar.innerHTML = '<a href="/contests">Contests</a>';
    document.body.append(bar);
    followNextPage(bar, (next) => shown.push(next?.pathname ?? null));
  });
  beforeEach(() => {
    comeBack(true);
    shown = [];
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('tells the next page of any navigation, and that it is not coming once it is stopped', () => {
    const stop = navigate('/gyms');
    expect(shown).toEqual(['/gyms']);
    stop();
    expect(shown).toEqual(['/gyms', null]);
  });

  it('stays with the second page when the first navigation is dropped for it', () => {
    const stopFirst = navigate('/gyms');
    navigate('/ratings');
    stopFirst();
    expect(shown).toEqual(['/gyms', '/ratings']);
  });

  it('ignores a place on this page and a download, and has no next page for another site', () => {
    navigate('/x', { hashChange: true });
    navigate('/x', { destination: { url: page('/x'), sameDocument: true } });
    navigate('/x', { downloadRequest: 'x.zip' });
    expect(shown).toEqual([]);
    navigate('/x', { destination: { url: 'https://example.com/contests', sameDocument: false } });
    expect(shown).toEqual([null]);
  });

  it('answers a press before the click, and takes it back when the press starts no navigation', async () => {
    press();
    expect(shown).toEqual(['/contests']);
    await release();
    expect(shown).toEqual(['/contests', null]);
  });

  it('keeps the pressed page once its navigation started', async () => {
    press();
    window.dispatchEvent(new PointerEvent('pointerup'));
    navigate('/contests');
    await new Promise((done) => setTimeout(done));
    expect(shown).not.toContain(null);
  });

  it('goes back to the page on its way when a second press starts nothing', async () => {
    navigate('/gyms');
    press();
    await release();
    expect(shown).toEqual(['/gyms', '/contests', '/gyms']);
  });

  it('does not answer a press that opens another tab, or a finger that may scroll', async () => {
    press({ metaKey: true });
    press({ ctrlKey: true });
    press({ shiftKey: true });
    press({ button: 1 });
    press({ pointerType: 'touch' });
    await release();
    expect(shown).toEqual([]);
  });

  it('forgets the next page when the browser brings this page back from its cache', () => {
    navigate('/gyms');
    comeBack(false);
    expect(shown).toEqual(['/gyms']);
    comeBack(true);
    expect(shown).toEqual(['/gyms', null]);
  });
});

describe('tabOfPage', () => {
  it.each([
    ['/', '/'],
    ['/contests', '/contests'],
    ['/contest/2294/standings/friends/true', '/contests'],
    ['/problemset/problem/4/A', '/problemset'],
    ['/gym/106905/problem/A', '/gyms'],
    ['/edu/course/2', '/edu/courses'],
    ['/groups', '/groups/my'],
    ['/contest/2294/my', null],
    ['/contest/2294/problems', null],
    ['/contests/with/tourist', null],
    ['/profile/tourist', null],
    ['/blog/entry/159436', null],
  ])('marks on %s the tab %s', (path, tab) => {
    expect(tabOfPage(new URL(page(path)))).toBe(tab);
  });
});
