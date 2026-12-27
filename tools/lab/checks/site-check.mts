/**
 * Submits with the check against bots that Codeforces has in its form for some people, on a stand-in of its widget
 * (tools/lab/check-stand-in.ts). The person's press sends the code once, with the answer and every field of the
 * site's own form: at once when the check is done, else by itself as soon as it is. A second submit gets a new answer,
 * a refused answer is asked for again once, and after that the site's own form can send. Also: the box that comes only
 * after a refusal, a script that comes late, never or is blocked, an answer that expired, two tabs, the submit pages,
 * custom test, and no box at all. The box can be seen and pressed in every layout, Zen and width; Classic keeps
 * the form of Codeforces where it is. Exits with an error at the first part that fails.
 *
 * pnpm exec tsx tools/lab/checks/site-check.mts <lab build> [directory for pictures] [--only <part of a case name>] [--slow <times>]
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { ElementHandle, Frame, Page } from 'playwright';

import { countAtRest, whatNeverRests } from '../at-rest';
import { ensureMirror, gotoLabPage, type LabBrowser, launchLab, openLabPage } from '../browser';
import { addCheckStandIn, type SentFields, type StandIn, type StandInOptions } from '../check-stand-in';
import { startEditorRouter } from '../editor-router';
import { labOrigin } from '../paths';

const PROBLEM = '/problemset/problem/4/A';
const CODE = '#include <iostream>\nint main() {\n    return 0;\n}';
const TEXT = '.oc-editor__text';
const RESULT = '.oc-result';
const ROW = '.oc-check';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string', default: '' }, slow: { type: 'string', default: '1' } },
});
const [build, pictures] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (pictures) mkdirSync(pictures, { recursive: true });

interface Open {
  readonly lab: LabBrowser;
  readonly site: StandIn;
  readonly page: Page;
  readonly theme: string;
  /** The box inside the widget's frame, which a page script cannot reach either. */
  readonly press: (page?: Page) => Promise<void>;
  readonly shoot: (name: string, target?: Page) => Promise<void>;
}

interface Case {
  readonly name: string;
  readonly theme?: string;
  readonly path?: string;
  readonly width?: number;
  readonly settings?: object;
  readonly site?: StandInOptions;
  readonly run: (open: Open) => Promise<void>;
}

const write = (page: Page, code = CODE): Promise<void> => page.locator(TEXT).fill(code);
const send = (page: Page): Promise<void> => page.locator(TEXT).press('Control+Enter');
const says = (page: Page, text: RegExp, limitMs = 15_000): Promise<void> =>
  page.locator(RESULT, { hasText: text }).waitFor({ timeout: limitMs });
