import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { type BuiltPack, PACK_IDS, packOfCheckout } from '../build/picture-packs';

/** What the server does wrong, for the checks of a download. Each one can change while the server runs. */
export interface ServerFaults {
  /** Bytes a second of one answer; 0 sends at once. */
  speed: number;
  /** Ends the connection in the middle of the next this many parts. */
  cuts: number;
  /** Changes one byte in every part. */
  changes: boolean;
  /** Answers 503 to everything. */
  down: boolean;
}

export interface PicturesServer {
  readonly port: number;
  readonly faults: ServerFaults;
  /** Every request so far, in order. */
  readonly requests: { readonly path: string; readonly headers: Readonly<Record<string, unknown>> }[];
  close(): void;
}

const PIECE = 16_384;

/**
 * Plays the server of the picture packs on a free port of this machine, with the packs of the store and of
 * the full build, and the headers that Cloudflare Pages sends. A lab browser finds it as LAB_PICTURES_HOST (`picturesPort`).
 */
export async function startPicturesServer(
  packs: readonly BuiltPack[] = PACK_IDS.flatMap((pack) => [packOfCheckout(pack, true), packOfCheckout(pack, false)]),
): Promise<PicturesServer> {
  const files = new Map<string, Buffer>();
  for (const { facts, manifest, manifestText, parts } of packs) {
    files.set(`/${manifest.pack}/${facts.version}/manifest.json`, Buffer.from(manifestText));
    for (const [path, contents] of parts) files.set(`/${manifest.pack}/${path}`, contents);
  }
  const faults: ServerFaults = { speed: 0, cuts: 0, changes: false, down: false };
  const requests: PicturesServer['requests'] = [];
  const server = createServer((request, response) => {
    const path = request.url ?? '';
    requests.push({ path, headers: request.headers });
    const contents = files.get(path);
    const headers = { 'access-control-allow-origin': '*' };
    if (faults.down || !contents) {
      response.writeHead(faults.down ? 503 : 404, headers).end();
      return;
    }
    const isPart = path.endsWith('.bin');
    const sent = Buffer.from(contents);
    if (isPart && faults.changes) sent[sent.length >> 1] = (sent[sent.length >> 1] ?? 0) ^ 1;
    const isCut = isPart && faults.cuts > 0;
    if (isCut) faults.cuts--;
    const end = isCut ? sent.length >> 1 : sent.length;
    response.writeHead(200, { ...headers, 'content-length': String(sent.length) });
    let at = 0;
    const send = (): void => {
      if (response.destroyed) return;
      const next = Math.min(end, at + (faults.speed > 0 ? PIECE : end));
      response.write(sent.subarray(at, next));
      at = next;
      if (at < end) setTimeout(send, (PIECE / faults.speed) * 1000);
      else if (isCut) setTimeout(() => response.destroy(), 50);
      else response.end();
    };
    send();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  return {
    port: (server.address() as AddressInfo).port,
    faults,
    requests,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
