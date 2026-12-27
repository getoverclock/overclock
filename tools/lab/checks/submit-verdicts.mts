/**
 * Checks that the submit box says only what is known and never loses code, in a real browser with made answers: a pass
 * on the pretests, a verdict that comes after a reload, a private group that the API refuses, right output that differs
 * from the sample, an extension that goes away under an open page, forms and messages of Codeforces that the box cannot
 * replace, and a team. Every case runs, then the check fails with the list of the ones that did not hold.
 *
 * pnpm exec tsx tools/lab/checks/submit-verdicts.mts <lab build> [directory for pictures] [case,case]
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const THEME = 'overclock-dark';
const PROBLEM = '/contest/2294/problem/A';
const GROUP_PROBLEM = '/group/abc123/contest/2294/problem/A';
const CODE = '#include <iostream>\nint main() {\n    return 0;\n}';
const TEXT = '.oc-editor__text';
const RESULT = '.oc-result';
const SENT_ID = 900_000_000;
type Layout = 'column' | 'desk' | 'bench';
/** Where a box without its extension of an older version keeps the code (reload-text.ts). Now `@` and the handle follow. */
const KEPT_KEY = 'oc-code-for-reload:2294A';
const [build, pictures, only] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (pictures) mkdirSync(pictures, { recursive: true });

const savedPage = (name: string): string =>
  readFileSync(join(ROOT, '.local/lab/fixtures', name), 'utf8').replaceAll(/(?:https?:)?\/\/codeforces\.com\//g, '/');

function change(html: string, from: string | RegExp, to: string): string {
  const changed = html.replace(from, to);
  assert.notEqual(changed, html, `the saved page has no ${String(from)}`);
  return changed;
}

/** The answers of Codeforces in one case. `verdict` can change while the page is open. */
interface Site {
  readonly html: string;
  readonly path: string;
  verdict: { readonly verdict: string; readonly testset?: string; readonly passedTestCount: number };
  /** An API that is over its limit, never answers, or lists no submission. */
  api?: 'limited' | 'silent' | 'empty';
  /** How many calls the API got. */
  calls?: number;
  /** The API knows nothing about the contest. */
  readonly refuses?: boolean;
  /** The page with the person's own submissions. */
  myPage?: string;
  /** What each run of a sample prints. */
  readonly output?: string;
}

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 2,
  keepProfile: false,
  userSettings: false,
});

async function clearStorage(problemLayout: Layout, theme: string): Promise<void> {
  const worker = lab.context.serviceWorkers()[0] ?? (await lab.context.waitForEvent('serviceworker'));
  await worker.evaluate(
    async (settings) => {
      const { chrome } = globalThis as unknown as {
        chrome: {
          storage: {
            sync: { set(items: object): Promise<void> };
            local: { get(): Promise<object>; remove(keys: string[]): Promise<void> };
          };
        };
      };
      await chrome.storage.sync.set({ settings });
      const keys = Object.keys(await chrome.storage.local.get());
      // Every case sends the same id, so the list of submissions that an earlier case left would judge this one.
      await chrome.storage.local.remove(keys.filter((key) => /live|draft|openSubmit|lastFail|^cache:user/i.test(key)));
    },
    { theme, samplesBeforeSubmit: false, verdictAnimation: false, problemLayout },
  );
}

