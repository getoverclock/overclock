/**
 * Checks parts that once did not fit (D206), in Overclock Dark and Light: at 360 px the Friends page shows the whole
 * value of Group and Sort, a formula of a statement ends inside its paragraph, "Questions about problems" keeps clear
 * of "Ask a question" and no field of the settings ends past the column; the test tabs of Bench and the theme lists of
 * the popup have a bar that says that they scroll, and a theme list ends on a whole row; every sheet that covers the
 * page dims it as a dialog does; in forced colors the profile card shows its whole title and the bar under the rating; Classic loads no rank emblem.
 * Exits with an error when one of them does not hold.
 *
 * pnpm exec tsx tools/lab/checks/fit.mts <lab build> [folder for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { saveSettings } from '../bar-style';
import { ensureMirror, launchLab, openLabPage, openPopup } from '../browser';

const THEMES = ['overclock-dark', 'overclock-light'] as const;
/** The room between two texts on one line that a reader sees as a gap. */
const TEXT_GAP = 8;

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (out) mkdirSync(out, { recursive: true });

const fails: string[] = [];
let checks = 0;
const expect = (where: string, isRight: boolean, seen: unknown): void => {
  checks++;
  if (!isRight) fails.push(`${where}: ${JSON.stringify(seen).slice(0, 300)}`);
};

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 360, height: 900 },
  scale: out ? 2 : 1,
  keepProfile: false,
  userSettings: false,
  pageScrollbars: true,
});

async function onPage(
  name: string,
  path: string,
  theme: string,
  width: number,
  check: (page: Page) => Promise<void>,
): Promise<void> {
  const { page } = await openLabPage(lab.context, path, theme, (blank) =>
    blank.setViewportSize({ width, height: 900 }),
  );
  await check(page);
  if (out) await page.screenshot({ path: join(out, `${name}-${theme}-${String(width)}.png`) });
  await page.close();
}

const backdropOf = (page: Page, selector: string): Promise<{ sheet: string; scrim: string }> =>
  page.evaluate((sheet) => {
    const ruler = document.createElement('i');
    ruler.style.color = 'var(--site-scrim)';
    document.body.append(ruler);
    const scrim = getComputedStyle(ruler).color;
    ruler.remove();
    const dialog = document.querySelector(sheet);
    return { sheet: dialog ? getComputedStyle(dialog, '::backdrop').backgroundColor : 'no sheet', scrim };
  }, selector);

async function checkPopup(theme: (typeof THEMES)[number] | 'auto'): Promise<void> {
  const { page } = await openPopup(lab.context, theme, 'dark');
  await page.setViewportSize({ width: 360, height: 600 });
  await page.waitForTimeout(300);
  const readLists = () =>
    page.locator('.oc-themes').evaluateAll((lists) =>
      lists.map((list) => {
        const row = list.querySelector<HTMLElement>('.oc-theme')?.offsetHeight ?? 0;
        const { paddingTop, paddingBottom } = getComputedStyle(list);
        const rows = (list.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)) / row;
        const offset = (list.scrollTop / row) % 1;
        return {
          rows,
          offset,
          scrolls: list.scrollHeight > list.clientHeight + 1,
          bar: (list as HTMLElement).offsetWidth - list.clientWidth,
        };
      }),
    );
  if (theme === 'auto') await page.locator('.oc-themepick').first().click();
  await page.waitForTimeout(200);
  const lists = await readLists();
  expect(`popup ${theme}: a theme list is drawn`, lists.length > 0, lists);
  expect(
    `popup ${theme}: a theme list shows whole rows, two or more`,
    lists.every(
      ({ rows, offset }) =>
        rows > 1.9 && Math.abs(rows - Math.round(rows)) < 0.02 && Math.min(offset, 1 - offset) < 0.05,
    ),
    lists,
  );
  expect(
    `popup ${theme}: a list that scrolls has a bar`,
    lists.every(({ scrolls, bar }) => !scrolls || bar >= 4),
    lists,
  );
  const height = await page.evaluate(() => document.body.getBoundingClientRect().height);
  expect(`popup ${theme}: at most 600 px tall`, height <= 600, height);
  if (out) await page.screenshot({ path: join(out, `popup-${theme}.png`) });
  await page.close();
}

