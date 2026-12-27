/**
 * Checks submitting from VS Code in a real browser, with a stand-in for the router of cph-ng on this machine: nothing
 * connects while the switch is off, the switch and the port in Customize connect, code for an open problem shows as a
 * card and as text, only a real press sends it, and it sends exactly one POST, which the mirror refuses with 403. A
 * newer code replaces an older one, Cancel sends nothing, a flood opens one tab and takes the focus once, and the connection ends with the last tab and with the switch.
 * Exits with an error at the first part that fails.
 *
 * pnpm exec tsx tools/lab/checks/editor-submit.mts <lab build> [theme] [directory for pictures] [--port <number>]
 * A port where nothing listens must make it fail.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { LAB_USAGE_HOST } from '../../build/usage-server';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { startEditorRouter } from '../editor-router';

const PROBLEM = '/problemset/problem/4/A';
/** The same problem as its contest page names it, so the check also covers that the two count as one. */
const ADDRESS = 'https://codeforces.com/contest/4/problem/A';
const CODE = '#include <bits/stdc++.h>\nint main() { /* <img src=x onerror="document.title=1"> */ }\n';
const NEWER = `${CODE}// newer\n`;
const CARD = '.oc-from-editor';
/** Longer than the time a card keeps Submit off, and shorter than the gap between two submissions. */
const SETTLE_MS = 1300;
/** The gap between two opened tabs and between two submissions, with a margin. */
const TAB_AND_SUBMIT_GAP_MS = 10_500;
/** What a Codeforces page posts by itself, with or without Overclock. */
const OWN_POSTS = new Set(['/data/apv', '/data/update-online']);

const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' } } });
const [build, theme = 'overclock-dark', pictures] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

