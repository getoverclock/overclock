import {
  type PackFacts,
  type PackFault,
  type PackFile,
  type PackId,
  type PackManifest,
  type PackPart,
} from './picture-packs';

/**
 * The picture packs in the Cache Storage of the extension, and their download. Only the service worker runs it: one
 * cache a version, one entry a picture. `unlimitedStorage`, which Overclock had before, keeps the browser from
 * clearing it.
 */
const CACHE_PREFIX = 'oc-pictures-';
/** Cache Storage takes only http addresses as keys. This one leads nowhere, and nothing asks for it. */
const KEY_ORIGIN = 'https://pictures.invalid/';
const MANIFEST = 'manifest.json';
const MAX_MANIFEST_BYTES = 1_000_000;
/** A connection that brings nothing for this long counts as lost. Chrome ends a worker whose request hangs for 30 s. */
const SILENCE_LIMIT_MS = 20_000;
const TRIES = 3;
const FIRST_WAIT_MS = 1000;

const MIME_TYPES: Readonly<Record<string, string>> = { avif: 'image/avif', webp: 'image/webp' };
/** A pack holds these two kinds of picture and nothing that could run, whatever its manifest says. */
const PICTURE_NAME = /^[\w-]+\.(avif|webp)$/u;

export class PackError extends Error {
  constructor(
    readonly fault: PackFault,
    message: string,
  ) {
    super(message);
  }
}

const cacheName = (pack: PackId, version: string): string => `${CACHE_PREFIX}${pack}-${version}`;
const keyOf = (name: string): string => `${KEY_ORIGIN}${name}`;

