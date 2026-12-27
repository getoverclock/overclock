import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { startPackKeeper } from './pack-keeper';
import { deletePack, downloadPack, PackError, readPictures } from './pack-store';
import {
  PACK_STATES_KEY,
  type PackId,
  PACKS_MESSAGE,
  type PacksRequest,
  PICTURES_MESSAGE,
  readPackStates,
} from './picture-packs';

vi.mock('./pack-store', async (original) => ({
  ...(await original()),
  deletePack: vi.fn(() => Promise.resolve()),
  downloadPack: vi.fn(),
  readPictures: vi.fn(),
}));

const FACTS = { places: { version: 'p1', files: 2, bytes: 100 }, logos: { version: 'l1', files: 3, bytes: 50 } };
const BOTH: PackId[] = ['places', 'logos'];

/** The downloads that were started, each ended by hand. */
interface Started {
  readonly pack: PackId;
  readonly signal: AbortSignal;
  progress(received: number): void;
  end(error?: Error): void;
}
let started: Started[] = [];

const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));
async function ask(act: PacksRequest['act'], packs: PackId[] = BOTH): Promise<void> {
  void browser.runtime.sendMessage({ type: PACKS_MESSAGE, act, packs }).catch(() => undefined);
  await settle();
}
const statuses = async () =>
  Object.fromEntries(Object.entries(await readPackStates()).map(([pack, state]) => [pack, state.status]));

beforeEach(() => {
  fakeBrowser.reset();
  vi.stubGlobal('OC_DOWNLOADED_PACKS', FACTS);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  started = [];
  vi.mocked(deletePack).mockClear();
  vi.mocked(downloadPack).mockImplementation(
    (pack, _facts, _address, signal, progress) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('stopped'));
        });
        started.push({
          pack,
          signal,
          progress,
          end: (error) => {
            if (error) reject(error);
            else resolve();
          },
        });
      }),
  );
});
afterEach(async () => {
  // The module holds the running downloads.
  await ask('remove');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the keeper of the picture packs', () => {
  it('starts nothing without a press', async () => {
    startPackKeeper();
    await settle();
    expect(started).toEqual([]);
    expect(await readPackStates()).toEqual({});
  });

  it('downloads one pack after the other, once for presses in two tabs', async () => {
    startPackKeeper();
    await ask('download', ['places']);
    await ask('download', ['places']);
    expect(started.map(({ pack }) => pack)).toEqual(['places']);
    started[0]?.end();
    await settle();
    expect((await readPackStates()).places).toEqual({ status: 'ready', received: 100, shown: 'p1' });
    expect(await browser.alarms.getAll()).toEqual([]);
  });

  it('pauses the pack that waits too, and goes on with both', async () => {
    startPackKeeper();
    await ask('download');
    expect(await statuses()).toEqual({ places: 'loading', logos: 'loading' });
    await ask('pause');
    expect(started).toHaveLength(1);
    expect(started[0]?.signal.aborted).toBe(true);
    expect(await statuses()).toEqual({ places: 'paused', logos: 'paused' });
    await ask('download');
    started[1]?.end();
    await settle();
    expect(started.map(({ pack }) => pack)).toEqual(['places', 'places', 'logos']);
  });

  it('keeps the pictures that are shown and names the fault when an update fails', async () => {
    await browser.storage.local.set({ [PACK_STATES_KEY]: { places: { status: 'ready', received: 90, shown: 'p0' } } });
    startPackKeeper();
    await ask('download', ['places']);
    started[0]?.progress(40);
    await settle();
    started[0]?.end(new PackError('changed', 'other bytes'));
    await settle();
    expect((await readPackStates()).places).toEqual({ status: 'failed', fault: 'changed', received: 40, shown: 'p0' });
  });

  it('goes on by itself with what was loading when the worker ended, and leaves a pause alone', async () => {
    await browser.storage.local.set({
      [PACK_STATES_KEY]: {
        places: { status: 'paused', received: 10, shown: null },
        logos: { status: 'loading', received: 10, shown: null },
      },
    });
    startPackKeeper();
    await settle();
    expect(started.map(({ pack }) => pack)).toEqual(['logos']);
    expect(await browser.alarms.getAll()).toHaveLength(1);
  });

  it('removes a pack while it loads, and nothing brings it back', async () => {
    startPackKeeper();
    await ask('download');
    await ask('remove');
    expect(started).toHaveLength(1);
    expect(await readPackStates()).toEqual({});
    expect(vi.mocked(deletePack).mock.calls.map(([pack]) => pack)).toEqual(BOTH);
  });

  it('says that the browser deleted the pictures when a page asks for one', async () => {
    await browser.storage.local.set({ [PACK_STATES_KEY]: { places: { status: 'ready', received: 100, shown: 'p1' } } });
    startPackKeeper();
    vi.mocked(readPictures).mockResolvedValueOnce([new Uint8Array([104, 105]), null]);
    const request = { type: PICTURES_MESSAGE, pack: 'places', files: ['in.avif', 'xx.avif'] };
    expect(await browser.runtime.sendMessage(request)).toEqual([btoa('hi'), null]);
    vi.mocked(readPictures).mockResolvedValueOnce(null);
    expect(await browser.runtime.sendMessage(request)).toEqual([null, null]);
    expect((await readPackStates()).places).toEqual({ status: 'failed', fault: 'removed', received: 0, shown: null });
  });
});
