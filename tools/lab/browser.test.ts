// @vitest-environment node
import { createServer, get, type OutgoingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { BrowserContext } from 'playwright';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ensureMirror, launchLab, openLabPage, storeAddressPins, STORED_PINS } from './browser';

let fakeServer: Server | undefined;

/** Starts a server on a free loopback port that answers every request with `headers`, and points the lab at it. */
async function startFakeServerOnLabPort(headers: OutgoingHttpHeaders): Promise<void> {
  const server = createServer((_req, res) => {
    res.writeHead(200, headers);
    res.end('<!doctype html><title>fake</title>');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  fakeServer = server;
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  vi.stubEnv('OC_LAB_PORT', String((server.address() as AddressInfo).port));
  vi.stubGlobal('fetch', (url: string) => {
    if (!url.startsWith(`${origin}/`)) return Promise.reject(new Error(`only the fake server may be reached: ${url}`));
    return new Promise<Response>((resolve, reject) => {
      get(url, (res) => {
        res.resume();
        resolve(new Response(null, { status: res.statusCode, headers: res.headers as Record<string, string> }));
      }).on('error', reject);
    });
  });
}

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  const server = fakeServer;
  fakeServer = undefined;
  if (!server) return;
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

describe('ensureMirror', () => {
  it('accepts an offline lab mirror', async () => {
    vi.stubEnv('OC_LAB_LIVE', undefined);
    await startFakeServerOnLabPort({ 'x-oc-lab-mirror': 'offline' });
    await expect(ensureMirror()).resolves.toBeUndefined();
  });

  it('refuses a live mirror when this run did not ask for live fetches', async () => {
    vi.stubEnv('OC_LAB_LIVE', undefined);
    await startFakeServerOnLabPort({ 'x-oc-lab-mirror': 'live' });
    await expect(ensureMirror()).rejects.toThrow(/started with OC_LAB_LIVE=1/);
  });

  it('refuses another server that answers on the lab port', async () => {
    await startFakeServerOnLabPort({ 'content-type': 'text/html' });
    await expect(ensureMirror()).rejects.toThrow(/not as the lab mirror/);
  });
});

describe('launchLab', () => {
  it('asks for the mirror before it starts a browser, so no command depends on a mirror of another one', async () => {
    await startFakeServerOnLabPort({ 'content-type': 'text/html' });
    const options = {
      build: 'none',
      viewport: { width: 800, height: 600 },
      scale: 1,
      keepProfile: false,
      extension: false,
    };
    await expect(launchLab(options)).rejects.toThrow(/not as the lab mirror/);
  });
});

describe('storeAddressPins', () => {
  it('moves the pins out of the address, so a Codeforces script cannot read them as a selector', () => {
    const store = new Map<string, string>();
    const replaceState = vi.fn();
    vi.stubGlobal('location', { hash: '#oc-reading=narrow&oc-pc=quiet', pathname: '/blog/entry/1', search: '?a=1' });
    vi.stubGlobal('history', { state: null, replaceState });
    vi.stubGlobal('sessionStorage', { setItem: (key: string, value: string) => store.set(key, value) });
    storeAddressPins(STORED_PINS);
    expect(Object.fromEntries(store)).toEqual({ 'oc-dev-reading': 'narrow', 'oc-dev-oc-pc': 'quiet' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/blog/entry/1?a=1');
  });

  it.each(['#comment-7', '#oc-practice', '#oc-run=failed', ''])('leaves the hash %j in the address', (hash) => {
    const replaceState = vi.fn();
    vi.stubGlobal('location', { hash, pathname: '/', search: '' });
    vi.stubGlobal('history', { state: null, replaceState });
    storeAddressPins(STORED_PINS);
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe('openLabPage', () => {
  it.each([404, 502])('fails a page that the mirror answered with %i, and names it', async (status) => {
    const page = { on: () => page, goto: () => Promise.resolve({ status: () => status }) };
    const context = { newPage: () => Promise.resolve(page) } as unknown as BrowserContext;
    await expect(openLabPage(context, '/profile/nobody', 'classic')).rejects.toThrow(
      `the mirror answered ${String(status)} for /profile/nobody`,
    );
  });
});
