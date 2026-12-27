/**
 * Checks My practice and the contest line on a phone (390 px) with a CPU 6 times slower (D269). The names of gyms and
 * the problems of a round are held back until the rows stand, then they come: no row may move or change its height,
 * nothing may stand past the right edge, and the words of the contest line must fit the window, also with the longest
 * words about the rank. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/contest-lists-phone.mts <lab build> [folder for pictures]
 */
import { join } from 'node:path';

import type { Page, Route } from 'playwright';

import { saveSettings } from '../bar-style';
import { ensureMirror, launchLab, openLabPage } from '../browser';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const WIDTH = 390;
const CPU_RATE = 6;
const HALF = 2280;
const GYM = 106_905;
const DAY = 86_400;
const now = Math.floor(Date.now() / 1000);
let nextId = 1;
const sent = (contestId: number, index: string, startedAgo: number, verdict = 'OK'): object => ({
  id: nextId++,
  contestId,
  creationTimeSeconds: now - startedAgo + 1200,
  relativeTimeSeconds: 1200,
  problem: { contestId, index, name: `Problem ${index}`, type: 'PROGRAMMING', tags: ['greedy'] },
  author: { contestId, members: [{ handle: 'me' }], participantType: 'VIRTUAL', ghost: false },
  programmingLanguage: 'C++20 (GCC 13-64)',
  verdict,
  testset: 'TESTS',
  passedTestCount: 5,
  timeConsumedMillis: 0,
  memoryConsumedBytes: 0,
});
const submissions = [sent(HALF, 'A', DAY), sent(HALF, 'C', DAY, 'WRONG_ANSWER'), sent(GYM, 'A', 2 * DAY)];
const gym = {
  id: GYM,
  name: '2026-2027 Winter Petrozavodsk Camp, Day 2: a very long name of a gym that needs more than one line',
  type: 'ICPC',
  phase: 'FINISHED',
  durationSeconds: 18_000,
};

const fails: string[] = [];
const expect = (what: string, ok: boolean): void => {
  if (!ok) fails.push(what);
};

/** The boxes of the rows and of all days, and how far the page stands past its right edge. */
const layout = (page: Page) =>
  page.evaluate(() => ({
    boxes: [...document.querySelectorAll('.oc-practice__row, .oc-practice__day')].map((node) => {
      const { left, top, width, height } = node.getBoundingClientRect();
      return [left, top + scrollY, width, height].map(Math.round).join(' ');
    }),
    past: document.documentElement.scrollWidth - innerWidth,
  }));

/** Leaves a gym of which nothing says how long it is, as a private one. */
const forgetGyms = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        addEventListener('message', ({ data }: MessageEvent<{ type?: string } | null>) => {
          if (data?.type === 'oc-dev-import-ok') done();
        });
        const gyms = { t: Date.now(), v: { byId: {}, absent: [] }, x: Date.now() + 86_400_000 };
        postMessage({ type: 'oc-dev-import', local: { 'cache:gyms': gyms } }, '*');
      }),
  );

await ensureMirror();
for (const theme of ['overclock-dark', 'overclock-light']) {
  const lab = await launchLab({ build, viewport: { width: WIDTH, height: 844 }, scale: 2, keepProfile: false });
  let isHeld = true;
  const held: (() => Promise<void>)[] = [];
  const answer = (route: Route, result: unknown): Promise<void> =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'OK', result }) });
  try {
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    await lab.context.route('**/api/**', (route) => {
      const url = new URL(route.request().url());
      const method = url.pathname.replace('/api/', '');
      const late = (result: unknown): Promise<void> => {
        if (!isHeld) return answer(route, result);
        held.push(() => answer(route, result));
        return Promise.resolve();
      };
      if (method === 'user.status') return answer(route, submissions);
      if (method === 'contest.status') return late([...'FEDCBA'].map((index) => sent(HALF, index, DAY)));
      if (method === 'contest.list' && url.searchParams.get('gym') === 'true') return late([gym]);
      return route.fallback();
    });
    // Only the start page waits for every request, so the held answers begin after it.
    isHeld = false;
    const { page } = await openLabPage(lab.context, '/problemset', theme);
    isHeld = true;
    const session = await lab.context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    const picture = async (name: string): Promise<void> => {
      if (out) await page.screenshot({ path: join(out, `phone-${theme}-${name}.png`) });
    };

    const home = page.url();
    await page.goto('about:blank');
    await page.goto(new URL('/problemset#oc-practice', home).href);
    await page.locator('.oc-practice__row[data-row="run"]').first().waitFor();
    // The gym names are asked for first, and the lists only after their answer.
    for (const what of ['names', 'problems']) {
      const until = Date.now() + 40_000;
      while (!held.length && Date.now() < until) await page.waitForTimeout(100);
      expect(`${theme}: the ${what} were asked for`, held.length > 0);
      await page.waitForTimeout(2000);
      const before = await layout(page);
      await picture(`practice-before-${what}`);
      for (const release of held.splice(0)) await release();
      await page.waitForTimeout(4000);
      const after = await layout(page);
      await picture(`practice-after-${what}`);
      console.log(theme, what, JSON.stringify({ before, after }));
      expect(`${theme}: a row moved when the ${what} came`, before.boxes.join() === after.boxes.join());
      expect(`${theme}: My practice is ${String(after.past)} px too wide`, after.past <= 0);
    }
    const log = await page.locator('.oc-practice').first().innerText();
    expect(`${theme}: the name of the gym shows`, log.includes('Petrozavodsk'));
    const marks = await page.locator('.oc-practice__row[data-row="run"]').first().locator('.oc-mark').count();
    expect(`${theme}: 6 problems of the round show, not ${String(marks)}`, marks === 6);

    isHeld = false;
    await saveSettings(lab.context, { showMyRankInContest: true });
    await lab.context.route(`**/gym/${String(GYM)}`, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /<span class="contest-state-regular">Practice<\/span>/,
        `<span class="contest-state-regular countdown before-contest-${String(GYM)}-finish">01:12:40</span>`,
      );
      await route.fulfill({ response, body });
    });
    await page.goto(new URL(`/gym/${String(GYM)}`, home).href);
    const line = page.locator('.oc-contest-line');
    await line.waitFor({ timeout: 40_000 });
    for (const length of ['known', 'unknown']) {
      if (length === 'unknown') await forgetGyms(page);
      // The tab remembers the length of a contest that it has shown
      if (length === 'unknown') await page.evaluate(() => sessionStorage.clear());
      if (length === 'unknown') await page.reload();
      await line.waitFor({ timeout: 40_000 });
      await line.focus();
      await page.waitForTimeout(1500);
      const label = page.locator('.oc-contest-line__label');
      const box = await label.boundingBox();
      const words = await label.innerText();
      console.log(theme, length, words, JSON.stringify(box));
      expect(
        `${theme}: the words of the line fit the window, length ${length}`,
        !!box && box.x >= 0 && box.x + box.width <= WIDTH,
      );
      expect(`${theme}: the length is ${length}`, words.includes('gone') === (length === 'known'));
      await picture(`line-${length}`);
    }
  } finally {
    await lab.close();
  }
}
console.log(JSON.stringify({ ok: fails.length === 0, build, fails }));
process.exit(fails.length ? 1 : 0);
