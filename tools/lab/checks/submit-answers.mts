/**
 * Checks what the submit box says about made answers to a submit, in a real browser: a page that fails after the code
 * was taken, a cut connection, a failing or busy server, a check and a block of Cloudflare, a sign in page and the
 * same on the sample run. In each case the code stays in the box, one press sends once, and a press while the box looks
 * for the code sends nothing. A new submission that holds other code, or whose code cannot be read, is named and not
 * followed: the draft stays unsent and the next press sends. Then the editor: undo brings back the code that Open file or a paste in Zen replaced,
 * Tab and Shift Tab move every selected line, keys rest while an input method composes, and the last typing survives
 * leaving the page. Exits with an error at the first part that fails.
 *
 * pnpm exec tsx tools/lab/checks/submit-answers.mts <lab build> [directory for pictures]
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page, Route } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const PROBLEM = '/problemset/problem/4/A';
const CODE = '#include <iostream>\nint main() {\n    return 0;\n}';
const TEXT = '.oc-editor__text';
const RESULT = '.oc-result';
const [build, pictures] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (pictures) mkdirSync(pictures, { recursive: true });

type Answer = Parameters<Route['fulfill']>[0] | 'cut';

interface Case {
  readonly name: string;
  readonly answer: Answer;
  /** How many new submissions the API lists; `closed` when it refuses. */
  readonly listed?: number | 'closed';
  readonly onSamples?: boolean;
  /** The code of the listed submission when it is not the sent one; `null` when it cannot be read. */
  readonly otherSource?: string | null;
  readonly says: RegExp;
}

const FAILED_AFTER_IT_WAS_TAKEN: Answer = { status: 302, headers: { location: '/contest/999999/my' } };
const CHECK: Answer = { status: 403, headers: { 'cf-mitigated': 'challenge' }, body: '' };
const CASES: readonly Case[] = [
  { name: 'found', answer: FAILED_AFTER_IT_WAS_TAKEN, listed: 1, says: /^(In queue|Running).*#900000000$/ },
  {
    name: 'absent',
    answer: 'cut',
    listed: 0,
    says: /connection was lost.*not found in My submissions\. You can press/,
  },
  {
    name: 'other-code',
    answer: 'cut',
    listed: 1,
    otherSource: 'int main() { return 1; }',
    says: /Submission #900000000 in My submissions is new and holds other code.*before you press Submit again/,
  },
  {
    name: 'unread-code',
    answer: 'cut',
    listed: 1,
    otherSource: null,
    says: /Submission #900000000 in My submissions can be this code, and Overclock could not check it.*Submit again/,
  },
  { name: 'several', answer: { status: 502, body: '' }, listed: 2, says: /HTTP 502.*More than one new submission/ },
  {
    name: 'unreachable',
    answer: { status: 200, body: '' },
    listed: 'closed',
    says: /does not show your code.*could not check it/,
  },
  {
    name: 'busy',
    answer: { status: 503, body: '' },
    listed: 0,
    says: /HTTP 503.*Wait a minute, then press Submit again/,
  },
  { name: 'check', answer: CHECK, says: /Cloudflare wants to check your browser, so your code was not submitted/ },
  {
    name: 'block',
    answer: { status: 403, body: '<div id="cf-error-details"></div>' },
    says: /Cloudflare blocked the request/,
  },
  {
    name: 'signed-out',
    answer: { status: 200, body: '<form id="enterForm"></form>' },
    says: /You are signed out of Codeforces/,
  },
  { name: 'too-many', answer: { status: 429, body: '' }, says: /HTTP 429.*Wait a minute/ },
  { name: 'samples-check', answer: CHECK, onSamples: true, says: /the samples did not run and nothing was submitted/ },
];

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 2,
  keepProfile: false,
  userSettings: false,
});

const setSettings = async (settings: object): Promise<void> => {
  const worker = lab.context.serviceWorkers()[0] ?? (await lab.context.waitForEvent('serviceworker'));
  await worker.evaluate(async (stored) => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { sync: { set(items: object): Promise<void> } } };
    };
    await chrome.storage.sync.set({ settings: stored });
  }, settings);
};
const forgetTheSubmit = async (): Promise<void> => {
  await lab.context.serviceWorkers()[0]?.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { local: { get(): Promise<object>; remove(keys: string[]): Promise<void> } } };
    };
    const keys = Object.keys(await chrome.storage.local.get());
    await chrome.storage.local.remove(keys.filter((key) => /live|draft|openSubmit/i.test(key)));
  });
};
const shoot = async (page: Page, name: string): Promise<void> => {
  if (pictures) await page.locator('.oc-submit').screenshot({ path: join(pictures, `${name}.png`) });
};
const settle = (page: Page): Promise<void> => page.waitForTimeout(100);

