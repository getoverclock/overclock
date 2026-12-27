import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { labBrowserArgs, OFFLINE_HOST_RULES } from './browser';
import { isLocalTarget, reachedOutside } from './offline';
import { REPO_DIR } from './paths';

const TOOLS_DIR = join(REPO_DIR, 'tools');
const OFFLINE_LAUNCHER = 'tools/lab/browser.ts';
const BROWSER_START = /\b(?:chromium|firefox|webkit)\s*\.\s*(?:launch|connect)\w*\s*\(/g;

function toolFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : toolFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('lab offline rule', () => {
  it('gives every lab browser host rules that resolve nothing but loopback', () => {
    expect(OFFLINE_HOST_RULES).toBe('MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost');
    expect(labBrowserArgs(null)).toContain(`--host-resolver-rules=${OFFLINE_HOST_RULES}`);
    expect(labBrowserArgs('/build')).toContain(`--host-resolver-rules=${OFFLINE_HOST_RULES}`);
    expect(labBrowserArgs(null)).toContain('--no-proxy-server');
    expect(labBrowserArgs('/build')).toContain('--no-proxy-server');
    expect(labBrowserArgs('/build')).toContain('--load-extension=/build');
  });

  it('leads the usage counts to the port of one run and nothing else anywhere', () => {
    expect(labBrowserArgs('/build', undefined, 4200)).toContain(
      `--host-resolver-rules=MAP flags.localhost 127.0.0.1:4200, ${OFFLINE_HOST_RULES}`,
    );
    expect(labBrowserArgs('/build', 4100)).toContain(
      `--host-resolver-rules=MAP usage.localhost 127.0.0.1:4100, ${OFFLINE_HOST_RULES}`,
    );
  });

  it('counts only loopback and network-free schemes as local', () => {
    expect(isLocalTarget('http://127.0.0.1:8787/problemset')).toBe(true);
    expect(isLocalTarget('ws://localhost:8787/socket')).toBe(true);
    expect(isLocalTarget('chrome-extension://abc/skin/kit.css')).toBe(true);
    expect(isLocalTarget('data:image/png;base64,AAAA')).toBe(true);
    expect(isLocalTarget('ws://pubsub.codeforces.com/ws/abc')).toBe(false);
    expect(isLocalTarget('https://codeforces.com/api/user.info')).toBe(false);
    expect(isLocalTarget('https://www.google.com/calendar')).toBe(false);
    expect(isLocalTarget('not a url')).toBe(false);
  });
});

describe('reached outside hosts', () => {
  const stats = (answered: number, otherFailures: string[] = []) => ({ tried: 1, answered, stopped: 0, otherFailures });

  it('reports an outside host that answered or whose name resolved', () => {
    expect(
      reachedOutside({
        'http://127.0.0.1:8787': stats(40),
        'ws://pubsub.codeforces.com': stats(1),
        'https://userpic.codeforces.org': stats(0, ['net::ERR_CONNECTION_REFUSED']),
        'https://www.googletagmanager.com': { tried: 2, answered: 0, stopped: 2, otherFailures: [] },
      }),
    ).toEqual(['ws://pubsub.codeforces.com', 'https://userpic.codeforces.org']);
  });
});

describe('browser starts under tools/', () => {
  it('start Chromium only through the offline launch helpers in tools/lab/browser.ts', () => {
    const outside = toolFiles(TOOLS_DIR)
      .map((file) => relative(REPO_DIR, file))
      .filter((file) => file !== OFFLINE_LAUNCHER)
      .filter((file) => readFileSync(join(REPO_DIR, file), 'utf8').match(BROWSER_START) !== null);
    expect(outside).toEqual([]);
  });

  it('keep the two helpers as the only direct starts in tools/lab/browser.ts', () => {
    const source = readFileSync(join(REPO_DIR, OFFLINE_LAUNCHER), 'utf8');
    expect(source.match(BROWSER_START)).toEqual(
      ['launch(', 'launchPersistentContext('].map((call) => `chromium.${call}`),
    );
  });
});