export async function sha256(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** A full disk is the one failure of a write that the person can do something about. */
async function put(cache: Cache, name: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<void> {
  try {
    await cache.put(keyOf(name), new Response(bytes, { headers: { 'content-type': type } }));
  } catch (error) {
    throw new PackError('full', `storing ${name} failed: ${String(error)}`);
  }
}

function lostConnection(error: unknown, signal: AbortSignal): unknown {
  return signal.aborted || error instanceof PackError ? error : new PackError('offline', String(error));
}

/** Reads an address to its end, never more than `limit` bytes, and tells how much has come. */
async function read(
  address: string,
  limit: number,
  signal: AbortSignal,
  onBytes: (received: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const silence = new AbortController();
  let timer = setTimeout(() => {
    silence.abort();
  }, SILENCE_LIMIT_MS);
  try {
    const answer = await fetch(address, {
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.any([signal, silence.signal]),
    });
    if (!answer.ok || !answer.body) throw new PackError('server', `${address} answered ${String(answer.status)}`);
    const bytes = new Uint8Array(limit);
    const reader = answer.body.getReader();
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return bytes.slice(0, received);
      if (received + value.byteLength > limit) {
        await reader.cancel();
        throw new PackError('changed', `${address} is longer than ${String(limit)} bytes`);
      }
      bytes.set(value, received);
      received += value.byteLength;
      clearTimeout(timer);
      timer = setTimeout(() => {
        silence.abort();
      }, SILENCE_LIMIT_MS);
      onBytes(received);
    }
  } catch (error) {
    throw lostConnection(error, signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Tries again after a lost connection or a failing server; a changed file or a full disk stays what it is. */
async function readPatiently(
  address: string,
  limit: number,
  signal: AbortSignal,
  onBytes: (received: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  for (let tried = 1; ; tried++) {
    try {
      return await read(address, limit, signal, onBytes);
    } catch (error) {
      const isPassing = error instanceof PackError && (error.fault === 'offline' || error.fault === 'server');
      if (!isPassing || tried === TRIES) throw error;
      onBytes(0);
      await new Promise((resolve) => setTimeout(resolve, FIRST_WAIT_MS * 3 ** (tried - 1)));
      signal.throwIfAborted();
    }
  }
}

function parseManifest(bytes: Uint8Array<ArrayBuffer>): PackManifest {
  const manifest = JSON.parse(new TextDecoder().decode(bytes)) as PackManifest;
  for (const { name } of filesOf(manifest)) {
    if (!PICTURE_NAME.test(name)) throw new PackError('changed', `${name} is no picture`);
  }
  return manifest;
}

const filesOf = ({ parts }: PackManifest): readonly PackFile[] => parts.flatMap(({ files }) => files);
const bytesOf = (files: readonly PackFile[]): number => files.reduce((sum, { bytes }) => sum + bytes, 0);
const typeOf = (name: string): string => MIME_TYPES[name.slice(name.lastIndexOf('.') + 1)] ?? '';

/** The manifest of `facts`, from the cache or the server, after its check. */
async function readManifest(
  pack: PackId,
  { version, manifestSha256 }: PackFacts,
  cache: Cache,
  address: string,
  signal: AbortSignal,
): Promise<PackManifest> {
  const stored = await cache.match(keyOf(MANIFEST));
  if (stored) return parseManifest(new Uint8Array(await stored.arrayBuffer()));
  const from = `${address}/${pack}/${version}/${MANIFEST}`;
  const bytes = await readPatiently(from, MAX_MANIFEST_BYTES, signal, () => undefined);
  if ((await sha256(bytes)) !== manifestSha256) throw new PackError('changed', `${from} is not the reviewed list`);
  const manifest = parseManifest(bytes);
  await put(cache, MANIFEST, bytes, 'application/json');
  return manifest;
}

async function storedNames(cache: Cache): Promise<Set<string>> {
  return new Set((await cache.keys()).map(({ url }) => url.slice(KEY_ORIGIN.length)));
}

/** Takes the pictures that did not change out of the other stored versions, so an update loads only what is new. */
async function takeFromOtherVersions(pack: PackId, target: string, wanted: PackManifest, cache: Cache): Promise<void> {
  const have = await storedNames(cache);
  for (const other of await caches.keys()) {
    if (!other.startsWith(cacheName(pack, '')) || other === target) continue;
    const from = await caches.open(other);
    const list = await from.match(keyOf(MANIFEST));
    if (!list) continue;
    const known = new Map(filesOf((await list.json()) as PackManifest).map(({ name, sha256: hash }) => [name, hash]));
    for (const { name, sha256: hash } of filesOf(wanted)) {
      if (have.has(name) || known.get(name) !== hash) continue;
      const picture = await from.match(keyOf(name));
      if (!picture) continue;
      await put(cache, name, new Uint8Array(await picture.arrayBuffer()), typeOf(name));
      have.add(name);
    }
  }
}

/** Checks every file of a part before it stores the first one. */
async function storePart(part: PackPart, bytes: Uint8Array<ArrayBuffer>, cache: Cache): Promise<void> {
  const files: (readonly [name: string, picture: Uint8Array<ArrayBuffer>])[] = [];
  let at = 0;
  for (const { name, bytes: size, sha256: hash } of part.files) {
    const picture = bytes.slice(at, (at += size));
    if ((await sha256(picture)) !== hash)
      throw new PackError('changed', `${name} in ${part.path} is not the reviewed one`);
    files.push([name, picture]);
  }
  for (const [name, picture] of files) await put(cache, name, picture, typeOf(name));
}

/**
 * Downloads what is missing of a pack and ends when all of it is stored. A part that is stored is never asked for
 * again, so a lost connection, a pause or an ended worker costs at most one part. Rejects with a {@link PackError}, or
 * with the reason of `signal`.
 */
export async function downloadPack(
  pack: PackId,
  facts: PackFacts,
  address: string,
  signal: AbortSignal,
  onProgress: (received: number) => void,
): Promise<void> {
  const target = cacheName(pack, facts.version);
  const cache = await caches.open(target);
  const manifest = await readManifest(pack, facts, cache, address, signal);
  await takeFromOtherVersions(pack, target, manifest, cache);
  const have = await storedNames(cache);
  let stored = bytesOf(filesOf(manifest).filter(({ name }) => have.has(name)));
  onProgress(stored);
  for (const part of manifest.parts) {
    if (part.files.every(({ name }) => have.has(name))) continue;
    const news = bytesOf(part.files.filter(({ name }) => !have.has(name)));
    const size = bytesOf(part.files);
    const bytes = await readPatiently(`${address}/${pack}/${part.path}`, size, signal, (received) => {
      onProgress(stored + Math.round((received / size) * news));
    });
    await storePart(part, bytes, cache);
    signal.throwIfAborted();
    stored += news;
    onProgress(stored);
  }
  await deletePack(pack, facts.version);
}

/** Stores the pictures of the package under the version that the next build without them asks for. */
export async function savePackagedPack(manifest: PackManifest, version: string, folder: string): Promise<void> {
  const cache = await caches.open(cacheName(manifest.pack, version));
  const have = await storedNames(cache);
  for (const { name } of filesOf(manifest)) {
    if (have.has(name)) continue;
    const picture = await (await fetch(`${folder}${name}`)).arrayBuffer();
    await put(cache, name, new Uint8Array(picture), typeOf(name));
  }
  await put(cache, MANIFEST, new TextEncoder().encode(JSON.stringify(manifest)), 'application/json');
  await deletePack(manifest.pack, version);
}

/** Deletes every stored version of a pack, or every one but `except`. */
export async function deletePack(pack: PackId, except: string | null = null): Promise<void> {
  const names = (await caches.keys()).filter((name) => name.startsWith(cacheName(pack, '')));
  await Promise.all(
    names.filter((name) => except === null || name !== cacheName(pack, except)).map((name) => caches.delete(name)),
  );
}

/** The stored pictures, null for one that this version does not have; null for all when the browser removed the pack. */
export async function readPictures(
  pack: PackId,
  version: string,
  names: readonly string[],
): Promise<(Uint8Array<ArrayBuffer> | null)[] | null> {
  // `open` would make the cache that is gone anew.
  if (!(await caches.has(cacheName(pack, version)))) return null;
  const cache = await caches.open(cacheName(pack, version));
  return Promise.all(
    names.map(async (name) => {
      const picture = await cache.match(keyOf(name));
      return picture ? new Uint8Array(await picture.arrayBuffer()) : null;
    }),
  );
}