/** Where a person reads the message: the text is whole, and a press on Submit reaches the button. */
async function checkInView(page: Page, theme: string, name: string): Promise<void> {
  const [width, height] = theme === 'overclock-light' ? [390, 844] : [1366, 768];
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(500);
  await page.locator(RESULT).scrollIntoViewIfNeeded();
  await page.locator(RESULT).evaluate((node) => {
    node.scrollIntoView({ block: 'end' });
  });
  await settle(page);
  if (pictures) await page.screenshot({ path: join(pictures, `${name}-${String(width)}.png`) });
  const seen = await page.locator('.oc-submit').evaluate((panel, selector) => {
    const [result, button] = [
      panel.querySelector(selector),
      panel.querySelector('.oc-editor-card__foot .oc-button--primary'),
    ];
    if (!result || !button) throw new Error('no result or no Submit');
    const [text, box] = [result.getBoundingClientRect(), button.getBoundingClientRect()];
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return {
      isWhole: text.left >= 0 && text.right <= innerWidth && text.bottom <= innerHeight && text.top >= 0,
      isUncut: result.scrollWidth <= result.clientWidth && result.scrollHeight <= result.clientHeight,
      isPressed: button.contains(hit),
    };
  }, RESULT);
  assert.deepEqual(seen, { isWhole: true, isUncut: true, isPressed: true }, `${name} at ${String(width)} px`);
}

/** Nothing may count as sent: no verdict is followed, the draft is unsent, and the next press sends. */
async function checkNothingWasTaken(page: Page, name: string, sent: () => number): Promise<void> {
  const stored = await lab.context.serviceWorkers()[0]?.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { local: { get(): Promise<Record<string, unknown>> } } };
    };
    return chrome.storage.local.get();
  });
  assert.ok(stored);
  const live = stored.live as { subs?: object } | undefined;
  assert.deepEqual(Object.keys(live?.subs ?? {}), [], `${name}: no verdict is followed`);
  const drafts = Object.entries(stored).filter(([key]) => key.startsWith('draft:'));
  assert.equal(drafts.length, 1, `${name}: one draft`);
  const draft = drafts[0]?.[1] as { code: string; sent?: string };
  assert.equal(draft.code, CODE, `${name}: the draft stays`);
  assert.equal(draft.sent, undefined, `${name}: the draft is not sent`);
  await page.locator('.oc-submit .oc-editor-card__foot .oc-button--primary').click();
  await page.locator(RESULT, { hasText: 'Looking for it' }).waitFor();
  assert.equal(sent(), 2, `${name}: the next press sends again`);
}

function submissions(count: number): object[] {
  return Array.from({ length: count }, (_, i) => ({
    id: 900_000_000 + i,
    contestId: 4,
    creationTimeSeconds: Math.floor(Date.now() / 1000) + 1,
    problem: { contestId: 4, index: 'A', name: 'Watermelon', type: 'PROGRAMMING', tags: [] },
    author: { members: [{ handle: 'x' }], participantType: 'PRACTICE', ghost: false },
    programmingLanguage: 'C++23 (GCC 14-64, msys2)',
    verdict: 'TESTING',
    passedTestCount: 0,
    timeConsumedMillis: 0,
    memoryConsumedBytes: 0,
  }));
}

async function checkAnswer(theme: string, look: Case): Promise<void> {
  await setSettings({ theme, samplesBeforeSubmit: look.onSamples ?? false });
  let sent = 0;
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { page, pageErrors } = await openLabPage(lab.context, PROBLEM, theme, async (tab) => {
    const give = async (route: Route): Promise<void> => {
      if (look.answer === 'cut') await route.abort('connectionreset');
      else await route.fulfill(look.answer);
    };
    await tab.route('**/api/contest.status?*', async (route) => {
      if (!route.request().url().includes('handle=')) return route.fallback();
      await held;
      return route.fulfill(
        look.listed === 'closed'
          ? { status: 400, json: { status: 'FAILED', comment: 'contestId: not found' } }
          : { json: { status: 'OK', result: submissions(look.listed ?? 0) } },
      );
    });
    await tab.route('**/data/submitSource', (route) =>
      look.otherSource === null
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ json: { source: look.otherSource ?? CODE } }),
    );
    await tab.route('**/data/customtest', (route) => (look.onSamples ? give(route) : route.fallback()));
    await tab.route(/\/problem(set)?\//, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent++;
      return give(route);
    });
  });
  const name = `${theme}-${look.name}`;
  await page.locator(TEXT).fill(CODE);
  await page.locator(TEXT).press('Control+Enter');
  const isLookedFor = look.listed !== undefined;
  if (isLookedFor) {
    await page.locator(RESULT, { hasText: 'Codeforces may already have your code. Looking for it' }).waitFor();
    await page.locator(TEXT).press('Control+Enter');
    await settle(page);
    assert.equal(sent, 1, `${name}: a press while it looks sends nothing`);
    if (look.name === 'found' || look.name === 'absent') await shoot(page, `${name}-looking`);
    release();
  }
  await page.locator(RESULT, { hasText: look.says }).waitFor({ timeout: 40_000 });
  await settle(page);
  await shoot(page, name);
  assert.equal(sent, look.onSamples ? 0 : 1, `${name}: one press, one submit`);
  assert.equal(await page.locator(TEXT).inputValue(), CODE, `${name}: the code stays`);
  const links = await page.locator(`${RESULT} a`).evaluateAll((all) => all.map((link) => link.getAttribute('href')));
  if (look.name !== 'too-many') assert.equal(links.length, 1, `${name}: one way on`);
  assert.deepEqual(pageErrors, [], name);
  if (look.otherSource !== undefined) await checkInView(page, theme, name);
  console.log(`${name}: ${(await page.locator(RESULT).innerText()).replaceAll('\n', ' ')} ${links.join(' ')}`);
  if (look.otherSource !== undefined) await checkNothingWasTaken(page, name, () => sent);
  await page.close();
  // A followed submission would keep every next page asking for its verdict.
  await forgetTheSubmit();
}