async function open(site: Site, layout: Layout = 'column', theme = THEME): Promise<Page> {
  await clearStorage(layout, theme);
  const { page } = await openLabPage(lab.context, site.path, theme, async (tab) => {
    // The worker of the mirror would answer for the page before a route sees the request.
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.pathname === site.path.split('#')[0],
      (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 302, headers: { location: '/contest/999999/my' } })
          : route.fulfill({ contentType: 'text/html; charset=utf-8', body: site.html }),
    );
    await tab.route(/\/my$/, (route) =>
      site.myPage === undefined
        ? route.fallback()
        : route.fulfill({ contentType: 'text/html; charset=utf-8', body: site.myPage }),
    );
    await tab.route(/\/api\/(contest|user)\.status\?/, (route) => {
      site.calls = (site.calls ?? 0) + 1;
      if (site.api === 'silent') return undefined;
      if (site.api === 'limited')
        return route.fulfill({ status: 400, json: { status: 'FAILED', comment: 'Call limit exceeded' } });
      if (site.api === 'empty') return route.fulfill({ json: { status: 'OK', result: [] } });
      return site.refuses
        ? route.fulfill({ status: 400, json: { status: 'FAILED', comment: 'contestId: Contest not found' } })
        : route.fulfill({
            json: {
              status: 'OK',
              result: [
                {
                  id: SENT_ID,
                  contestId: 2294,
                  creationTimeSeconds: Math.floor(Date.now() / 1000) + 1,
                  problem: { contestId: 2294, index: 'A', name: 'Domino String', type: 'PROGRAMMING', tags: [] },
                  author: { members: [{ handle: 'x' }], participantType: 'CONTESTANT', ghost: false },
                  programmingLanguage: 'C++23 (GCC 14-64, msys2)',
                  timeConsumedMillis: 31,
                  memoryConsumedBytes: 4096,
                  ...site.verdict,
                },
              ],
            },
          });
    });
    // The box follows a submission that it had to look for only when that holds the sent code.
    await tab.route('**/data/submitSource', (route) => route.fulfill({ json: { source: CODE } }));
    await tab.route('**/data/customtest', (route) =>
      route.fulfill({
        json: (route.request().postData() ?? '').includes('getVerdict')
          ? { verdict: 'OK', output: site.output ?? '', stat: '15 ms, 0 KB' }
          : { customTestSubmitId: '5' },
      }),
    );
  });
  return page;
}

/** Stores a submission as the box does after a submit. The saved lists are too old to hold a real one. */
async function follow(page: Page, inline: string, more: object): Promise<void> {
  const handle = (await page.locator('.lang-chooser a[href^="/profile/"]').first().textContent()) ?? '';
  const followed = { id: SENT_ID, key: '2294A', cid: 2294, t: Date.now(), verdict: '', passed: 0, inline, ...more };
  await lab.context.serviceWorkers()[0]?.evaluate(
    async (live) => {
      const { chrome } = globalThis as unknown as {
        chrome: { storage: { local: { set(items: object): Promise<void> } } };
      };
      await chrome.storage.local.set({ live });
    },
    { subs: { [SENT_ID]: { ...followed, handle: handle.trim() } }, owner: null },
  );
}

async function shoot(page: Page, name: string, selector = '.oc-submit'): Promise<void> {
  if (!pictures) return;
  const place = page.locator(selector).first();
  if (await place.isVisible()) await place.screenshot({ path: join(pictures, `${name}.png`) });
  else await page.screenshot({ path: join(pictures, `${name}.png`) });
}
const send = async (page: Page): Promise<void> => {
  await page.locator(TEXT).fill(CODE);
  await page.locator(TEXT).press('Control+Enter');
};
const says = (page: Page, words: RegExp, timeout = 20_000): Promise<void> =>
  page.locator(RESULT, { hasText: words }).waitFor({ timeout });
const isShown = async (page: Page, selector: string): Promise<boolean> => page.locator(selector).first().isVisible();

const problemPage = savedPage('contest-problem.html');
const submitPage = savedPage('contest-submit.html');
const RUNNING = { verdict: 'TESTING', testset: 'TESTS', passedTestCount: 1 } as const;

