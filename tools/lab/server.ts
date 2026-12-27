import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { type FixtureIndex, LAB_DIR, labPort } from './paths';

const UPSTREAM = 'https://codeforces.com';
const CACHE_DIR = join(LAB_DIR, 'cache');
const LOG_FILE = join(LAB_DIR, 'server.log');
const API_SPACING_MS = 2200;
const MAX_PARALLEL_UPSTREAM = 2;
const ABSOLUTE_CODEFORCES_URL = /(?:https?:)?\/\/codeforces\.com\//g;
/** Header of the `/__lab-ping` answer: `offline`, or `live` when the mirror fetches missing pages from Codeforces. */
export const LAB_MIRROR_HEADER = 'x-oc-lab-mirror';
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

interface CachedMeta {
  readonly status: number;
  readonly contentType: string;
  readonly location?: string;
}

function log(line: string): void {
  appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
}

/**
 * Path plus a sorted query without the lab's own `oc-theme` and `oc-ds` parameters, so one fixture serves every
 * theme and design system.
 */
export function normalizeRequestPath(rawUrl: string): string {
  const url = new URL(rawUrl, UPSTREAM);
  url.searchParams.delete('oc-theme');
  url.searchParams.delete('oc-ds');
  url.searchParams.sort();
  const query = url.searchParams.toString();
  return url.pathname + (query ? `?${query}` : '');
}

function rewriteHtml(html: string): string {
  return html.replaceAll(ABSOLUTE_CODEFORCES_URL, '/');
}

/**
 * Finds the saved page of a request path. It reads `index.json` again whenever the file changed, so a mirror that runs
 * for hours serves the pages saved after its start.
 */
export function savedPages(dir: string): (path: string) => string | undefined {
  const indexFile = join(dir, 'index.json');
  let readAt = '';
  let files = new Map<string, string>();
  const refresh = (): void => {
    const { mtimeMs, size } = statSync(indexFile);
    const version = `${String(mtimeMs)} ${String(size)}`;
    if (version === readAt) return;
    const { pages } = JSON.parse(readFileSync(indexFile, 'utf8')) as FixtureIndex;
    files = new Map(Object.values(pages).map((page) => [normalizeRequestPath(page.path), join(dir, page.file)]));
    readAt = version;
  };
  refresh();
  return (path) => {
    try {
      refresh();
    } catch (error) {
      // Another command may be writing the index at this moment; the next request reads it again.
      log(`index not read ${String(error)}`);
    }
    const file = files.get(path);
    return file && existsSync(file) ? file : undefined;
  };
}

let apiQueue = Promise.resolve();
let lastApiCall = 0;
let activeUpstream = 0;
const upstreamWaiters: (() => void)[] = [];

async function throttled<T>(path: string, run: () => Promise<T>): Promise<T> {
  if (path.startsWith('/api/')) {
    const turn = apiQueue.then(async () => {
      const wait = lastApiCall + API_SPACING_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastApiCall = Date.now();
    });
    apiQueue = turn;
    await turn;
    return run();
  }
  if (activeUpstream >= MAX_PARALLEL_UPSTREAM) await new Promise<void>((resolve) => upstreamWaiters.push(resolve));
  activeUpstream++;
  try {
    return await run();
  } finally {
    activeUpstream--;
    upstreamWaiters.shift()?.();
  }
}

const inFlight = new Map<string, Promise<{ meta: CachedMeta; body: Buffer }>>();

async function fetchUpstream(path: string): Promise<{ meta: CachedMeta; body: Buffer }> {
  const key = createHash('sha1').update(path).digest('hex');
  const bodyFile = join(CACHE_DIR, `${key}.body`);
  const metaFile = join(CACHE_DIR, `${key}.json`);
  if (existsSync(metaFile) && existsSync(bodyFile)) {
    return { meta: JSON.parse(readFileSync(metaFile, 'utf8')) as CachedMeta, body: readFileSync(bodyFile) };
  }
  // The mirror asks Codeforces for a page it has not saved only when told to, so test runs send the site nothing.
  if (process.env.OC_LAB_LIVE !== '1') {
    log(`offline miss ${path}`);
    return {
      meta: { status: 404, contentType: 'text/plain; charset=utf-8' },
      body: Buffer.from('not saved in the lab'),
    };
  }
  const pending = inFlight.get(key);
  if (pending) return pending;
  const request = throttled(path, async () => {
    log(`miss ${path}`);
    const response = await fetch(UPSTREAM + path, {
      redirect: 'manual',
      credentials: 'omit',
      headers: { 'user-agent': USER_AGENT, accept: '*/*' },
    });
    const body = Buffer.from(await response.arrayBuffer());
    const location = response.headers.get('location') ?? undefined;
    const meta: CachedMeta = {
      status: response.status,
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      ...(location ? { location: location.replaceAll(ABSOLUTE_CODEFORCES_URL, '/') } : {}),
    };
    // Rate limits, bot checks and server errors are not saved, so the next request tries again.
    const keep = response.status < 500 && response.status !== 403 && response.status !== 429;
    if (keep) {
      writeFileSync(bodyFile, body);
      writeFileSync(metaFile, JSON.stringify({ path, ...meta }));
    } else {
      log(`upstream ${response.status} ${path}`);
    }
    return { meta, body };
  });
  inFlight.set(key, request);
  try {
    return await request;
  } finally {
    inFlight.delete(key);
  }
}

function send(res: ServerResponse, status: number, contentType: string, body: Buffer | string): void {
  res.writeHead(status, { 'content-type': contentType, 'cache-control': 'no-store' });
  res.end(body);
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  savedPage: ReturnType<typeof savedPages>,
): Promise<void> {
  if (req.method !== 'GET') {
    log(`refused ${String(req.method)} ${String(req.url)}`);
    send(res, 403, 'text/plain; charset=utf-8', 'the lab is read only');
    return;
  }
  const path = normalizeRequestPath(req.url ?? '/');
  if (path === '/__lab-ping') {
    res.setHeader(LAB_MIRROR_HEADER, process.env.OC_LAB_LIVE === '1' ? 'live' : 'offline');
    send(res, 200, 'text/html; charset=utf-8', '<!doctype html><title>lab</title>');
    return;
  }
  const fixture = savedPage(path);
  if (fixture) {
    // Codeforces' own scripts hash this cookie on every page and stop with an error when it is missing.
    res.setHeader('set-cookie', '39ce7=lab; Path=/');
    send(res, 200, 'text/html; charset=utf-8', rewriteHtml(readFileSync(fixture, 'utf8')));
    return;
  }
  try {
    const { meta, body } = await fetchUpstream(path);
    if (meta.location) {
      res.writeHead(meta.status, { location: meta.location, 'cache-control': 'no-store' });
      res.end();
      return;
    }
    const isHtml = meta.contentType.includes('text/html');
    send(res, meta.status, meta.contentType, isHtml ? rewriteHtml(body.toString('utf8')) : body);
  } catch (error) {
    log(`error ${path} ${String(error)}`);
    send(res, 502, 'text/plain; charset=utf-8', 'upstream error');
  }
}

/** Starts the read-only Codeforces mirror on 127.0.0.1. */
export function startMirror(port = labPort()): Promise<Server> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const savedPage = savedPages(join(LAB_DIR, 'fixtures'));
  const server = createServer((req, res) => {
    void handle(req, res, savedPage);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      log(`listening on ${port}`);
      resolve(server);
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  void startMirror().then(() => {
    console.log(JSON.stringify({ ok: true, url: `http://127.0.0.1:${labPort()}`, pid: process.pid }));
  });
}