async function checkEditor(): Promise<void> {
  await setSettings({ theme: 'overclock-dark', samplesBeforeSubmit: false });
  const { page } = await openLabPage(lab.context, PROBLEM, 'overclock-dark');
  let sent = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/problem')) sent++;
  });
  const text = page.locator(TEXT);
  const value = (): Promise<string> => text.inputValue();
  const file = Array.from({ length: 2400 }, (_, i) => `\tint v${String(i)} = a<b && "&lt;";  `).join('\r\n');
  await text.fill(CODE);
  const started = Date.now();
  await page
    .locator('.oc-submit input[type=file]')
    .setInputFiles({ name: 'a.cpp', mimeType: 'text/plain', buffer: Buffer.from(file) });
  await page.waitForFunction(
    ([selector, end]) => document.querySelector<HTMLTextAreaElement>(selector ?? '')?.value.endsWith(end ?? ''),
    [TEXT, 'v2399 = a<b && "&lt;";  '],
  );
  const tookMs = Date.now() - started;
  console.log(`open file: ${String(file.length)} bytes in ${String(tookMs)} ms`);
  assert.ok(tookMs < 3000, 'a file near 64 KB opens at once');
  assert.equal(await value(), file.replaceAll('\r\n', '\n'));
  await text.press('ControlOrMeta+z');
  assert.equal(await value(), CODE, 'undo after Open file');

  await text.fill('a\nb\n\nc');
  await text.press('ControlOrMeta+a');
  await text.press('Tab');
  assert.equal(await value(), '    a\n    b\n\n    c', 'Tab over lines');
  await text.press('Shift+Tab');
  assert.equal(await value(), 'a\nb\n\nc', 'Shift Tab over lines, so the selection was kept');
  await text.press('ControlOrMeta+z');
  assert.equal(await value(), '    a\n    b\n\n    c', 'undo of Shift Tab');
  await text.press('ControlOrMeta+z');
  assert.equal(await value(), 'a\nb\n\nc', 'undo of Tab');

  const session = await page.context().newCDPSession(page);
  await text.fill('');
  await session.send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 });
  for (const modifiers of [0, 2])
    await session.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 229,
      modifiers,
    });
  await settle(page);
  assert.equal(await value(), 'にほん', 'Enter while composing adds no line');
  assert.equal(sent, 0, 'Ctrl Enter while composing sends nothing');
  await session.send('Input.insertText', { text: '日本' });

  await text.fill(CODE);
  await page.locator('.oc-submit').press('z');
  await page.locator('html[data-oc-zen~="strip"]').waitFor();
  await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'pasted\ncode');
    (document.activeElement as HTMLElement | null)?.blur();
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  assert.equal(await value(), 'pasted\ncode');
  assert.equal(await text.isVisible(), false, 'the editor of the strip stays closed');
  if (pictures) await page.screenshot({ path: join(pictures, 'zen-pasted.png') });
  await page.getByRole('button', { name: 'Open the editor' }).click();
  await text.press('ControlOrMeta+z');
  assert.equal(await value(), CODE, 'undo after a paste in Zen');

  await text.press('End');
  await text.pressSequentially('// last');
  const typed = await value();
  await page.goto('about:blank');
  const again = await openLabPage(lab.context, PROBLEM, 'overclock-dark');
  assert.equal(await again.page.locator(TEXT).inputValue(), typed, 'the last typing is saved on leaving');
  await again.page.close();
}

try {
  await checkEditor();
  for (const theme of ['overclock-dark', 'overclock-light', 'classic'])
    for (const look of CASES) await checkAnswer(theme, look);
  console.log(JSON.stringify({ ok: true, build }));
} catch (error) {
  for (const [index, page] of lab.context.pages().entries())
    if (pictures) await page.screenshot({ path: join(pictures, `failed-${String(index)}.png`) });
  throw error;
} finally {
  await lab.close();
}
