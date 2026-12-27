import type { CDPSession, Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';
import { resolvePagePath, selectLabPages } from './pages';
import { readFixtureIndex } from './paths';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** True when a URL the browser tried stays on this machine: loopback, or a scheme with no network. */
export function isLocalTarget(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return true;
  return LOOPBACK_HOSTS.has(parsed.hostname);
}

export interface OfflineCheckOptions {
  readonly launch: LaunchOptions;
  /** Lab page ids; the default is the problemset, whose page opens the site's live update WebSocket. */
  readonly pages?: readonly string[];
  readonly theme: string;
}

/** What happened to the requests of one target. */
export interface TargetStats {
  /** Requests and WebSocket handshakes the browser started. */
  tried: number;
  /** Requests that got a response, or WebSockets that got a handshake answer: the host was reached. */
  answered: number;
  /** Failures that prove the request never left: the name did not resolve, or the lab aborted it by URL. */
  stopped: number;
  /** Other failures, such as a refused connection, which means the name resolved. */
  otherFailures: string[];
}

/** Errors of a request that never reached a host. */
const STOPPED_ERRORS = /ERR_NAME_NOT_RESOLVED|ERR_BLOCKED_BY_CLIENT/;

/** The targets that are not loopback and that the browser reached or could have reached. */
export function reachedOutside(targets: Readonly<Record<string, TargetStats>>): string[] {
  return Object.entries(targets)
    .filter(([target, stats]) => !isLocalTarget(target) && (stats.answered > 0 || stats.otherFailures.length > 0))
    .map(([target]) => target);
}

export interface OfflineCheckResult {
  readonly ok: boolean;
  /** Every network target the browser tried, and what happened to the requests. */
  readonly targets: Record<string, TargetStats>;
  /** Outside targets that were reached. Empty when the lab stayed offline. */
  readonly reached: readonly string[];
  readonly pageErrors: readonly string[];
}

/**
 * Loads lab pages and records every network target the browser tried, from the page's DevTools Network events
 * (requests and WebSockets) and the context's request events (service worker included). Fails when an outside host
 * answered or a request to one failed in a way that shows its name resolved.
 */
export async function offlineCheck(options: OfflineCheckOptions): Promise<OfflineCheckResult> {
  const vars = readFixtureIndex().vars;
  const pages = selectLabPages(options.pages ?? ['problemset']).map((page) => resolvePagePath(page, vars));
  const targets: Record<string, TargetStats> = {};
  const statsOf = (url: string): TargetStats => {
    const target = targetOf(url);
    targets[target] ??= { tried: 0, answered: 0, stopped: 0, otherFailures: [] };
    return targets[target];
  };
  const failed = (url: string, error: string): void => {
    const stats = statsOf(url);
    if (STOPPED_ERRORS.test(error)) stats.stopped++;
    else stats.otherFailures.push(error);
  };
  const pageErrors: string[] = [];
  await ensureMirror();
  const lab = await launchLab(options.launch);
  lab.context.on('request', (request) => {
    statsOf(request.url()).tried++;
  });
  lab.context.on('response', (response) => {
    statsOf(response.url()).answered++;
  });
  lab.context.on('requestfailed', (request) => {
    failed(request.url(), request.failure()?.errorText ?? 'unknown');
  });
  const sessions: CDPSession[] = [];
  const watchNetwork = async (page: Page): Promise<void> => {
    const session = await lab.context.newCDPSession(page);
    sessions.push(session);
    const sockets = new Map<string, string>();
    session.on('Network.webSocketCreated', (event) => {
      sockets.set(event.requestId, event.url);
      statsOf(event.url).tried++;
    });
    session.on('Network.webSocketHandshakeResponseReceived', (event) => {
      statsOf(sockets.get(event.requestId) ?? 'ws://unknown').answered++;
    });
    session.on('Network.webSocketFrameError', (event) => {
      failed(sockets.get(event.requestId) ?? 'ws://unknown', event.errorMessage);
    });
    await session.send('Network.enable');
  };
  try {
    for (const path of pages) {
      const load = await openLabPage(lab.context, path, options.theme, watchNetwork);
      await load.page.waitForTimeout(2000);
      pageErrors.push(...load.pageErrors);
      await load.page.close();
    }
  } finally {
    for (const session of sessions) await session.detach().catch(() => undefined);
    await lab.close();
  }
  const reached = reachedOutside(targets);
  return { ok: reached.length === 0, targets, reached, pageErrors };
}

/** The scheme, host and port of a URL, or the scheme alone for local schemes such as `data:`. */
function targetOf(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host ? `${parsed.protocol}//${parsed.host}` : parsed.protocol;
  } catch {
    return url.slice(0, 80);
  }
}