try {
  for (const theme of THEMES) {
    await saveSettings(lab.context, { problemLayout: 'column' });
    await onPage('friends', '/friends', theme, 360, async (page) => {
      const cut = await page.locator('.oc-friends-choice__value').evaluateAll((values) =>
        values.map((value) => ({
          text: value.textContent,
          cut: value.scrollWidth - value.clientWidth,
          pastWindow: Math.max(0, value.getBoundingClientRect().right - innerWidth),
        })),
      );
      const isWhole = cut.length === 2 && cut.every((value) => value.cut <= 0 && value.pastWindow === 0);
      expect(`${theme}: Group and Sort show their whole value`, isWhole, cut);
    });
    await onPage('formula', '/contest/2294/problem/A', theme, 360, async (page) => {
      await page.locator('.problem-statement .MathJax').first().waitFor({ state: 'attached' });
      await page.waitForTimeout(1500);
      const formulas = await page.locator('.problem-statement .MathJax').evaluateAll((nodes) =>
        nodes.map((node) => {
          const line = node.closest('p, li, td, div')?.getBoundingClientRect().right ?? 0;
          return { text: node.textContent.slice(0, 30), past: Math.round(node.getBoundingClientRect().right - line) };
        }),
      );
      const wide = formulas.filter(({ past }) => past > 0);
      expect(`${theme}: every formula ends inside its paragraph`, formulas.length > 10 && wide.length === 0, wide);
      const head = await page.locator('.oc-submit .oc-editor-card__head').evaluate((node) => {
        const { right } = node.getBoundingClientRect();
        const boxes = [
          ...node.querySelectorAll('.oc-editor-card__title, .oc-editor-card__sub, .oc-editor-card__tools *'),
        ]
          .filter((part) => part.localName === 'svg' || (part.childElementCount === 0 && !part.closest('svg')))
          .filter((part) => part.checkVisibility() && part.getBoundingClientRect().width > 1)
          .map((part) => part.getBoundingClientRect());
        const touching = boxes.filter((a, index) =>
          boxes
            .slice(index + 1)
            .some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1),
        );
        return {
          parts: boxes.length,
          touching: touching.length,
          past: boxes.filter((box) => box.right > right).length,
        };
      });
      const isClear = head.parts > 2 && head.touching === 0 && head.past === 0;
      expect(`${theme}: the parts of the head of the code box do not cover each other`, isClear, head);
      if (out)
        await page
          .locator('[data-oc-wide-formula]')
          .first()
          .scrollIntoViewIfNeeded({ timeout: 1000 })
          .catch(() => undefined);
    });
    await onPage('questions', '/contest/2294', theme, 360, async (page) => {
      const gap = await page.evaluate(() => {
        const link = document.querySelector('a.ask-question-link');
        const box = link?.parentElement;
        const words = document.createTreeWalker(document.querySelector('#pageContent') ?? document.body, 4);
        while (words.nextNode() && !words.currentNode.textContent?.includes('Questions about problems'));
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        const parts = [...(box?.children ?? [])].filter((part) => part.checkVisibility());
        return (
          Math.min(...parts.map((part) => part.getBoundingClientRect().left)) - range.getBoundingClientRect().right
        );
      });
      expect(`${theme}: the title of the questions keeps clear of the link`, gap >= TEXT_GAP, gap);
      if (out) await page.locator('a.ask-question-link').scrollIntoViewIfNeeded();
    });
    await onPage('settings', '/settings/general', theme, 360, async (page) => {
      const past = await page
        .locator('#settings-form input:not([type="hidden"])')
        .evaluateAll((fields) => fields.map((field) => Math.round(field.getBoundingClientRect().right - innerWidth)));
      expect(`${theme}: no field of the settings passes the window`, past.length > 0 && Math.max(...past) < 0, past);
      // The saved page holds the photo and the address of a person, so no picture shows them.
      await page.evaluate(() => {
        for (const field of document.querySelectorAll<HTMLInputElement>('#settings-form input')) field.value = '';
        for (const photo of document.querySelectorAll<HTMLElement>('.userbox img')) photo.style.visibility = 'hidden';
      });
    });
    await onPage('notes-sheet', '/problemset', theme, 1440, async (page) => {
      await page.keyboard.press('ControlOrMeta+k');
      await page.locator('dialog.oc-palette[open]').waitFor();
      await page.keyboard.type('Notes');
      await page.locator('dialog.oc-palette [role="option"]').filter({ hasText: 'Notes' }).first().click();
      await page.locator('dialog.oc-sheet[open]:has(.oc-notes)').waitFor();
      await page.waitForTimeout(400);
      const seen = await backdropOf(page, 'dialog.oc-sheet[open]');
      expect(`${theme}: the Notes sheet dims the page with the scrim`, seen.sheet === seen.scrim, seen);
    });
    await onPage('credits-sheet', '/problemset', theme, 1440, async (page) => {
      await page.locator('.oc-tools > .oc-bar__icon-button').click();
      await page.locator('.oc-settings-panel[open]').waitFor();
      await page.waitForTimeout(300);
      const panel = await backdropOf(page, 'dialog.oc-settings-panel');
      expect(`${theme}: Customize dims nothing`, panel.sheet === 'rgba(0, 0, 0, 0)', panel);
      await page.getByRole('button', { name: 'Logo credits' }).click();
      await page.locator('dialog.oc-sheet[open]:not(.oc-settings-panel)').waitFor();
      await page.waitForTimeout(400);
      const seen = await backdropOf(page, 'dialog.oc-sheet[open]:not(.oc-settings-panel)');
      expect(`${theme}: the Logo credits sheet dims the page with the scrim`, seen.sheet === seen.scrim, seen);
    });
    await saveSettings(lab.context, { problemLayout: 'bench' });
    await onPage('bench', '/contest/2294/problem/A', theme, 1440, async (page) => {
      const tabs = page.locator('.oc-tests__tabs');
      await tabs.waitFor();
      // Few saved problems have many tests, so the row gets copies of its first tab.
      const row = await tabs.evaluate((node) => {
        const first = node.querySelector<HTMLElement>('.oc-tests__tab');
        const before = { top: first?.offsetTop, bar: (node as HTMLElement).offsetHeight - node.clientHeight };
        for (let copy = 0; first && copy < 30; copy++) node.append(first.cloneNode(true));
        const { maskImage } = getComputedStyle(node);
        return {
          before,
          after: { top: first?.offsetTop, bar: (node as HTMLElement).offsetHeight - node.clientHeight },
          scrolls: node.scrollWidth > node.clientWidth,
          tabHeight: first?.offsetHeight,
          maskImage,
        };
      });
      const isRight = row.scrolls && row.before.bar === 0 && row.after.bar >= 2 && row.before.top === row.after.top;
      expect(`${theme}: test tabs that do not fit have a bar and stay in place`, isRight, row);
    });
  }
  for (const card of ['standard', 'player']) {
    const path = `/profile/oc_lab_master#oc-pc=${card}`;
    await onPage(`forced-colors-${card}`, path, 'overclock-dark', 1440, async (page) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await page.waitForTimeout(500);
      const title = page.locator('.oc-rank-hero-title, .oc-card-title').first();
      const shown = await title.screenshot();
      await page.locator('.oc-rank-hero-rating').evaluate((node) => {
        node.style.visibility = 'hidden';
      });
      const isWhole = shown.equals(await title.screenshot());
      expect(`forced colors, ${card}: the rating covers no part of the title`, isWhole, isWhole);
      const parts = await page
        .locator('.oc-rank-ladder-band, .oc-card-progress-bar, .oc-card-progress-fill')
        .evaluateAll((nodes) => [
          // Forced colors keep the alpha of a background, so only red, green and blue tell two parts apart.
          ...new Set(
            nodes.map((node) =>
              getComputedStyle(node)
                .backgroundColor.match(/[\d.]+/g)
                ?.slice(0, 3)
                .join(' '),
            ),
          ),
        ]);
      expect(`forced colors, ${card}: the bar under the rating shows its parts`, parts.length > 1, parts);
    });
  }
  for (const theme of ['overclock-light', 'classic']) {
    const asked: string[] = [];
    const { page } = await openLabPage(lab.context, '/profile/oc_lab_master', theme, async (blank) => {
      const devtools = await lab.context.newCDPSession(blank);
      await devtools.send('Network.enable');
      devtools.on('Network.requestWillBeSent', ({ request }) => {
        if (request.url.includes('/ranks/')) asked.push(request.url);
      });
    });
    await page.waitForTimeout(1500);
    const isRight = theme === 'classic' ? asked.length === 0 : asked.length > 0;
    expect(`${theme}: a profile loads rank emblems only where it shows them`, isRight, asked);
    await page.close();
  }
  await saveSettings(lab.context, { problemLayout: 'column' });
  for (const theme of [...THEMES, 'auto'] as const) await checkPopup(theme);
} finally {
  await lab.close();
}
if (fails.length > 0) process.exitCode = 1;
console.log(JSON.stringify({ ok: fails.length === 0, build, checks, fails }, null, 2));
