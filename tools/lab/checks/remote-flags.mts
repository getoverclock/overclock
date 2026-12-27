/**
 * Checks the remote flags of a real build in a real browser, with a flags server on this machine: the request goes out
 * once although the manifest has no permission for that host, it says nothing about the person, and the flag applies to
 * the next page that loads. `feature:problem-page` is the flag: the page then has no submit box of Overclock and no
 * error.
 *
 * pnpm exec tsx tools/lab/checks/remote-flags.mts <lab build>
 */
import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const PAGE = '/problemset/problem/2296/J';
const SUBMIT_BOX = '.oc-submit, .oc-submit-panel, [id^="oc-submit"]';
const [build] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const requests: { url: string; headers: IncomingHttpHeaders }[] = [];
let file = '{"v":1,"rules":[]}';
const server = createServer((request, response) => {
  requests.push({ url: request.url ?? '', headers: request.headers });
  response.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'application/json' }).end(file);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  flagsPort: (server.address() as AddressInfo).port,
});
const boxes = async (): Promise<{ boxes: number; pageErrors: string[] }> => {
  const { page, pageErrors } = await openLabPage(lab.context, PAGE, 'overclock-dark');
  const count = await page.locator(SUBMIT_BOX).count();
  await page.close();
  return { boxes: count, pageErrors };
};
try {
  const before = await boxes();
  assert.ok(before.boxes > 0, 'the page has no submit box without a flag, so the check could not see it go');
  assert.equal(requests.length, 1, 'one request for the install and the start together');
  const [{ url, headers }] = requests as [(typeof requests)[0]];
  assert.equal(url, '/flags.json');
  for (const name of ['cookie', 'referer', 'authorization']) assert.equal(headers[name], undefined, name);

  file = '{"v":1,"notice":"Submit is off for now.","rules":[{"off":["feature:problem-page"]}]}';
  const worker = lab.context.serviceWorkers()[0];
  assert.ok(worker, 'the service worker runs');
  // Three hours pass: the last request gets old and the alarm rings.
  await worker.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: {
        storage: { local: { get(key: string): Promise<Record<string, object>>; set(items: object): Promise<void> } };
        alarms: { create(name: string, info: { when: number }): Promise<void> };
      };
    };
    const { remoteFlags } = await chrome.storage.local.get('remoteFlags');
    await chrome.storage.local.set({ remoteFlags: { ...remoteFlags, askedAt: 1 } });
    await chrome.alarms.create('oc-remote-flags', { when: Date.now() });
  });
  for (let wait = 0; requests.length < 2 && wait < 100; wait++) await new Promise((done) => setTimeout(done, 100));
  assert.equal(requests.length, 2, 'the alarm asks again');
  await new Promise((done) => setTimeout(done, 500));

  const after = await boxes();
  assert.equal(after.boxes, 0, 'the switched off feature draws nothing');
  assert.deepEqual(after.pageErrors, []);
  assert.equal(requests.length, 2, 'page loads ask for nothing');
  console.log(JSON.stringify({ ok: true, build, before, after, sent: Object.keys(headers) }));
} finally {
  await lab.close();
  server.close();
  server.closeAllConnections();
}
