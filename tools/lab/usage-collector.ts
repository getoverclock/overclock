import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { BrowserPool } from './browser-pool';

interface Received {
  readonly path: string;
  readonly body: string;
  readonly headers: IncomingHttpHeaders;
}

export interface UsageCollector {
  readonly port: number;
  /** Every request so far, in order. */
  readonly received: readonly Received[];
}

/**
 * Takes a browser slot, then runs `run` with a collector for usage counts on a free port of this machine. In this order
 * a run that waits for its slot holds no port, and the port that the system picks is never one of another run. The
 * browsers of the run use the slot one after another.
 */
export function withUsageCollector<T>(pool: BrowserPool, run: (collector: UsageCollector) => Promise<T>): Promise<T> {
  return pool.withReserved(1, 1, async () => {
    const received: Received[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        received.push({ path: request.url ?? '', body, headers: request.headers });
        response.writeHead(204, { 'access-control-allow-origin': '*' }).end();
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject).listen(0, '127.0.0.1', resolve);
    });
    try {
      return await run({ port: (server.address() as AddressInfo).port, received });
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
}
