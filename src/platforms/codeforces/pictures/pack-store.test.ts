// @vitest-environment node
import { makePack } from '../../../../tools/build/picture-packs';
import { deletePack, downloadPack, PackError, readPictures, savePackagedPack } from './pack-store';

/** The parts of Cache Storage that the store uses, over a map. */
class CacheForTests {
  readonly entries = new Map<string, ArrayBuffer>();
  /** Bytes that still fit; a write past it fails as on a full disk. */
  static room = Infinity;

  async put(key: string, response: Response): Promise<void> {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > CacheForTests.room) throw new DOMException('no room', 'QuotaExceededError');
    CacheForTests.room -= bytes.byteLength;
    this.entries.set(key, bytes);
  }
  match(key: string): Promise<Response | undefined> {
    const bytes = this.entries.get(key);
    return Promise.resolve(bytes && new Response(bytes.slice(0)));
  }
  keys(): Promise<{ url: string }[]> {
    return Promise.resolve([...this.entries.keys()].map((url) => ({ url })));
  }
}
let stores = new Map<string, CacheForTests>();

const PICTURES: Record<string, string> = Object.fromEntries(
  Array.from({ length: 40 }, (_, at) => [`p${String(at)}.avif`, `picture ${String(at)} `.repeat(50)]),
);
const packOf = (pictures: Record<string, string>) =>
  makePack('places', Object.keys(pictures).sort(), (name) => Buffer.from(pictures[name] ?? ''));

const SERVER = 'https://pictures.test';
let requests: string[] = [];
/** Answers in place of the server for one address, or undefined for its real answer. */
let fault: (path: string) => Response | undefined = () => undefined;

function serve(...packs: ReturnType<typeof packOf>[]): void {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const { facts, manifestText, parts } of packs) {
    files.set(`/places/${facts.version}/manifest.json`, new TextEncoder().encode(manifestText));
    for (const [path, contents] of parts) files.set(`/places/${path}`, new Uint8Array(contents));
  }
  vi.stubGlobal('fetch', (address: string, init: RequestInit) => {
    const path = address.slice(SERVER.length);
    requests.push(path);
    if (init.signal?.aborted) return Promise.reject(init.signal.reason as Error);
    const answer = fault(path);
    const contents = files.get(path);
    return Promise.resolve(answer ?? new Response(contents ?? null, { status: contents ? 200 : 404 }));
  });
}

const load = (pack: ReturnType<typeof packOf>, signal = new AbortController().signal, onProgress = () => undefined) =>
  downloadPack('places', pack.facts, SERVER, signal, onProgress);
const faultOf = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => null,
    (error: unknown) => (error instanceof PackError ? error.fault : error),
  );
const partRequests = (): string[] => requests.filter((path) => path.endsWith('.bin'));
const cutBody = (): Response =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(10));
        setTimeout(() => {
          controller.error(new TypeError('network error'));
        });
      },
    }),
  );