const isTaken = (page: Page): Promise<void> => says(page, /#90000000\d/, 30_000);
const boxFrame = async (page: Page): Promise<ElementHandle<HTMLElement>> => {
  for (let i = 0; i < 80; i++) {
    const frame = page.frames().find((candidate) => candidate.url().startsWith('https://check.lab.invalid/widget'));
    if (frame) return (await frame.frameElement()) as ElementHandle<HTMLElement>;
    await page.waitForTimeout(100);
  }
  throw new Error('the widget has no frame');
};
/** A person can see the box and press its middle, without a scroll by this check. */
const isBoxPressable = async (page: Page, given?: ElementHandle<HTMLElement>): Promise<void> => {
  const frame = given ?? (await boxFrame(page));
  const findProblems = (): Promise<string[]> =>
    frame.evaluate((node) => {
      const found: string[] = [];
      const box = node.getBoundingClientRect();
      if (box.width < 100 || box.height < 50) found.push(`its size is ${box.width} x ${box.height}`);
      // Boxes stand on parts of a pixel.
      if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)
        found.push(`it is outside the window at ${box.left}, ${box.top}`);
      let at: Element = node;
      for (;;) {
        const root = at.getRootNode() as Document | ShadowRoot;
        const top = root.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (!top || (top !== at && !at.contains(top)))
          found.push(`its middle is covered by ${top?.outerHTML.slice(0, 90)}`);
        for (let around: Element | null = at; around; around = around.parentElement) {
          const { opacity, visibility, overflowX, overflowY } = getComputedStyle(around);
          if (Number(opacity) < 1 || visibility !== 'visible')
            found.push(`${around.tagName}.${around.className}: opacity ${opacity}, ${visibility}`);
          const clip = around.getBoundingClientRect();
          if (
            (overflowX !== 'visible' && (clip.left > box.left + 1 || clip.right < box.right - 1)) ||
            (overflowY !== 'visible' && (clip.top > box.top + 1 || clip.bottom < box.bottom - 1))
          )
            if (around !== node && around !== document.body && around !== document.documentElement)
              found.push(`${around.tagName}.${around.className} cuts it`);
        }
        if (!(root instanceof ShadowRoot)) return found;
        at = root.host;
      }
    });
  let problems = await findProblems();
  // Zen comes in with an animation that lies over the page.
  for (let i = 0; i < 10 && problems.length; i++) {
    await page.waitForTimeout(200);
    problems = await findProblems();
  }
  assert.deepEqual(problems, [], 'the box of the check can be seen and pressed');
};
/** How often the frame of the check was loaded, and how often it entered the card, since the page came. */
const startsOf = new WeakMap<Page, { frames: Set<Frame>; loads: number }>();
function countStarts(page: Page): void {
  const starts = { frames: new Set<Frame>(), loads: 0 };
  startsOf.set(page, starts);
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      starts.frames.clear();
      starts.loads = 0;
    } else if (frame.url().startsWith('https://check.lab.invalid/widget')) {
      starts.frames.add(frame);
      starts.loads++;
    }
  });
}
const startsUntilNow = (page: Page): { attached: number; loaded: number } => {
  const starts = startsOf.get(page);
  return { attached: starts?.frames.size ?? 0, loaded: starts?.loads ?? 0 };
};
/** Nobody touches the page for 10 seconds, and it does next to nothing. */
async function comesToRest(page: Page, state: string): Promise<void> {
  const counts = await countAtRest(page);
  console.log(`at rest, ${state}: ${JSON.stringify(counts)}`);
  assert.deepEqual(whatNeverRests(counts), [], `the page comes to rest: ${state}`);
}
/** What the page does by itself while a person is at the check: a new mark on the form, and another window size. */
async function disturb(page: Page): Promise<void> {
  const size = page.viewportSize();
  await page.evaluate(() => {
    for (const form of document.querySelectorAll('form'))
      if (form.querySelector('.cf-turnstile')) form.classList.toggle('lab-mark');
  });
  if (size) {
    await page.setViewportSize({ width: size.width - 20, height: size.height - 40 });
    await page.waitForTimeout(150);
    await page.setViewportSize(size);
  }
  await page.waitForTimeout(150);
}
const isBoxSeen = async (page: Page): Promise<void> => {
  const frame = await boxFrame(page);
  await frame.scrollIntoViewIfNeeded();
  await isBoxPressable(page, frame);
  const box = await frame.boundingBox();
  assert.ok(box && box.width === 150 && box.height === 140, `the box is drawn in full: ${JSON.stringify(box)}`);
  const size = page.viewportSize();
  assert.ok(box.x >= 0 && box.x + box.width <= (size?.width ?? 0), 'the box is inside the window');
};
const answered = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => document.querySelector<HTMLInputElement>('[name=turnstileToken]')?.value);

const NATIVE_FIELDS = 'csrf_token ftaa bfaa action submittedProblemIndex source programTypeId turnstileToken'.split(
  ' ',
);
function assertWhole(site: StandIn, count = 1): void {
  assert.deepEqual(site.posts.map(({ verdict, why }) => why || verdict).filter((why) => why === 'taken').length, count);
  const fields: SentFields = site.posts.at(-1)?.fields ?? {};
  assert.deepEqual(
    NATIVE_FIELDS.filter((name) => !(name in fields)),
    [],
    'every field of the native form is sent',
  );
  assert.match(fields.ftaa ?? '', /^\w{18}$/, 'the value that the script of the page adds on a submit');
  assert.equal(fields.source?.replaceAll('\r\n', '\n'), CODE);
}

