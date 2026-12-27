/**
 * Checks what My practice, the Grid and the contest line say while Codeforces refuses `contest.standings` (D269).
 * A made up account took part in the second of two parallel rounds, in a public gym and in a private one. No request
 * may go to `contest.standings`; the round must show the problems of its newest submissions without a total, the
 * public gym its name; the page of the round must complete the list; a gym of unknown length must show the time left
 * and no percent. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/contest-lists.mts <lab build> [folder for pictures] [theme]
 */
import { join } from 'node:path';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const [build, out, theme = 'overclock-dark'] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const REFUSED = {
  status: 400,
  contentType: 'application/json',
  body: JSON.stringify({
    status: 'FAILED',
    comment:
      'contestId: Non-gym contest standings for non-admin users are available only via anonymous GET requests with no extra parameters: https://codeforces.com/api/contest.standings?contestId=<id>',
  }),
};
const ROUND = 2294;
const HALF = 2280;
const PUBLIC_GYM = 106_905;
const PRIVATE_GYM = 555_001;
const now = Math.floor(Date.now() / 1000);

const problem = (contestId: number, index: string): object => ({
  contestId,
  index,
  name: `Problem ${index}`,
  type: 'PROGRAMMING',
  tags: ['greedy'],
});
let nextId = 1;
const sent = (contestId: number, index: string, startedAgo: number, verdict = 'OK'): object => ({
  id: nextId++,
  contestId,
  creationTimeSeconds: now - startedAgo + 1200,
  relativeTimeSeconds: 1200,
  problem: problem(contestId, index),
  author: { contestId, members: [{ handle: 'me' }], participantType: 'VIRTUAL', ghost: false },
  programmingLanguage: 'C++20 (GCC 13-64)',
  verdict,
  testset: 'TESTS',
  passedTestCount: 5,
  timeConsumedMillis: 0,
  memoryConsumedBytes: 0,
});
const DAY = 86_400;
const submissions = [
  sent(HALF, 'A', DAY),
  sent(HALF, 'B', DAY),
  sent(HALF, 'C', DAY, 'WRONG_ANSWER'),
  sent(PUBLIC_GYM, 'A', 2 * DAY),
  sent(PRIVATE_GYM, 'A', 3 * DAY),
];
const gym = { id: PUBLIC_GYM, name: 'Winter Camp, Day 2', type: 'ICPC', phase: 'FINISHED', durationSeconds: 18_000 };

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1280, height: 800 }, scale: 2, keepProfile: false });
const fails: string[] = [];
const expect = (what: string, ok: boolean): void => {
  if (!ok) fails.push(what);
};
const asked: string[] = [];
let gymsRefused = false;
try {
  await lab.context.addInitScript('globalThis.__name = (f) => f');
  await lab.context.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    const method = url.pathname.replace('/api/', '');
    asked.push(method + url.search);
    const ok = (result: unknown): Promise<void> =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'OK', result }) });
    if (method === 'contest.standings') return route.fulfill(REFUSED);
    if (method === 'user.status') return ok(submissions);
    if (method === 'contest.status') {
      const id = Number(url.searchParams.get('contestId'));
      return ok([...'FEDCBA'].map((index) => ({ ...sent(id, index, DAY) })));
    }
    if (method === 'contest.list' && url.searchParams.get('gym') === 'true')
      return gymsRefused ? route.fulfill(REFUSED) : ok([gym]);
    return route.fallback();
  });
  const picture = async (name: string): Promise<void> => {
    if (out) await page.screenshot({ path: join(out, `${name}.png`) });
  };

  const { page } = await openLabPage(lab.context, '/problemset#oc-practice', theme);
  const row = page.locator('.oc-practice__row[data-row="run"]').first();
  await row.waitFor();
  await page.waitForTimeout(25_000);
  await picture('practice');
  const log = (await page.locator('.oc-practice').first().innerText()).replace(/\s+/g, ' ');
  const marks = await row.locator('.oc-mark').count();
  console.log(JSON.stringify({ marks, log: log.slice(0, 600) }));
  expect(`My practice shows 6 problems of the round, not ${String(marks)}`, marks === 6);
  expect('My practice names the public gym', log.includes('Winter Camp'));
  expect('My practice gives the round no total', !/\d\/6/.test(await row.innerText()));

  await page.goto(new URL(`/contests#oc-contests=grid`, page.url()).href);
  await page.locator('.oc-contest-grid__row').first().waitFor();
  const half = page.locator(`.oc-contest-grid__row[data-contest="${String(HALF)}"]`);
  if (await half.count()) await half.scrollIntoViewIfNeeded();
  await page.waitForTimeout(20_000);
  await picture('grid');

  // The page of a contest completes its list without a request.
  await page.goto(new URL(`/contest/${String(ROUND)}`, page.url()).href);
  await page.waitForTimeout(3000);
  const worker = lab.context.serviceWorkers()[0] ?? (await lab.context.waitForEvent('serviceworker'));
  const stored = JSON.stringify(
    await worker.evaluate(`chrome.storage.local.get('cache:contestList:${String(ROUND)}')`),
  );
  console.log(stored.slice(0, 300));
  expect('the page of a round completes its list', stored.includes('"isWhole":true'));

  gymsRefused = true;
  await lab.context.route(`**/gym/${String(PUBLIC_GYM)}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /<span class="contest-state-regular">Practice<\/span>/,
      `<span class="contest-state-regular countdown before-contest-${String(PUBLIC_GYM)}-finish">01:12:40</span>`,
    );
    await route.fulfill({ response, body });
  });
  for (const known of [true, false]) {
    if (!known)
      await page.evaluate(
        () =>
          new Promise<void>((done) => {
            // The tab remembers the length of a contest that it has shown
            sessionStorage.clear();
            addEventListener('message', ({ data }: MessageEvent<{ type?: string } | null>) => {
              if (data?.type === 'oc-dev-import-ok') done();
            });
            postMessage({ type: 'oc-dev-import', local: { 'cache:gyms': null } }, '*');
          }),
      );
    await page.goto(new URL(`/gym/${String(PUBLIC_GYM)}`, page.url()).href);
    const line = page.locator('.oc-contest-line');
    await line.waitFor({ timeout: 15_000 }).catch(() => undefined);
    await page.mouse.move(640, 2);
    await page.waitForTimeout(600);
    const label = (await line.count()) ? await page.locator('.oc-contest-line__label').innerText() : 'no line';
    console.log(JSON.stringify({ lengthKnown: known, label }));
    expect(
      `the line of a gym (length known: ${String(known)}) says "${label}"`,
      /left/.test(label) && /gone/.test(label) === known,
    );
    await picture(known ? 'line-length-known' : 'line-length-unknown');
  }
} finally {
  await lab.close();
}
const refusedCalls = asked.filter((call) => call.startsWith('contest.standings'));
expect(`${String(refusedCalls.length)} calls of contest.standings`, refusedCalls.length === 0);
console.log(JSON.stringify({ asked: asked.filter((call) => /^contest/.test(call)), fails }));
if (fails.length) process.exitCode = 1;