beforeEach(() => {
  stores = new Map();
  requests = [];
  fault = () => undefined;
  CacheForTests.room = Infinity;
  vi.stubGlobal('caches', {
    open: (name: string) => {
      const store = stores.get(name) ?? new CacheForTests();
      stores.set(name, store);
      return Promise.resolve(store);
    },
    has: (name: string) => Promise.resolve(stores.has(name)),
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
  });
  // The waits between two tries pass at once.
  vi.stubGlobal('setTimeout', (run: () => void, wait = 0) => {
    if (wait < 10_000) queueMicrotask(run);
    return 0;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('downloadPack', () => {
  const pack = packOf(PICTURES);

  it('stores every picture as it is in the repository, and tells the progress up to the end', async () => {
    serve(pack);
    const told: number[] = [];
    await downloadPack('places', pack.facts, SERVER, new AbortController().signal, (received) => told.push(received));
    const [first, unknown] = (await readPictures('places', pack.facts.version, ['p7.avif', 'zz.avif'])) ?? [];
    expect(new TextDecoder().decode(first ?? new Uint8Array())).toBe(PICTURES['p7.avif']);
    expect(unknown).toBeNull();
    expect(told.at(-1)).toBe(pack.facts.bytes);
    expect(told).toEqual([...told].sort((a, b) => a - b));
  });

  it('goes on after a cut connection without the parts that are here', async () => {
    serve(pack);
    const [, , third] = pack.manifest.parts;
    fault = (path) => (path.endsWith(third?.path ?? '') ? cutBody() : undefined);
    expect(await faultOf(load(pack))).toBe('offline');
    expect(partRequests()).toHaveLength(2 + 3);
    fault = () => undefined;
    requests = [];
    await load(pack);
    expect(requests).toEqual(pack.manifest.parts.slice(2).map(({ path }) => `/places/${path}`));
  });

  it('keeps nothing of a part with one wrong byte, and does not ask for it again and again', async () => {
    serve(pack);
    const [first] = pack.manifest.parts;
    const wrong = new Uint8Array(pack.parts.get(first?.path ?? '') ?? []);
    wrong[wrong.length - 1] = 0;
    fault = (path) => (path.endsWith(first?.path ?? '') ? new Response(wrong) : undefined);
    expect(await faultOf(load(pack))).toBe('changed');
    expect(partRequests()).toHaveLength(1);
    const names = first?.files.map(({ name }) => name) ?? [];
    expect(await readPictures('places', pack.facts.version, names)).toEqual(names.map(() => null));
  });

  it('refuses a list that is not the reviewed one, and a part that is too long', async () => {
    const other = packOf({ 'evil.avif': 'x' });
    serve(pack);
    fault = (path) => (path.endsWith('manifest.json') ? new Response(other.manifestText) : undefined);
    expect(await faultOf(load(pack))).toBe('changed');
    fault = (path) => (path.endsWith('.bin') ? new Response(new Uint8Array(1_000_000)) : undefined);
    expect(await faultOf(load(pack))).toBe('changed');
  });

  it('takes nothing but pictures, also when the list itself is right', async () => {
    const script = packOf({ 'code.js': 'alert(1)' });
    serve(script);
    expect(await faultOf(load(script))).toBe('changed');
    expect(partRequests()).toEqual([]);
  });

  it('says that the server fails after three tries', async () => {
    serve(pack);
    fault = () => new Response(null, { status: 503 });
    expect(await faultOf(load(pack))).toBe('server');
    expect(requests).toHaveLength(3);
  });

  it('says that the disk is full, keeps what fits and goes on later', async () => {
    serve(pack);
    CacheForTests.room = pack.manifestText.length + pack.facts.bytes / 2;
    expect(await faultOf(load(pack))).toBe('full');
    CacheForTests.room = Infinity;
    await load(pack);
    expect(await readPictures('places', pack.facts.version, ['p3.avif'])).not.toEqual([null]);
  });

  it('stops at a pause', async () => {
    serve(pack);
    const control = new AbortController();
    fault = (path) => {
      if (path.endsWith('.bin')) control.abort(new Error('paused'));
      return undefined;
    };
    expect(await faultOf(load(pack, control.signal))).toEqual(new Error('paused'));
    expect(partRequests()).toHaveLength(1);
  });

  it('loads only the parts with a changed picture for a new version, then deletes the old one', async () => {
    const next = packOf({ ...PICTURES, 'p7.avif': 'a better photo' });
    serve(pack, next);
    await load(pack);
    requests = [];
    await load(next);
    expect(partRequests()).toHaveLength(1);
    expect([...stores.keys()]).toEqual([`oc-pictures-places-${next.facts.version}`]);
  });

  it('finds the pictures that a version with them in its package saved, and asks for nothing', async () => {
    vi.stubGlobal('fetch', (path: string) =>
      Promise.resolve(new Response(PICTURES[path.replace('/places/', '')] ?? null)),
    );
    await savePackagedPack(pack.manifest, pack.facts.version, '/places/');
    serve(pack);
    await load(pack);
    expect(requests).toEqual([]);
  });
});

describe('readPictures', () => {
  it('says when the browser deleted the pack, and does not make it anew', async () => {
    expect(await readPictures('places', 'gone', ['p1.avif'])).toBeNull();
    expect(stores.size).toBe(0);
  });

  it('is empty after deletePack', async () => {
    const pack = packOf(PICTURES);
    serve(pack);
    await load(pack);
    await deletePack('places');
    expect(stores.size).toBe(0);
  });
});