const submitsWhenDone: Case['run'] = async ({ site, page, press, shoot }) => {
  await write(page);
  await isBoxSeen(page);
  await shoot('box');
  await send(page);
  await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
  // Late answers of the API draw the boxes of the sidebar again.
  await page.waitForTimeout(2500);
  assert.equal(site.posts.length, 0, 'nothing goes out before the check');
  await isBoxPressable(page);
  await isBoxSeen(page);
  await shoot('waiting');
  await press();
  await isTaken(page);
  await shoot('sent');
  assertWhole(site);
  assert.equal(site.posts.length, 1, 'one press, one submit');
};

const CASES: readonly Case[] = [
  {
    name: 'no-box',
    site: { onlyAfterRefusal: true },
    async run({ site, page, shoot }) {
      await write(page);
      assert.equal(await page.locator(ROW).isVisible(), false, 'nothing extra without a box');
      assert.equal(await page.locator('#sidebar form.submitForm').count(), 1, 'the form of the site stays');
      await shoot('page');
      await send(page);
      await says(page, /anti-bot verification.*The code is safe in the box/);
      await shoot('refused');
      assert.equal(site.posts.length, 1);
      await page.getByRole('button', { name: 'Send with the form of Codeforces' }).click();
      await page.waitForURL(/csrf_token=/);
      assert.equal(site.posts.at(-1)?.isPage, true, 'the browser sent the form itself');
      assert.equal(site.posts.at(-1)?.fields.source?.replaceAll('\r\n', '\n'), CODE);
      await comesToRest(page, 'after a refusal');
      await (await boxFrame(page)).scrollIntoViewIfNeeded();
      await answered(page);
      await isBoxSeen(page);
      await page.locator('.oc-submit-error', { hasText: 'anti-bot verification' }).waitFor();
      assert.equal(await page.locator(TEXT).inputValue(), CODE, 'the code is there after the change of the page');
      await shoot('box-came');
      await send(page);
      await isTaken(page);
      assertWhole(site);
    },
  },
  {
    name: 'done-before',
    async run({ site, page, shoot }) {
      await write(page);
      await answered(page);
      await shoot('done');
      await send(page);
      await isTaken(page);
      assertWhole(site);
      assert.equal(site.posts.length, 1);
    },
  },
  {
    name: 'language-note',
    async run({ page, shoot }) {
      const pick = (id: string): Promise<unknown> =>
        page.locator('.oc-lang-select').evaluate((select, value) => {
          (select as HTMLSelectElement).value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }, id);
      await pick('31');
      await page.locator('.oc-submit-language-note', { hasText: 'PyPy' }).waitFor();
      await shoot('python');
      await pick('91');
      await page.locator('.oc-submit-language-note').waitFor({ state: 'hidden' });
    },
  },
  { name: 'press-first', site: { solves: 'button' }, run: submitsWhenDone },
  { name: 'press-first-light', theme: 'overclock-light', site: { solves: 'button' }, run: submitsWhenDone },
  { name: 'press-first-390', width: 390, site: { solves: 'button' }, run: submitsWhenDone },
  {
    name: 'press-first-light-390',
    theme: 'overclock-light',
    width: 390,
    site: { solves: 'button' },
    run: submitsWhenDone,
  },
  { name: 'desk', settings: { problemLayout: 'desk' }, site: { solves: 'button' }, run: submitsWhenDone },
  { name: 'bench', settings: { problemLayout: 'bench' }, site: { solves: 'button' }, run: submitsWhenDone },
  {
    name: 'zen',
    site: { solves: 'button' },
    async run({ site, page, press, shoot }) {
      await write(page);
      await page.locator('.oc-submit').press('z');
      await page.locator('html[data-oc-zen~="strip"]').waitFor();
      await isBoxSeen(page);
      await shoot('box');
      await page.locator('.oc-editor-card__foot .oc-button--primary').click();
      await page.waitForTimeout(400);
      await shoot('waiting');
      await press();
      await page.waitForFunction(() => document.querySelector('.oc-result__link')?.textContent === '#900000001', null, {
        timeout: 30_000,
      });
      assertWhole(site);
    },
  },
  {
    name: 'classic',
    theme: 'classic',
    site: { solves: 'button' },
    async run({ site, page, press, shoot }) {
      assert.equal(await page.locator('#sidebar form.submitForm .turnstile-container').count(), 1, 'the box stays');
      await isBoxSeen(page);
      await write(page);
      assert.equal(await page.locator(ROW).isVisible(), false, 'no second place for the box');
      await send(page);
      await page.locator(ROW, { hasText: 'in the Submit box of Codeforces' }).waitFor();
      await shoot('waiting');
      await page.getByRole('button', { name: 'Show the check' }).click();
      await page.waitForTimeout(700);
      await press();
      await isTaken(page);
      assertWhole(site);
    },
  },
  {
    name: 'look-changes',
    theme: 'classic',
    site: { solves: 'button' },
    async run({ site, lab, press }) {
      // The lab pins the look of a tab that it opens, and a pinned tab does not follow the settings.
      const page = await lab.context.newPage();
      await gotoLabPage(page, new URL(PROBLEM, labOrigin()));
      await page.locator(TEXT).waitFor();
      await write(page);
      await isBoxSeen(page);
      for (const theme of ['overclock-dark', 'classic', 'overclock-light']) {
        await setSettings(page, { theme });
        await page.locator(theme === 'classic' ? 'html:not([data-oc-ds])' : 'html[data-oc-ds]').waitFor();
        await page.locator(`${theme === 'classic' ? '#sidebar' : ROW} .turnstile-container`).waitFor();
      }
      await press(page);
      await send(page);
      await isTaken(page);
      assertWhole(site);
    },
  },
  {
    name: 'stays-in-the-card',
    theme: 'overclock-dark',
    site: { solves: 'button' },
    async run({ site, lab, press, shoot }) {
      // The lab pins the look of a tab that it opens, and a pinned tab does not follow the settings.
      const page = await lab.context.newPage();
      await gotoLabPage(page, new URL(PROBLEM, labOrigin()));
      await page.locator(TEXT).waitFor();
      await write(page);
      await isBoxSeen(page);
      await send(page);
      await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
      await watchCard(page);
      for (const theme of ['overclock-light', 'classic', 'overclock-dark']) {
        await setSettings(page, { theme });
        await page.locator(theme === 'classic' ? 'html:not([data-oc-ds])' : 'html[data-oc-ds]').waitFor();
        await disturb(page);
        await isBoxPressable(page);
      }
      await storeSubmission(page, { id: 5, key: '1A', cid: 1, verdict: 'OK', passed: 9, doneAt: Date.now() });
      await page.locator('.oc-live-pill').first().waitFor();
      await disturb(page);
      await isBoxPressable(page);
      assert.equal(await cardEntries(page), 0, 'nothing took the check out and put it back');
      await shoot('disturbed', page);
      await press(page);
      await isTaken(page);
      assertWhole(site);
    },
  },
  {
    name: 'rest-problem',
    site: { solves: 'button' },
    async run({ page }) {
      await comesToRest(page, 'problem page');
      await write(page);
      await send(page);
      await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
      await comesToRest(page, 'problem page that waits for the check');
    },
  },
  {
    name: 'rest-submit-page',
    path: '/contest/2294/submit',
    site: { solves: 'button' },
    async run({ page }) {
      await comesToRest(page, 'submit page');
    },
  },
  {
    name: 'rest-status',
    path: '/problemset/status',
    async run({ page }) {
      await storeSubmission(page, { id: 900_000_001, key: '4A', cid: 4, verdict: '', passed: 0 });
      await page.locator('.oc-live-pill').first().waitFor();
      await comesToRest(page, 'status with a submission that is judged');
    },
  },
  {
    name: 'pushed-out',
    site: { solves: 'button' },
    async run({ site, page, shoot }) {
      await write(page);
      await isBoxSeen(page);
      await send(page);
      await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
      await watchCard(page);
      await page.evaluate((row) => {
        const form = document.querySelector(`${row} form`);
        if (form) document.querySelector('#sidebar .oc-native-submit')?.append(form);
      }, ROW);
      const starts = startsUntilNow(page);
      await page.waitForTimeout(1500);
      assert.equal(await cardEntries(page), 0, 'the card does not pull the check back');
      await page.locator(ROW, { hasText: 'The check left this box. Your code is safe' }).waitFor({ timeout: 5000 });
      assert.ok(startsUntilNow(page).loaded <= starts.loaded + 1, 'only the push itself loads the frame again');
      const link = page.getByRole('link', { name: 'Open the Submit page' });
      assert.equal(await link.getAttribute('href'), '/problemset/submit/4/A#oc-code=4A');
      assert.equal(await page.locator(TEXT).inputValue(), CODE);
      assert.equal(site.posts.length, 0);
      await shoot('way-out');
      await comesToRest(page, 'after the form was pushed out');
    },
  },
  {
    name: 'again',
    async run({ site, page }) {
      const button = page.locator('.oc-editor-card__foot .oc-button--primary');
      // The same code waits until the one before is judged.
      const waitsForTheVerdict = async (): Promise<void> => {
        assert.equal(await button.isDisabled(), true, 'the same code cannot go again while it runs');
        site.options = { isJudged: true };
        await page.locator('.oc-editor-card__foot .oc-button--primary:enabled').waitFor({ timeout: 40_000 });
        site.options = {};
      };
      await write(page);
      for (const count of [1, 2]) {
        if (count > 1) await waitsForTheVerdict();
        await send(page);
        // After a reload the box still shows the submission before this one.
        await says(page, new RegExp(`#90000000${String(count)}`), 30_000);
        assertWhole(site, count);
        await page.reload();
        await page.locator(TEXT).waitFor();
        await write(page);
      }
      // Without a change of the page: a refusal of the site, then the next press.
      await waitsForTheVerdict();
      site.options = { refuses: 1 };
      await send(page);
      await says(page, /#900000004/, 30_000);
      assert.deepEqual(
        site.posts.map(({ why }) => why || 'taken'),
        ['taken', 'taken', 'told to refuse', 'taken'],
      );
    },
  },
  {
    name: 'always-refused',
    site: { refuses: 9 },
    async run({ site, page, shoot }) {
      await write(page);
      await send(page);
      await says(page, /anti-bot verification.*The code is safe/, 20_000);
      await shoot('refused');
      assert.equal(site.posts.length, 2, 'one new try, no loop');
      assert.equal(await page.locator(TEXT).inputValue(), CODE);
      site.options = {};
      await answered(page);
      await page.getByRole('button', { name: 'Send with the form of Codeforces' }).click();
      await page.waitForURL(/\/contest\/999999\/my/);
      assertWhole(site);
      assert.equal(site.posts.at(-1)?.isPage, true);
    },
  },
  {
    name: 'expired',
    site: { livesMs: 1500 },
    async run({ site, page }) {
      await write(page);
      await answered(page);
      await page.waitForTimeout(1600);
      await send(page);
      await isTaken(page);
      assertWhole(site);
      assert.equal(site.posts.length, 1, 'the old answer never goes out');
    },
  },
  {
    name: 'late-script',
    site: { scriptAfterMs: 4000 },
    async run({ site, page }) {
      await write(page);
      await send(page);
      await isTaken(page);
      assertWhole(site);
      assert.equal(site.posts.length, 1);
    },
  },
  {
    name: 'blocked',
    site: { scriptAfterMs: 'blocked' },
    async run({ site, page, shoot, lab }) {
      await write(page);
      await send(page);
      await page.locator(ROW, { hasText: 'did not load. An ad blocker' }).waitFor({ timeout: 20_000 });
      await shoot('help');
      assert.equal(site.posts.length, 0);
      const link = page.getByRole('link', { name: 'Open the Submit page' });
      assert.equal(await link.getAttribute('href'), '/problemset/submit/4/A#oc-code=4A');
      await page.locator(ROW).getByRole('button', { name: 'Cancel' }).click();
      await page.locator(`${RESULT}:empty`).waitFor({ state: 'attached' });
      assert.equal(await page.locator(TEXT).inputValue(), CODE);
      await setSettings(page, { theme: 'classic' });
      const { page: native } = await openLabPage(lab.context, '/problemset/submit#oc-code=4A', 'classic');
      assert.equal(await native.locator('textarea[name=source]').inputValue(), CODE, 'the code is ready in Classic');
      await native.close();
    },
  },
  {
    name: 'two-tabs',
    async run({ site, page, lab, theme }) {
      const { page: other } = await openLabPage(lab.context, PROBLEM, theme);
      await write(other);
      await answered(other);
      await send(other);
      await isTaken(other);
      await page.bringToFront();
      await write(page);
      await send(page);
      await isTaken(page);
      assertWhole(site, 2);
      assert.equal(site.posts.length, 2);
    },
  },
  ...(['overclock-dark', 'overclock-light'] as const).map((theme): Case => ({
    name: `submit-page-${theme}`,
    theme,
    path: '/contest/2294/submit',
    site: { solves: 'button' },
    async run({ site, page, press, shoot }) {
      await page.locator('select[name=submittedProblemIndex]').selectOption('A');
      await write(page);
      await isBoxSeen(page);
      await shoot('box');
      await send(page);
      await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
      await press();
      await page.waitForURL(/\/contest\/2294\/my/, { timeout: 30_000 });
      assertWhole(site);
      assert.equal(site.posts.at(-1)?.isPage, false);
      assert.equal(site.posts.at(-1)?.fields.submittedProblemIndex, 'A');
    },
  })),
  {
    name: 'problemset-submit',
    path: '/problemset/submit',
    async run({ site, page }) {
      await page.locator('input[name=submittedProblemCode]').fill('4A');
      await write(page);
      await send(page);
      await page.waitForURL(/\/problemset\/status/, { timeout: 30_000 });
      assert.equal(site.posts.at(-1)?.verdict, 'taken');
    },
  },
  {
    name: 'classic-submit-page',
    theme: 'classic',
    path: '/contest/2294/submit',
    async run({ page, site, shoot }) {
      await isBoxSeen(page);
      await answered(page);
      await page.locator('select[name=submittedProblemIndex]').selectOption('A');
      await page.evaluate((code) => {
        const source = document.querySelector<HTMLTextAreaElement>('textarea[name=source]');
        if (source) source.value = code;
        document.querySelector<HTMLInputElement>('#singlePageSubmitButton')?.removeAttribute('disabled');
      }, CODE);
      await shoot('page');
      await page.locator('#singlePageSubmitButton').click();
      await page.waitForURL(/\/contest\/999999\/my/);
      assertWhole(site);
    },
  },
  ...(['overclock-dark', 'overclock-light', 'classic'] as const).map((theme): Case => ({
    name: `edu-${theme}`,
    theme,
    path: '/edu/course/2/lesson/6/4/practice/contest/285069/problem/A',
    site: { solves: 'button' },
    async run({ site, page, press, shoot }) {
      await write(page);
      await isBoxSeen(page);
      assert.equal(
        await page.locator('.oc-native-submit').isVisible(),
        theme === 'classic',
        'one form, but in Classic',
      );
      await shoot('box');
      await send(page);
      await press();
      await page.waitForURL(/\/edu\/course\/.*\/my/, { timeout: 30_000 });
      assertWhole(site);
    },
  })),
  {
    name: 'submit-anyway',
    settings: { samplesBeforeSubmit: true },
    site: { solves: 'button', testsAreFree: true },
    async run({ site, page, press }) {
      await write(page);
      await send(page);
      await page.getByRole('button', { name: 'Submit anyway' }).click({ timeout: 30_000 });
      await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
      assert.equal(site.posts.length, 0);
      await press();
      await isTaken(page);
      assertWhole(site);
    },
  },
  {
    name: 'vs-code',
    site: { solves: 'button' },
    async run({ site, page, press }) {
      const router = await startEditorRouter();
      try {
        await page.keyboard.press('Control+k');
        await page.locator('.oc-palette input').fill('>Submit from VS Code');
        await page.locator('.oc-palette__item', { hasText: 'Submit from VS Code' }).first().click();
        await page.locator('.oc-settings__row', { hasText: 'Submit from VS Code' }).locator('.oc-switch').click();
        const port = page.getByLabel('Port of cph-ng');
        await port.fill(String(router.port));
        await port.press('Tab');
        await page.getByText('Connected. Submissions from VS Code').waitFor();
        await page.keyboard.press('Escape');
        router.submit({ url: 'https://codeforces.com/contest/4/problem/A', sourceCode: CODE });
        // The card keeps its button off at first, and the click waits for that.
        await page.locator('.oc-from-editor').getByRole('button', { name: 'Submit' }).click();
        await page.locator(ROW, { hasText: 'Your code is sent right after it' }).waitFor();
        assert.equal(site.posts.length, 0);
        await press();
        await isTaken(page);
        assertWhole(site);
      } finally {
        await router.close();
      }
    },
  },
  {
    name: 'custom-test',
    path: '/problemset/customtest',
    site: { solves: 'button' },
    async run({ site, page, press, shoot }) {
      await write(page);
      await isBoxSeen(page);
      await shoot('box');
      await send(page);
      await page.locator(ROW, { hasText: 'Your code runs right after it' }).waitFor();
      await press();
      await says(page, /OK/);
      assert.equal(site.posts.at(-1)?.verdict, 'taken');
    },
  },
];

/** Counts how often the form comes into the card from now on. */
const watchCard = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const place = document.querySelector('.oc-check__place');
    document.documentElement.dataset.labEntries = '0';
    if (place)
      new MutationObserver((records) => {
        const entries = records.reduce((sum, { addedNodes }) => sum + addedNodes.length, 0);
        document.documentElement.dataset.labEntries = String(
          Number(document.documentElement.dataset.labEntries) + entries,
        );
      }).observe(place, { childList: true });
  });
