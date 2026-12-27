import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { PACK_STATES_KEY, type PicturesRequest } from './picture-packs';

/** Every place is near the screen. */
class ObserverForTests {
  constructor(private readonly call: IntersectionObserverCallback) {}
  observe(target: Element): void {
    queueMicrotask(() => {
      this.call([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry], this as never);
    });
  }
  unobserve(): void {
    // It tells only once.
  }
}

const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));
/** The files of each message to the service worker. */
let messages: string[][] = [];
let answer: (file: string) => string | null = (file) => btoa(file);

const place = (): HTMLElement => {
  const element = document.createElement('span');
  document.body.append(element);
  return element;
};
const saveState = (shown: string | null): Promise<void> =>
  browser.storage.local.set({
    [PACK_STATES_KEY]: shown ? { logos: { status: 'ready', received: 1, shown } } : {},
  });

/** A page load: the modules start anew. */
async function openPage() {
  vi.resetModules();
  return { ...(await import('./draw-picture')), ...(await import('./stored-pictures')) };
}

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  document.body.replaceChildren();
  messages = [];
  answer = (file) => btoa(file);
  browser.runtime.onMessage.addListener((message: PicturesRequest, _sender, respond: (value: unknown) => void) => {
    messages.push([...message.files]);
    respond(message.files.map(answer));
    return true;
  });
  vi.stubGlobal('IntersectionObserver', ObserverForTests);
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      decode = () => Promise.resolve();
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('drawPicture', () => {
  it('gives the address of a picture in the package at once, and asks nobody', async () => {
    const { drawPicture } = await openPage();
    const show = vi.fn();
    const target = place();
    drawPicture(target, 'places', 'in.avif', show);
    drawPicture(target, 'logos', 'mit.webp', show);
    expect(show.mock.calls).toEqual([
      [expect.stringMatching(/\/places\/in\.avif$/)],
      [expect.stringMatching(/\/institutions\/logos\/mit\.webp$/)],
    ]);
    expect(target.hasAttribute('data-oc-picture')).toBe(false);
    await settle();
    expect(messages).toEqual([]);
  });
});

describe('drawStoredPicture', () => {
  it('keeps the fallback without the pack, and shows the picture on the open page when the pack comes', async () => {
    const { drawStoredPicture } = await openPage();
    const target = place();
    const show = vi.fn();
    drawStoredPicture(target, 'logos', 'mit.webp', show);
    expect(target.dataset.ocPicture).toBe('missing');
    await settle();
    expect(messages).toEqual([]);
    await saveState('l1');
    await settle();
    expect(show).toHaveBeenCalledExactlyOnceWith(`data:image/webp;base64,${btoa('mit.webp')}`);
    expect(target.dataset.ocPicture).toBe('new');
    expect(localStorage.getItem('oc-picture-packs')).toBe('logos');
  });

  it('asks for all pictures of one step in one message, and once for each', async () => {
    await saveState('l1');
    localStorage.setItem('oc-picture-packs', 'logos');
    const { drawStoredPicture } = await openPage();
    const targets = ['a.webp', 'b.webp', 'a.webp'].map((file) => {
      const target = place();
      drawStoredPicture(target, 'logos', file, () => undefined);
      return target;
    });
    expect(targets.map(({ dataset }) => dataset.ocPicture)).toEqual(['loading', 'loading', 'loading']);
    await settle();
    expect(messages).toEqual([['a.webp', 'b.webp']]);
    const show = vi.fn();
    const again = place();
    drawStoredPicture(again, 'logos', 'a.webp', show);
    expect(show).toHaveBeenCalledTimes(1);
    expect(again.hasAttribute('data-oc-picture')).toBe(false);
  });

  it('goes back to the fallback for a picture that is not in the pack', async () => {
    await saveState('l1');
    localStorage.setItem('oc-picture-packs', 'logos');
    answer = () => null;
    const { drawStoredPicture } = await openPage();
    const target = place();
    const show = vi.fn();
    drawStoredPicture(target, 'logos', 'new.webp', show);
    await settle();
    expect(target.dataset.ocPicture).toBe('missing');
    expect(show).not.toHaveBeenCalled();
  });

  it('forgets the pack when it was removed, so the next page draws the fallback at once', async () => {
    await saveState('l1');
    localStorage.setItem('oc-picture-packs', 'logos');
    const { drawStoredPicture } = await openPage();
    drawStoredPicture(place(), 'logos', 'a.webp', () => undefined);
    await settle();
    await saveState(null);
    await settle();
    expect(localStorage.getItem('oc-picture-packs')).toBeNull();
  });
});