const CASES: Record<string, () => Promise<void>> = {
  async 'pretests-are-not-accepted'() {
    const site: Site = {
      html: problemPage,
      path: PROBLEM,
      verdict: { verdict: 'OK', testset: 'PRETESTS', passedTestCount: 9 },
    };
    const page = await open(site);
    await send(page);
    await says(page, /Accepted|Pretests passed/);
    await shoot(page, 'pretests');
    await page.waitForTimeout(500);
    const words = await page.locator(RESULT).innerText();
    await page.reload();
    await page.locator(TEXT).waitFor();
    await page.waitForTimeout(1500);
    const code = await page.locator(TEXT).inputValue();
    assert.match(words, /Pretests passed/);
    assert.equal(code, CODE, 'the code is there after a reload');
  },
  async 'verdict-after-reload'() {
    const site: Site = { html: problemPage, path: PROBLEM, verdict: RUNNING };
    const page = await open(site);
    await send(page);
    await says(page, /Running on test 2/);
    await page.reload();
    site.verdict = { verdict: 'WRONG_ANSWER', testset: 'TESTS', passedTestCount: 2 };
    await page.waitForTimeout(6000);
    await shoot(page, 'after-reload');
    await says(page, /Wrong answer on test 3/, 8000);
    await page.getByRole('button', { name: 'View test 3' }).first().waitFor();
  },
  /** The popup of Codeforces names the verdict before the API does. The API follows in the next poll, or 6 s later. */
  async 'verdict-from-a-notice'() {
    const wrong: string[] = [];
    const views = [
      ['column', THEME, false],
      ['desk', THEME, false],
      ['bench', THEME, false],
      ['column', THEME, true],
      ['column', 'classic', false],
    ] as const;
    for (const [layout, theme, zen] of views) {
      for (const lagMs of [0, 6000]) {
        const site: Site = { html: problemPage, path: PROBLEM, verdict: RUNNING };
        const page = await open(site, layout, theme);
        await send(page);
        await says(page, /Running on test 2/);
        if (zen) {
          await page.locator('body').evaluate(() => {
            (document.activeElement as HTMLElement | null)?.blur();
          });
          await page.keyboard.press('z');
          await page.locator('html[data-oc-zen]').waitFor({ state: 'attached' });
        }
        const name = `${zen ? 'zen' : layout}-${theme}-${lagMs ? 'late-api' : 'api'}`;
        await page.waitForTimeout(1000);
        const judged = { verdict: 'WRONG_ANSWER', testset: 'TESTS', passedTestCount: 1 };
        if (lagMs)
          setTimeout(() => {
            site.verdict = judged;
          }, lagMs);
        else site.verdict = judged;
        // As text, because tsx adds a helper to a named function that the page does not have.
        const afterMs = await page.evaluate<number>(`new Promise((resolve) => {
          const line = document.querySelector('.oc-result');
          const start = performance.now();
          const look = () => line.textContent.includes('Wrong answer on test 2') && resolve(performance.now() - start);
          new MutationObserver(look).observe(line, { childList: true, subtree: true, characterData: true });
          window.ocWentBack = false;
          new MutationObserver(() => { if (line.textContent.includes('Wrong')) window.ocSaid = true; else if (window.ocSaid) window.ocWentBack = true; })
            .observe(line, { childList: true, subtree: true, characterData: true });
          Codeforces.showMessage('Wrong answer on test 2');
        })`);
        await page.waitForTimeout(400);
        await shoot(page, `notice-${name}`, zen ? 'body' : '.oc-submit');
        // Codeforces closes its popup after 10 s.
        if (!(await isShown(page, '#jGrowl .jGrowl-notification .message')))
          wrong.push(`${name}: the popup of Codeforces is gone`);
        if (lagMs && (await isShown(page, '.oc-live-view'))) wrong.push(`${name}: "View test" before the API`);
        // The strip of Zen keeps the line out of sight, so only the element is asked for.
        await page.locator('.oc-result .oc-live-view').waitFor({ state: 'attached', timeout: 15_000 });
        await page.waitForTimeout(3000);
        if (await page.evaluate('window.ocWentBack')) wrong.push(`${name}: the line went back`);
        if (afterMs >= 100) wrong.push(`${name}: the line came ${afterMs.toFixed(0)} ms after the notice`);
        console.log(`  ${name}: ${afterMs.toFixed(1)} ms after the notice, ${String(site.calls ?? 0)} API calls`);
        await page.close();
      }
    }
    assert.deepEqual(wrong, []);
  },
  async 'unknown-verdict'() {
    const cases = [
      { api: 'limited', box: /cannot get the verdict now/, pill: /Cannot get the verdict now/, withinMs: 12_000 },
      { api: 'silent', box: /cannot get the verdict now/, pill: /Cannot get the verdict now/, withinMs: 15_000 },
      { api: 'empty', box: /shows no verdict yet/, pill: /No verdict shown yet/, withinMs: 40_000 },
    ] as const;
    for (const { api, box, pill, withinMs } of cases) {
      const site: Site = { html: problemPage, path: PROBLEM, verdict: RUNNING };
      const page = await open(site);
      site.api = api;
      await follow(page, PROBLEM, {});
      await says(page, box, withinMs);
      await shoot(page, `unknown-${api}`);
      await page.goto(new URL('/', page.url()).href);
      await page.locator('.oc-live-pill', { hasText: pill }).waitFor({ timeout: withinMs });
      await shoot(page, `unknown-${api}-pill`, '.oc-live-pill');
      await page.close();
    }
  },
  async 'number-opens-the-submission'() {
    const wrong: string[] = [];
    for (const layout of ['column', 'desk', 'bench'] as const) {
      const site: Site = { html: problemPage, path: PROBLEM, verdict: RUNNING };
      const page = await open(site, layout);
      await send(page);
      for (const words of [/Running on test 2/, /Accepted/]) {
        if (words.source === 'Accepted') site.verdict = { verdict: 'OK', testset: 'TESTS', passedTestCount: 40 };
        await says(page, words);
        for (const width of [1440, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await page.locator(TEXT).press('ControlOrMeta+a');
          const link = page.locator('.oc-result__link');
          await link.scrollIntoViewIfNeeded();
          const box = await link.boundingBox();
          assert.ok(box, 'the number shows');
          const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          const at = `${layout}, ${words.source}, ${String(width)} px`;
          const hit = await page.evaluate(
            ({ left, right, top, bottom, x, y }) =>
              [
                [x, y],
                [left, y],
                [right, y],
                [x, top],
                [x, bottom],
              ].map(([px, py]) => document.elementFromPoint(px ?? 0, py ?? 0)?.className),
            {
              ...middle,
              left: box.x + 2,
              right: box.x + box.width - 2,
              top: box.y + 1,
              bottom: box.y + box.height - 1,
            },
          );
          if (hit.some((name) => name !== 'oc-result__link')) wrong.push(`${at}: over the number is ${hit.join(', ')}`);
          if (box.height < 24) wrong.push(`${at}: the number is ${String(box.height)} px high`);
          const opened = lab.context.waitForEvent('page', { timeout: 2000 }).catch(() => null);
          await page.mouse.move(middle.x, middle.y);
          const hover = await link.evaluate((element) => {
            const { cursor, textDecorationLine } = getComputedStyle(element);
            return `${cursor} ${textDecorationLine}`;
          });
          if (hover !== 'pointer underline') wrong.push(`${at}: under the pointer it is ${hover}`);
          if (words.source === 'Accepted' && width === 1440) await shoot(page, `number-${layout}`);
          await page.mouse.click(middle.x, middle.y);
          const tab = await opened;
          await tab?.waitForURL(`**/contest/2294/submission/${String(SENT_ID)}`, { waitUntil: 'commit' });
          if (!tab) wrong.push(`${at}: the click opened nothing`);
          await tab?.close();
        }
      }
      await page.close();
    }
    assert.deepEqual(wrong, []);
  },
  async 'accepted-code-is-kept'() {
    const site: Site = {
      html: problemPage,
      path: PROBLEM,
      verdict: { verdict: 'OK', testset: 'TESTS', passedTestCount: 40 },
    };
    const page = await open(site);
    await send(page);
    await says(page, /Accepted/);
    await page.waitForTimeout(500);
    await page.reload();
    const showIt = page.getByRole('button', { name: 'Show it' });
    await showIt.waitFor({ timeout: 10_000 }).catch(async () => {
      const note = await page.locator('.oc-editor-card__status').allInnerTexts();
      const code = await page.locator(TEXT).inputValue({ timeout: 1000 });
      assert.fail(
        `no way back to the code: the note is ${JSON.stringify(note)}, the box has ${String(code.length)} characters`,
      );
    });
    await showIt.click();
    assert.equal(await page.locator(TEXT).inputValue(), CODE);
  },
  async 'private-group'() {
    const list = savedPage('contest-my.html').replaceAll('/contest/2294/', '/group/abc123/contest/2294/');
    const now = new Date();
    const time = `Dec/${String(now.getDate()).padStart(2, '0')}/2026 13:02`;
    const withNew = change(change(list, /401175924/g, String(SENT_ID)), 'Dec/07/2026 12:16', time);
    const waiting = change(
      withNew,
      /(submissionId="900000000" waiting=")false(">)[\s\S]*?<\/td>/,
      '$1true$2In queue</td>',
    );
    const site: Site = {
      html: problemPage,
      path: GROUP_PROBLEM,
      verdict: RUNNING,
      refuses: true,
      myPage: waiting,
    };
    const page = await open(site);
    const state = await page.locator('.oc-facts__state').allInnerTexts();
    assert.deepEqual(
      state.filter((text) => text.includes('Not tried')),
      [],
      'says nothing it does not know',
    );
    assert.ok(await isShown(page, '#sidebar .roundbox:has-text("Last submissions")'), 'Last submissions stays');
    await page.locator('.oc-solutions__row', { hasText: 'Mine' }).click();
    await page.waitForTimeout(6000);
    await shoot(page, 'group-mine', '#sidebar');
    assert.doesNotMatch(await page.locator('.oc-solutions').innerText(), /not found/);
    await page.locator('.oc-solutions__item').first().waitFor({ timeout: 5000 });
  },
  async 'group-verdict'() {
    const rowOf = (verdict: string, isWaiting: boolean): string =>
      change(
        savedPage('contest-my.html')
          .replaceAll('/contest/2294/', '/group/abc123/contest/2294/')
          .replaceAll('401180368', String(SENT_ID)),
        /(submissionId="900000000" waiting=")false(">)[\s\S]*?<\/td>/,
        `$1${String(isWaiting)}$2${verdict}</td>`,
      ).replaceAll('contest/2294/problem/B', 'contest/2294/problem/A');
    const site: Site = {
      html: problemPage,
      path: GROUP_PROBLEM,
      verdict: RUNNING,
      refuses: true,
      myPage: rowOf('In queue', true),
    };
    const page = await open(site);
    const root = '/group/abc123/contest/2294';
    await follow(page, GROUP_PROBLEM, { base: root, listPage: `${root}/my`, byPage: true });
    await says(page, /In queue/);
    site.myPage = rowOf(`<span class='verdict-rejected'>Wrong answer on test <span>2</span></span>`, false);
    await says(page, /Wrong answer on test 2/, 25_000);
    await shoot(page, 'group-verdict');
    assert.match(
      (await page.locator('.oc-result__link').getAttribute('href')) ?? '',
      /^\/group\/abc123\/contest\/2294\/submission\/900000000$/,
    );
  },
  async 'samples-in-any-case'() {
    const allowed = change(
      problemPage,
      /<div class="output-specification">/,
      '$&<p>You can output the answer in any case (upper or lower).</p>',
    );
    const html = change(
      allowed,
      /(<div class="output"><div class="title">Output<\/div><pre)[\s\S]*?(<\/pre>)/,
      '$1>YES\n$2',
    );
    const page = await open({ html, path: PROBLEM, verdict: RUNNING, output: 'Yes' });
    await page.locator(TEXT).fill(CODE);
    await page.locator(TEXT).press("Control+'");
    await page.locator('.oc-run__verdict:not(.oc-run__verdict--run)').first().waitFor();
    await shoot(page, 'samples-any-case');
    assert.match(await page.locator('.oc-run__verdict').first().innerText(), /Passed/);
  },
  async 'samples-different'() {
    const page = await open({ html: problemPage, path: PROBLEM, verdict: RUNNING, output: '17' });
    await page.locator(TEXT).fill(CODE);
    await page.locator(TEXT).press("Control+'");
    await page.locator('.oc-run__verdict:not(.oc-run__verdict--run)').first().waitFor();
    await shoot(page, 'samples-different');
    assert.match(await page.locator('.oc-run__verdict').first().innerText(), /Different from the sample/);
  },
  async 'output-only-problem'() {
    const html = change(
      problemPage,
      'class="submitForm submitFrameForm"',
      'class="submitForm submitFrameForm output-only"',
    );
    const page = await open({ html, path: PROBLEM, verdict: RUNNING });
    await shoot(page, 'output-only', '#sidebar');
    assert.ok(await isShown(page, '.submitForm input[type=file]'), 'the file field shows');
    assert.ok(await isShown(page, '#sidebarSubmitButton'), 'the button shows');
  },
  async 'output-only-on-submit-page'() {
    const html = submitPage.replaceAll('const outputOnlyIndices = [];', 'const outputOnlyIndices = ["A"];');
    const page = await open({ html, path: '/contest/2294/submit', verdict: RUNNING });
    const problem = page.locator('select[name=submittedProblemIndex]');
    await problem.evaluate((select: HTMLSelectElement) => {
      select.value = 'A';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      select.closest('form')?.classList.add('output-only');
    });
    await page.waitForTimeout(500);
    await shoot(page, 'output-only-submit', '#pageContent');
    await page.setViewportSize({ width: 390, height: 900 });
    const notice = await page.locator('.outputOnlyProgramTypeIdNotice').boundingBox();
    assert.ok(notice && notice.x + notice.width <= 390, 'a narrow page shows the whole form');
    await shoot(page, 'output-only-submit-narrow', '#pageContent');
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.ok(await isShown(page, '.submit-form input[type=file]'), 'the file field shows');
    assert.ok(await isShown(page, '#singlePageSubmitButton'), 'the button shows');
    const button = await page.locator('#singlePageSubmitButton').boundingBox();
    const file = await page.locator('.submit-form input[type=file]').first().boundingBox();
    assert.ok(button && file && button.y > file.y, 'the button stands under the file');
    await problem.evaluate((select) => {
      select.closest('form')?.classList.remove('output-only');
    });
    await page.locator(TEXT).waitFor();
    assert.equal(await isShown(page, '#singlePageSubmitButton'), false);
  },
  async 'pdf-statement'() {
    const start = problemPage.indexOf('<div class="problem-statement">');
    const end = problemPage.indexOf('<script', start);
    const html = `${problemPage.slice(0, start)}<a href="/x.pdf">Statement (PDF)</a></div></div>${problemPage.slice(end)}`;
    const page = await open({ html, path: PROBLEM, verdict: RUNNING });
    await page
      .locator('.submitForm')
      .scrollIntoViewIfNeeded({ timeout: 3000 })
      .catch(() => undefined);
    await shoot(page, 'pdf-statement', '#sidebar');
    assert.ok((await isShown(page, '.submitForm')) || (await isShown(page, TEXT)), 'one way to submit shows');
  },
  async 'words-of-the-submit-page'() {
    const html = change(
      change(
        submitPage,
        /(<input[^>]*id="singlePageSubmitButton"[^>]*>)/,
        '$1<div class="next-available-submission-time">You can submit again in 5 minutes</div>',
      ),
      /<form class="submit-form/,
      '<div style="text-align: center;">You are out of competition. <a href="/x">Why</a></div>$&',
    );
    const page = await open({ html, path: '/contest/2294/submit', verdict: RUNNING });
    await shoot(page, 'submit-page-words', '#pageContent');
    const text = await page.locator('#pageContent').innerText();
    assert.match(text, /You can submit again in 5 minutes/);
    assert.match(text, /You are out of competition/);
    assert.doesNotMatch(text, /Submit solution/, 'the heading that repeats the head row stays away');
  },
  async 'files-and-samples'() {
    const html = change(
      problemPage,
      /(class="input-file[^>]*><div class="property-title">[^<]*<\/div>)[^<]*/,
      '$1input.txt',
    );
    const page = await open({ html, path: PROBLEM, verdict: RUNNING, output: '17' });
    await page.locator(TEXT).fill(CODE);
    await page.locator(TEXT).press("Control+'");
    await page.waitForTimeout(3000);
    await shoot(page, 'files');
    assert.match(await page.locator('.oc-runs').innerText(), /works with files \(input\.txt\)/);
  },
  async 'team-submission'() {
    const html = change(
      savedPage('submission.html'),
      /<a href="\/profile\/[^"]*" title="[^"]*" class="rated-user[^"]*">[^<]*<\/a><sup/,
      '<a href="/team/7">Three Points</a>: <a href="/profile/ann" class="rated-user user-cyan">ann</a>, <a href="/profile/bob" class="rated-user user-green">bob</a><sup',
    );
    const page = await open({ html, path: '/contest/2294/submission/401175924', verdict: RUNNING });
    await shoot(page, 'team', '.oc-subhead');
    const head = page.locator('.oc-subhead');
    assert.match(await head.innerText(), /Three Points: ann, bob/);
    await page.setViewportSize({ width: 390, height: 900 });
    const star = await page.locator('.oc-subhead :has(> img.toggle-favourite)').first().boundingBox();
    assert.ok(star && star.x + star.width <= 390, 'a narrow page shows every action');
    await shoot(page, 'team-narrow', '.oc-subhead');
    assert.ok(await isShown(page, '.oc-subhead :has(> img.toggle-favourite)'), 'the star of the site');
  },
  /**
   * The last one: it takes the extension away from every open page, and this browser does not start it again. So what
   * the reload does with the kept code is shown first.
   */
  async 'extension-gone'() {
    const site: Site = { html: problemPage, path: PROBLEM, verdict: RUNNING };
    const page = await open(site);
    const text = page.locator(TEXT);
    await text.fill('before');
    await page.waitForTimeout(1000);
    await page.evaluate(
      ([key, code]) => {
        sessionStorage.setItem(key ?? '', code ?? '');
      },
      [KEPT_KEY, CODE],
    );
    await page.reload();
    await text.waitFor();
    await page.waitForTimeout(1500);
    const afterReload = await text.inputValue();
    await lab.context
      .serviceWorkers()[0]
      ?.evaluate(() => {
        (globalThis as unknown as { chrome: { runtime: { reload(): void } } }).chrome.runtime.reload();
      })
      .catch(() => undefined);
    await page.waitForTimeout(3000);
    const typed = `${CODE}\n// typed later`;
    await text.click();
    await text.fill(typed);
    await page.waitForTimeout(500);
    await shoot(page, 'extension-gone');
    const { color, painted, kept } = await text.evaluate(
      (field, key) => ({
        color: getComputedStyle(field).webkitTextFillColor,
        painted: field.closest('.oc-editor')?.querySelector('pre, .oc-editor__paint')?.textContent ?? '',
        kept: sessionStorage.getItem(
          Object.keys(sessionStorage).find((name) => name.startsWith(`${key}@`) && !name.includes(' ')) ?? '',
        ),
      }),
      KEPT_KEY,
    );
    assert.ok(!/, 0\)$|transparent/.test(color) || painted.includes('typed later'), `the code is seen, it is ${color}`);
    assert.equal(kept, typed, 'the code waits for the reload');
    assert.equal(afterReload, CODE, 'the reload brings the code back');
  },
};

const failed: string[] = [];
try {
  for (const [name, run] of Object.entries(CASES)) {
    if (only && !only.split(',').includes(name)) continue;
    try {
      await run();
      console.log(`${name}: ok`);
    } catch (error) {
      failed.push(name);
      console.log(`${name}: FAILED ${String(error).split('\n').slice(0, 6).join(' ').slice(0, 400)}`);
    }
    for (const page of lab.context.pages().slice(1)) await page.close();
  }
} finally {
  await lab.close();
}
console.log(JSON.stringify({ ok: !failed.length, build, failed }));
if (failed.length) process.exitCode = 1;