const cardEntries = async (page: Page): Promise<number> =>
  Number(await page.locator('html').getAttribute('data-lab-entries'));

/** A submission of the same person, as another tab stores it. */
async function storeSubmission(
  page: Page,
  submission: { readonly id: number } & Record<string, unknown>,
): Promise<void> {
  const handle = (await page.locator('.lang-chooser a[href^="/profile/"]').first().textContent()) ?? '';
  await page
    .context()
    .serviceWorkers()[0]
    ?.evaluate(
      async (live) => {
        const { chrome } = globalThis as unknown as {
          chrome: { storage: { local: { set(items: object): Promise<void> } } };
        };
        await chrome.storage.local.set({ live });
      },
      { subs: { [submission.id]: { ...submission, t: Date.now(), handle: handle.trim() } }, owner: null },
    );
}

async function setSettings(page: Page, settings: object): Promise<void> {
  const worker = page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'));
  await worker.evaluate(async (stored) => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { sync: { set(items: object): Promise<void> } } };
    };
    await chrome.storage.sync.set({ settings: stored });
  }, settings);
}

/** A case that hangs ends with its name and gives its browser back. */
const CASE_LIMIT_MS = 180_000;

async function runCase(look: Case): Promise<void> {
  const { name, theme = 'overclock-dark', path = PROBLEM, width = 1440, settings, site: options } = look;
  const lab = await launchLab({
    build: build ?? '',
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    const site = await addCheckStandIn(lab.context, options);
    await lab.context.route('**/api/contest.status?*', (route) =>
      route.request().url().includes('handle=')
        ? route.fulfill({
            json: {
              status: 'OK',
              result:
                site.posts.length || name === 'rest-status'
                  ? [submissionOf(route.request().url(), site.posts.length || 1, site.options.isJudged)]
                  : [],
            },
          })
        : route.fallback(),
    );
    const first = lab.context.pages()[0] ?? (await lab.context.newPage());
    await setSettings(first, { theme, ...settings });
    lab.context.on('page', countStarts);
    if (values.slow !== '1')
      lab.context.on('page', (opened) => {
        void lab.context
          .newCDPSession(opened)
          .then((session) => session.send('Emulation.setCPUThrottlingRate', { rate: Number(values.slow) }));
      });
    const { page, pageErrors } = await openLabPage(lab.context, path, theme);
    const shoot = async (part: string, target = page): Promise<void> => {
      if (!pictures) return;
      await target
        .locator('.oc-submit')
        .first()
        .scrollIntoViewIfNeeded()
        .catch(() => undefined);
      await target.screenshot({ path: join(pictures, `${name}-${part}.png`) });
    };
    const press = async (target = page): Promise<void> => {
      await boxFrame(target);
      const before = startsUntilNow(target);
      await disturb(target);
      const box = await boxFrame(target);
      await box.scrollIntoViewIfNeeded();
      await isBoxPressable(target, box);
      assert.deepEqual(startsUntilNow(target), before, 'the check does not start again while a person is at it');
      if (!site.posts.length) assert.deepEqual(before, { attached: 1, loaded: 1 }, 'the check started once');
      await (await box.contentFrame())?.locator('button').click();
    };
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => {
            reject(new Error(`not done after ${String(CASE_LIMIT_MS / 1000)} s`));
          },
          CASE_LIMIT_MS * Number(values.slow),
        );
      });
      await Promise.race([look.run({ lab, site, page, theme, press, shoot }), limit]).finally(() => {
        clearTimeout(timer);
      });
      assert.deepEqual(pageErrors, [], name);
    } catch (error) {
      // A page that hangs draws no picture.
      if (pictures)
        await page.screenshot({ path: join(pictures, `failed-${name}.png`), timeout: 10_000 }).catch(() => undefined);
      console.log(JSON.stringify(site.posts.map(({ why, isPage, fields }) => ({ why, isPage, fields }))));
      console.log(
        await page
          .locator('.oc-submit')
          .first()
          .innerText({ timeout: 5000 })
          .catch(() => 'no box'),
      );
      throw error;
    }
  } finally {
    await lab.close();
  }
}

