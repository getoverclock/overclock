import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OFFER_CLOSED_KEY, PACK_STATES_KEY, type PacksRequest, type PackStates } from './picture-packs';

vi.mock('@/core/dom/user-gesture', () => ({ byUser: (run: () => void) => run }));

const FACTS = {
  places: { version: 'p1', files: 225, bytes: 6_930_345 },
  logos: { version: 'l1', files: 463, bytes: 1_019_458 },
};
const READY: PackStates = {
  places: { status: 'ready', received: 6_930_345, shown: 'p1' },
  logos: { status: 'ready', received: 1_019_458, shown: 'l1' },
};
const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));
const save = (states: PackStates): Promise<void> => browser.storage.local.set({ [PACK_STATES_KEY]: states });
let requests: PacksRequest[] = [];

const visibleButtons = (element: HTMLElement): (string | null)[] =>
  [...element.querySelectorAll('button')].filter(({ hidden }) => !hidden).map(({ textContent }) => textContent);
const press = (element: HTMLElement, label: string): void => {
  [...element.querySelectorAll('button')].find(({ textContent }) => textContent === label)?.click();
};

async function openPage() {
  vi.resetModules();
  document.body.replaceChildren();
  return import('./pack-control');
}
async function openOffer(): Promise<HTMLElement> {
  const { pagePictureOffer } = await openPage();
  const offer = pagePictureOffer('Ghats of Varanasi');
  document.body.append(offer);
  await settle();
  return offer;
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.stubGlobal('OC_DOWNLOADED_PACKS', FACTS);
  requests = [];
  browser.runtime.onMessage.addListener((message: PacksRequest) => {
    requests.push(message);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the offer in the place of a photo', () => {
  it('names the photo and the size, and asks for nothing before a press', async () => {
    const offer = await openOffer();
    expect(offer.hidden).toBe(false);
    expect(offer.textContent).toContain('See the photo: Ghats of Varanasi');
    expect(offer.textContent).toContain('With 224 more and 463 logos. 7.9 MB, once.');
    expect(requests).toEqual([]);
    press(offer, 'Download');
    await settle();
    expect(requests).toEqual([{ type: 'oc-picture-packs', act: 'download', packs: ['places', 'logos'] }]);
  });

  it('shows the progress and leaves when the photos are here', async () => {
    const offer = await openOffer();
    await save({ places: { status: 'loading', received: 2_000_000, shown: null } });
    await settle();
    expect(offer.textContent).toContain('2.0 of 7.9 MB');
    expect(offer.querySelector('progress')?.hidden).toBe(false);
    expect(visibleButtons(offer)[0]).toBe('Pause');
    await save(READY);
    await settle();
    expect(offer.hidden).toBe(true);
  });

  it('stays closed on every later page after its cross', async () => {
    const offer = await openOffer();
    offer.querySelector<HTMLElement>('.oc-picture-offer__close')?.click();
    expect(offer.hidden).toBe(true);
    await settle();
    expect(await browser.storage.local.get(OFFER_CLOSED_KEY)).toEqual({ [OFFER_CLOSED_KEY]: true });
    expect((await openOffer()).hidden).toBe(true);
  });

  it('does not come by itself while the browser saves data', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    expect((await openOffer()).hidden).toBe(true);
  });
});

describe('the rows in Customize Overclock', () => {
  it('removes one pack and leaves the other', async () => {
    await save(READY);
    const { pictureRows } = await openPage();
    const rows = pictureRows();
    document.body.append(...rows);
    await settle();
    expect(rows.map(visibleButtons)).toEqual([['Remove'], ['Remove']]);
    const [, logos] = rows;
    if (logos) press(logos, 'Remove');
    await settle();
    expect(requests).toEqual([{ type: 'oc-picture-packs', act: 'remove', packs: ['logos'] }]);
  });
});

describe('the row in the popup and on the welcome page', () => {
  it('leaves when both packs are here', async () => {
    const { pictureRow } = await openPage();
    const row = pictureRow();
    document.body.append(row);
    await settle();
    expect(row.hidden).toBe(false);
    await save(READY);
    await settle();
    expect(row.hidden).toBe(true);
  });
});