async function until(what: string, isTrue: () => boolean | Promise<boolean>, limitMs = 8000): Promise<void> {
  const end = Date.now() + limitMs;
  while (!(await isTrue())) {
    if (Date.now() > end) assert.fail(`${what}: not within ${String(limitMs)} ms`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const router = await startEditorRouter();
await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
const posts: string[] = [];
lab.context.on('request', (request) => {
  const { hostname, pathname } = new URL(request.url());
  // The usage counts of a lab build go to a name that leads nowhere.
  if (request.method() !== 'POST' || hostname === LAB_USAGE_HOST || OWN_POSTS.has(pathname)) return;
  posts.push(pathname);
});
const shoot = async (page: Page, name: string): Promise<void> => {
  if (pictures) await page.screenshot({ path: join(pictures, `${theme}-${name}.png`) });
};

async function openCustomize(page: Page): Promise<ReturnType<Page['locator']>> {
  await page.keyboard.press('Control+k');
  await page.locator('.oc-palette input').fill('>Submit from VS Code');
  await page.locator('.oc-palette__item', { hasText: 'Submit from VS Code' }).first().click();
  const row = page.locator('.oc-settings__row', { hasText: 'Submit from VS Code' });
  await row.waitFor();
  return row;
}

try {
  const worker = lab.context.serviceWorkers()[0] ?? (await lab.context.waitForEvent('serviceworker'));
  // The samples would need Codeforces' custom test. How a submit waits for them has its own tests.
  await worker.evaluate(async (look) => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { sync: { set(items: object): Promise<void> } } };
    };
    await chrome.storage.sync.set({ settings: { theme: look, samplesBeforeSubmit: false } });
  }, theme);

  const { page, pageErrors } = await openLabPage(lab.context, PROBLEM, theme);
  const before = await page.locator('.oc-submit').boundingBox();
  await page.waitForTimeout(1000);
  assert.deepEqual(router.browsers(), [], 'nothing connects while the switch is off');
  assert.equal(await page.locator(CARD).count(), 0);

  // The switch and the port.
  const row = await openCustomize(page);
  const state = page.locator('.oc-settings__row', { hasText: 'Port and connection' });
  assert.equal(await state.isVisible(), false, 'no port while the switch is off');
  await row.locator('.oc-switch').click();
  const port = page.getByLabel('Port of cph-ng');
  await port.fill(values.port ?? String(router.port));
  await port.press('Tab');
  await until('the worker connects', () => router.browsers().length === 1);
  assert.match(router.browsers()[0] ?? '', /^chrome-extension:\/\//, 'the worker connects, not the page');
  await state.getByText('Connected. Submissions from VS Code come to this browser.').waitFor();
  assert.equal(await state.getByRole('button').count(), 0, 'nothing to take over while submissions come here');
  assert.deepEqual(router.heard, [], 'Overclock says nothing by itself, setActive included');
  await shoot(page, 'row');
  await page.keyboard.press('Escape');
  const after = await page.locator('.oc-submit').boundingBox();
  assert.deepEqual(after, before, 'the switch alone moves nothing on the page');

  // An address outside Codeforces' problems.
  router.submit({ url: 'https://codeforces.com.example.org/contest/4/problem/A', sourceCode: CODE });
  await page.locator('.oc-toast', { hasText: 'does not belong to a problem' }).waitFor();
  assert.equal(await page.locator(CARD).count(), 0, 'a wrong address shows no card');

  // The card: text, and no press but a real one.
  router.submit({ url: ADDRESS, sourceCode: CODE });
  const card = page.locator(CARD);
  await card.waitFor();
  const submit = card.getByRole('button', { name: 'Submit' });
  assert.equal(await submit.isDisabled(), true, 'Submit is off at first');
  await shoot(page, 'card');

  // The card takes the focus by itself, so its own edge shows it: a ring around the edge made two outlines.
  const edge = (): Promise<{ line: string; radius: string; color: string; hasFocus: boolean }> =>
    card.evaluate((root) => {
      const { outlineStyle, borderRadius, borderColor } = getComputedStyle(root);
      return {
        line: outlineStyle,
        radius: borderRadius,
        color: borderColor,
        hasFocus: root.matches(':focus-visible'),
      };
    });
  const focused = await edge();
  assert.equal(focused.hasFocus, true, 'the card has the focus when it comes');
  assert.equal(focused.line, 'none', 'no ring lies around the edge of the card');
  await page.waitForTimeout(SETTLE_MS);
  const ringed: string[] = [];
  for (let press = 0; press < 4; press++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const on = document.activeElement;
      const ring = on ? getComputedStyle(on) : null;
      const isDrawn = ring !== null && (ring.outlineStyle !== 'none' || ring.boxShadow !== 'none');
      return { isInCard: on?.closest('.oc-from-editor') !== null, name: on?.textContent ?? '', isDrawn };
    });
    if (at.isInCard) assert.equal(at.isDrawn, true, `Tab draws no ring on ${at.name}`);
    if (at.isInCard) ringed.push(at.name);
    if (at.name === 'Submit') await shoot(page, 'card-tab');
  }
  assert.deepEqual(ringed.slice(-3), ['Show code', 'Cancel', 'Submit'], 'Tab goes through the buttons of the card');
  const left = await edge();
  assert.equal(focused.radius, left.radius, 'the focus changes the roundness of the card');
  assert.notEqual(focused.color, left.color, 'the edge does not show that the card has the focus');
  assert.equal(await submit.isEnabled(), true);
  await card.getByRole('button', { name: 'Show code' }).click();
  assert.equal(await card.locator('.oc-from-editor__code').textContent(), CODE);
  assert.equal(await card.locator('img[src="x"]').count(), 0, 'code never becomes markup');
  await shoot(page, 'card-code');
  await submit.evaluate((button: HTMLButtonElement) => {
    button.click();
  });
  await page.waitForTimeout(500);
  assert.deepEqual(posts, [], 'a click made by a script sends nothing');
  assert.equal(await card.count(), 1);

  // Newer code takes the place of the older one, and Cancel sends nothing.
  router.submit({ url: ADDRESS, sourceCode: NEWER });
  await card.getByText('Newer code from your editor.').waitFor();
  assert.equal(await card.getByRole('button', { name: 'Submit' }).isDisabled(), true, 'Submit is off again');
  await shoot(page, 'card-newer');
  await card.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await card.count(), 0);
  assert.equal(await page.locator('.oc-editor__text').inputValue(), '', 'Cancel leaves the box as it was');

  // One press, one POST.
  router.submit({ url: ADDRESS, sourceCode: CODE });
  await card.waitFor();
  await page.waitForTimeout(SETTLE_MS);
  await submit.dblclick();
  await page.locator('.oc-result', { hasText: 'did not accept the submission (HTTP 403)' }).waitFor();
  await page.waitForTimeout(1500);
  assert.equal(posts.length, 1, `one POST, not ${posts.join(', ')}`);
  assert.equal(await card.count(), 0);
  assert.equal(await page.locator('.oc-editor__text').inputValue(), CODE);
  await shoot(page, 'refused');

  // The next one within 10 seconds waits.
  router.submit({ url: ADDRESS, sourceCode: NEWER });
  await card.waitFor();
  await page.waitForTimeout(SETTLE_MS);
  await submit.click();
  await card.getByText(/Submit again in \d+ seconds?\./).waitFor();
  assert.equal(posts.length, 1);
  await card.getByRole('button', { name: 'Cancel' }).click();

  // A flood: after the last answer one tab opens, comes to the front once, and its card still takes a press.
  await page.waitForTimeout(TAB_AND_SUBMIT_GAP_MS);
  const tabsBefore = lab.context.pages().length;
  await worker.evaluate(() => {
    const { chrome, counts } = globalThis as unknown as {
      chrome: { tabs: { onActivated: { addListener(listener: () => void): void } } };
      counts: { activated: number };
    };
    Object.assign(globalThis, { counts: counts ?? { activated: 0 } });
    chrome.tabs.onActivated.addListener(() => {
      (globalThis as unknown as { counts: { activated: number } }).counts.activated++;
    });
  });
  const activations = (): Promise<number> =>
    worker.evaluate(() => (globalThis as unknown as { counts: { activated: number } }).counts.activated);
  for (let sent = 0; sent < 50; sent++) {
    router.submit({
      url: `https://codeforces.com/contest/${String(sent % 5 ? 100 + sent : 1)}/problem/A`,
      sourceCode: CODE,
    });
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(4000);
  assert.equal(lab.context.pages().length, tabsBefore + 1, 'a flood opens one tab');
  assert.equal(await activations(), 1, 'a flood takes the focus once');
  const flooded = lab.context.pages().at(-1);
  assert.ok(flooded);
  await page.bringToFront();
  const activatedByCheck = await activations();
  router.submit({ url: 'https://codeforces.com/contest/300/problem/A', sourceCode: CODE });
  await page.locator('.oc-toast', { hasText: 'waits in another tab' }).waitFor();
  assert.equal(await activations(), activatedByCheck, 'the person stays on the tab they chose');
  await flooded.close();

  // The connection ends with the last tab and comes back with the next.
  const other = await lab.context.newPage();
  await page.close();
  await until('the last Codeforces tab closes the connection', () => router.browsers().length === 0);
  const again = await openLabPage(lab.context, PROBLEM, theme);
  await until('a new tab connects', () => router.browsers().length === 1);
  await other.close();
  await (await openCustomize(again.page)).locator('.oc-switch').click();
  await until('the switch closes the connection', () => router.browsers().length === 0);
  assert.equal(posts.length, 1, 'the flood sent nothing');
  assert.deepEqual([...pageErrors, ...again.pageErrors], []);
  assert.deepEqual(router.heard, []);
  console.log(JSON.stringify({ ok: true, build, theme, posts }));
} catch (error) {
  for (const [index, page] of lab.context.pages().entries()) await shoot(page, `failed-${String(index)}`);
  throw error;
} finally {
  await lab.close();
  await router.close();
}