function submissionOf(url: string, count: number, isJudged = false): object {
  const contestId = Number(new URL(url).searchParams.get('contestId'));
  return {
    id: 900_000_000 + count,
    contestId,
    creationTimeSeconds: Math.floor(Date.now() / 1000) + 1,
    problem: { contestId, index: 'A', name: 'A', type: 'PROGRAMMING', tags: [] },
    author: { members: [{ handle: 'x' }], participantType: 'PRACTICE', ghost: false },
    programmingLanguage: 'C++23 (GCC 14-64, msys2)',
    verdict: isJudged ? 'WRONG_ANSWER' : 'TESTING',
    passedTestCount: 0,
    timeConsumedMillis: 0,
    memoryConsumedBytes: 0,
  };
}

await ensureMirror();
const failed: string[] = [];
const waiting = CASES.filter(({ name }) => name.includes(values.only));
async function runWaiting(): Promise<void> {
  const look = waiting.shift();
  if (!look) return;
  try {
    await runCase(look);
    console.log(`ok ${look.name}`);
  } catch (error) {
    failed.push(look.name);
    console.log(`FAILED ${look.name}: ${error instanceof Error ? error.message.slice(0, 600) : String(error)}`);
  }
  await runWaiting();
}
if (!waiting.length) throw new Error('No case has this name');
await Promise.all([runWaiting(), runWaiting()]);
console.log(JSON.stringify({ ok: !failed.length, build, failed }));
if (failed.length) process.exitCode = 1;
