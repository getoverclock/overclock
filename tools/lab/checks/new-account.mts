/**
 * The profile and the main pages for an account of this week (tools/lab/new-account.ts): never submitted, and one
 * rated contest with six solved problems. Each profile is judged as its owner sees it and as another person sees it, in
 * Dark and Light, at 1366 and 390 px. It fails when the activity has no button for its look and colours, when that
 * button stands over another control or its panel leaves the window, when a picked colour does not reach the calendar,
 * when the card does not offer what fits its owner, when two rating ranges show as pressed, when a person who solved
 * nothing gets a bare chart or a high empty section, when the bar keeps room for a rating that does not exist, and on a
 * page error, a page wider than the window or a number that could not be computed.
 *
 * pnpm lab derive-profiles && pnpm exec tsx tools/lab/checks/new-account.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { launchLab, openLabPage, type PageLoad } from '../browser';
import { NEW_ACCOUNTS, openAsNewAccount, seenPath } from '../new-account';

const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const PAGES = ['/', '/contests', '/ratings', '/friends', '/problemset/problem/4/A', '/problemset', '/contest/2294'];
const COLOUR = 'violet';
const PANEL = '#oc-activity-style';

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

const read = (page: Page) =>
  page.evaluate(() => {
    // A named inner function would make tsx add a helper that does not exist in the page.
    const shown = [...document.querySelectorAll<HTMLElement>('body *')].filter((node) => node.checkVisibility());
    const button = shown.filter((node) => node.matches('.oc-activity-button'))[0]?.getBoundingClientRect();
    const others = shown.filter((node) =>
      node.matches('.oc-heat-head-title, .oc-heat-head-sub, select[name="yearSelect"], #showPrivateActivity'),
    );
    return {
      hasButton: Boolean(button),
      covers: others
        .filter((node) => {
          const box = node.getBoundingClientRect();
          return (
            button &&
            button.left < box.right &&
            box.left < button.right &&
            button.top < box.bottom &&
            box.top < button.bottom
          );
        })
        .map((node) => node.className || node.id),
      hasCustomize:
        shown.filter((node) => node.matches('.oc-profile-hero-actions [aria-label="Customize profile"]')).length > 0,
      hasFollow:
        shown.filter((node) =>
          node.matches('.oc-profile-hero-actions [aria-pressed], .oc-profile-hero-actions a[href*="usertalk"]'),
        ).length > 0,
      canRemovePhoto: document.querySelector('.oc-pc-menu')?.textContent.includes('Remove photo') ?? false,
      pressed: shown.filter((node) => node.matches('.oc-range-seg > button[aria-pressed="true"]')).length,
      bars: shown.filter((node) => node.matches('.oc-bars')).length,
      solved: document.querySelector('[data-sec="solved"]')?.textContent ?? '',
      high: ['contests', 'upsolve', 'solved'].filter(
        (id) => (document.querySelector(`.oc-part[data-sec="${id}"]`)?.getBoundingClientRect().height ?? 0) > 120,
      ),
      account: document.querySelector('.oc-account')?.getBoundingClientRect().width ?? 999,
    };
  });

async function judgePage({ page, pageErrors }: PageLoad, where: string): Promise<void> {
  const { over, odd } = await page.evaluate(() => ({
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    odd: /\b(?:NaN|undefined|null)\b/.exec(document.querySelector<HTMLElement>('#pageContent')?.innerText ?? '')?.[0],
  }));
  expect(pageErrors.length === 0, `${where}: ${pageErrors.join('; ')}`);
  expect(over <= 0, `${where}: the page is ${String(over)} px wider than the window`);
  expect(!odd, `${where}: the page says "${odd ?? ''}"`);
}

for (const width of [1366, 390]) {
  const { context, close } = await launchLab({
    build,
    viewport: { width, height: 768 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    for (const theme of ['overclock-dark', 'overclock-light']) {
      for (const [name, account] of Object.entries(NEW_ACCOUNTS)) {
        for (const isOwn of [true, false]) {
          const where = `${name}, ${isOwn ? 'own' : 'seen by another'}, ${theme}, ${String(width)} px`;
          const load = isOwn
            ? await openAsNewAccount(context, account, `/profile/${account.handle}`, theme)
            : await openLabPage(context, seenPath(account), theme);
          const { page } = load;
          await judgePage(load, where);
          const seen = await read(page);
          expect(seen.hasButton, `${where}: the activity has no button for its look and colours`);
          expect(seen.covers.length === 0, `${where}: the button stands over ${seen.covers.join(', ')}`);
          expect(seen.hasCustomize === isOwn, `${where}: Customize is ${seen.hasCustomize ? '' : 'not '}on the card`);
          expect(seen.hasFollow !== isOwn, `${where}: Message and Follow are wrong for this person`);
          expect(!seen.canRemovePhoto, `${where}: the menu removes a photo that is not there`);
          if (name === 'empty') {
            expect(seen.bars === 0, `${where}: a bare chart stands where nothing is solved`);
            expect(/stand here by rating|not submitted/.test(seen.solved), `${where}: the empty section says nothing`);
            expect(seen.high.length === 0, `${where}: ${seen.high.join(', ')} is high with nothing in it`);
            if (isOwn)
              expect(seen.account <= 60, `${where}: the bar keeps room for a rating (${String(seen.account)} px)`);
          } else expect(seen.pressed === 1, `${where}: ${String(seen.pressed)} rating ranges show as pressed`);
          if (seen.hasButton) {
            const button = page.locator('.oc-activity-button');
            await button.scrollIntoViewIfNeeded();
            await button.click();
            await page.locator(PANEL).waitFor({ state: 'visible' });
            await page.locator(`${PANEL} [data-value="${COLOUR}"]`).click();
            await page.waitForTimeout(250);
            const { inWindow, colour } = await page.evaluate((selector) => {
              const box = document.querySelector(selector)?.getBoundingClientRect();
              const frame = document.querySelector<HTMLElement>('._UserActivityFrame_frame');
              return {
                inWindow: box && box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
                colour: frame?.dataset.ocActivityColour,
              };
            }, PANEL);
            expect(Boolean(inWindow), `${where}: the panel leaves the window`);
            expect(colour === COLOUR, `${where}: the calendar is ${colour ?? 'without a colour'} after the pick`);
          }
          if (out) await page.screenshot({ path: join(out, `${where.replaceAll(/[, ]+/g, '-')}.png`) });
          await page.close();
        }
      }
    }
    for (const path of PAGES) {
      const load = await openAsNewAccount(context, NEW_ACCOUNTS.empty, path, 'overclock-dark');
      await judgePage(load, `${path}, ${String(width)} px`);
      await load.page.close();
    }
  } finally {
    await close();
  }
}

console.log(JSON.stringify({ ok: faults.length === 0, judged, faults }, null, 2));
if (faults.length) process.exitCode = 1;
