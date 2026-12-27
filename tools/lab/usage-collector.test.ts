// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserPool } from './browser-pool';
import { type UsageCollector, withUsageCollector } from './usage-collector';

let locks = '';

/** The pool of one more command that shares `slots` browsers with the others. */
const commandPool = (slots: number): BrowserPool =>
  new BrowserPool({ locks, slots, holdMs: 60_000, patienceMs: 60_000, report: () => undefined });

const send = (port: number, body: string): Promise<number | undefined> =>
  new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path: '/v1/ping', method: 'POST' }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on('error', reject)
      .end(body);
  });

/** Starts a run that lasts until `end` is called. */
function startRun(pool: BrowserPool) {
  let end = (): void => undefined;
  let began: (collector: UsageCollector) => void = () => undefined;
  const collector = new Promise<UsageCollector>((resolve) => (began = resolve));
  const done = withUsageCollector(pool, (own) => {
    began(own);
    return new Promise<void>((resolve) => (end = resolve));
  });
  return {
    collector,
    done,
    end: () => {
      end();
    },
  };
}

beforeEach(() => {
  locks = mkdtempSync(join(tmpdir(), 'oc-usage-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(locks, { recursive: true, force: true });
});

describe('the collector of a usage run', () => {
  it('gives two runs at once a port each, and each gets only its own reports', async () => {
    const runs = [startRun(commandPool(2)), startRun(commandPool(2))] as const;
    const [first, second] = await Promise.all([runs[0].collector, runs[1].collector]);
    expect(first.port).not.toBe(second.port);
    expect(await send(first.port, 'one')).toBe(204);
    expect(await send(second.port, 'two')).toBe(204);
    expect(first.received.map(({ body }) => body)).toEqual(['one']);
    expect(second.received.map(({ body }) => body)).toEqual(['two']);
    for (const run of runs) run.end();
    await Promise.all(runs.map(({ done }) => done));
  });

  it('holds no port while it waits for a browser slot, and none after its end', async () => {
    const listen = vi.spyOn(Server.prototype, 'listen');
    const first = startRun(commandPool(1));
    const { port } = await first.collector;
    const second = startRun(commandPool(1));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(listen).toHaveBeenCalledTimes(1);
    first.end();
    await first.done;
    await expect(send(port, 'late')).rejects.toThrow('ECONNREFUSED');
    await second.collector;
    expect(listen).toHaveBeenCalledTimes(2);
    second.end();
    await second.done;
  });

  it('gives the port and the slot back when the run fails', async () => {
    let port = 0;
    const failed = withUsageCollector(commandPool(1), (collector) => {
      port = collector.port;
      return Promise.reject(new Error('stop'));
    });
    await expect(failed).rejects.toThrow('stop');
    await expect(send(port, 'late')).rejects.toThrow('ECONNREFUSED');
    const next = startRun(commandPool(1));
    await next.collector;
    next.end();
    await next.done;
  });
});
