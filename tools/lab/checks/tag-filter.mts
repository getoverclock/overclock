/**
 * Uses the tag filter of the problemset as a person does, with the site's own scripts on the saved page: chooses tags
 * and a difficulty, presses Apply or Enter, and removes a tag again. Each address must be the one that Codeforces opens
 * for the same steps without Overclock, the opened page must show the tag, and its cross must take it away. In the
 * panel of the bar the tags, "Add tag" and "Apply" stand under each other from the left. Runs in Dark, Light and
 * Classic. Exits with an error on a fault.
 *
 * pnpm exec tsx tools/lab/checks/tag-filter.mts <lab build>
 *   [--themes overclock-dark,overclock-light,classic] [--out <folder for pictures>]
 */
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Locator, Page } from 'playwright';

import { ensureMirror, gotoLabPage, launchLab } from '../browser';
import { labOrigin } from '../paths';
import { openSavedLook, saveLook } from './saved-look.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    themes: { type: 'string', default: 'overclock-dark,overclock-light,classic' },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const PROBLEMSET = '/problemset';
/** The saved page of a filtered problemset, so the last step opens it for real. */
const TAGGED = '/problemset?tags=greedy';

interface Step {
  readonly name: string;
  readonly from: string;
  readonly tags: readonly string[];
  readonly difficulty?: readonly [from: string, to: string];
  readonly removes?: string;
  readonly by: 'Apply' | 'Enter';
}

const STEPS: readonly Step[] = [
  { name: 'one tag', from: PROBLEMSET, tags: ['greedy'], by: 'Apply' },
  { name: 'two tags from 1500', from: PROBLEMSET, tags: ['dp', 'math'], difficulty: ['1500', ''], by: 'Apply' },
  { name: 'one of two tags', from: PROBLEMSET, tags: ['combine-tags-by-or', 'dp', 'math'], by: 'Apply' },
  { name: 'a tag and a range by Enter', from: PROBLEMSET, tags: ['dp'], difficulty: ['1500', '1900'], by: 'Enter' },
  { name: 'one more tag', from: TAGGED, tags: ['dp'], by: 'Apply' },
  { name: 'the tag removed', from: TAGGED, tags: [], removes: 'greedy', by: 'Apply' },
];

interface Run {
  /** The address that each step opens, or what a person could not do. */
  readonly addresses: ReadonlyMap<string, string>;
  /** The tags in view on the page that the first step opened. */
  readonly shown: string;
  /** What stands far from its neighbour in the panel of the bar. */
  readonly apart: readonly string[];
}

const addressOf = (url: string): string => {
  const { pathname, search } = new URL(url);
  return decodeURIComponent(pathname + search);
};

/** Opens the panel of the bar that holds `field`. Without a bar everything is in view already. */
async function reveal(page: Page, field: Locator): Promise<void> {
  if (await field.isVisible()) return;
  const menu = page.locator('.oc-filter-bar__control--menu').filter({ has: field });
  if (await menu.count()) await menu.locator('.oc-filter-bar__trigger').click({ timeout: 3000 });
}

const chip = (page: Page, tag: string): Locator => page.locator(`._FilterByTagsFrame_tagBox [data-name="${tag}"]`);

async function fillIn(page: Page, step: Step): Promise<void> {
  const patience = { timeout: 3000 };
  if (step.removes) {
    await reveal(page, chip(page, step.removes));
    // Overclock draws a line icon beside the hidden image of the site.
    await chip(page, step.removes).locator('img, .oc-ico').filter({ visible: true }).first().click(patience);
  }
  for (const tag of step.tags) {
    const list = page.locator('._FilterByTagsFrame_addTag select');
    const add = page.locator('._FilterByTagsFrame_addTagLink');
    if (!(await list.isVisible())) {
      await reveal(page, add);
      if (await add.isVisible()) await add.click(patience);
      await reveal(page, list);
    }
    await list.selectOption(tag, patience);
    await chip(page, tag).waitFor(patience);
  }
  if (!step.difficulty && step.by === 'Apply') return;
  for (const [at, field] of ['minDifficulty', 'maxDifficulty'].entries()) {
    const input = page.locator(`input[name="${field}"]`);
    await reveal(page, input);
    await input.fill(step.difficulty?.[at] ?? '', patience);
  }
}

async function apply(page: Page, { by }: Step): Promise<void> {
  if (by === 'Enter') {
    await page.locator('input[name="maxDifficulty"]').press('Enter');
    return;
  }
  const button = page.locator('.oc-filter-bar__apply, ._FilterByTagsFrame_button input').filter({ visible: true });
  if (!(await button.count())) await reveal(page, page.locator('._FilterByTagsFrame_tagBoxes'));
  await button.first().click({ timeout: 3000 });
}

/** Text for the page. The rows of a panel are 8 px apart, and a text button has 10 px of its own on the left. */
const APART = `(() => {
  const parts = [
    ['the tags', '._FilterByTagsFrame_tagBox:not(._FilterByTagsFrame_tagBoxPrototype)'],
    ['Add tag', '._FilterByTagsFrame_addTagLink'],
    ['Apply', '.oc-filter-bar__panel .oc-filter-bar__apply, .oc-filter-bar__panel ._FilterByTagsFrame_button input'],
  ].map(([name, selector]) => {
    const node = [...document.querySelectorAll(selector)].filter((one) => one.checkVisibility()).at(-1);
    return { name, box: node?.getBoundingClientRect() };
  });
  return parts.flatMap(({ name, box }, at) => {
    if (!box) return [name + ' is not in view'];
    const before = parts[at - 1]?.box;
    if (!before) return [];
    const [down, right] = [box.top - before.bottom, box.left - before.left];
    return down < 0 || down > 16 || Math.abs(right) > 12
      ? [name + ' stands ' + Math.round(down) + ' px under and ' + Math.round(right) + ' px beside ' + parts[at - 1].name]
      : [];
  });
})()`;

async function run(open: (path: string) => Promise<Page>, picture?: string): Promise<Run> {
  const addresses = new Map<string, string>();
  let shown = '';
  let apart: string[] = [];
  for (const [at, step] of STEPS.entries()) {
    const page = await open(step.from);
    try {
      await fillIn(page, step);
      const asked = page.waitForRequest((request) => request.isNavigationRequest(), { timeout: 5000 });
      await Promise.all([asked, apply(page, step)]);
      addresses.set(step.name, addressOf((await asked).url()));
      if (at === 0) {
        await page.waitForLoadState('load');
        await page.waitForTimeout(1500);
        const box = page.locator('._FilterByTagsFrame_tagBox');
        const label = page
          .locator('.oc-filter-bar__control--menu')
          .filter({ has: box })
          .locator('.oc-filter-bar__value');
        if (picture) await page.screenshot({ path: picture });
        const inBar = (await label.count()) ? await label.first().innerText() : null;
        await reveal(page, box.first());
        const inView = (await box.filter({ visible: true }).allInnerTexts()).map((text) => text.trim()).join();
        if (inBar !== null) apart = await page.evaluate<string[]>(APART);
        shown = inBar === null || inBar === inView ? inView : `${inView}, but the bar says ${inBar}`;
      }
    } catch (error) {
      addresses.set(step.name, `not possible: ${error instanceof Error ? (error.message.split('\n')[0] ?? '') : ''}`);
    } finally {
      await page.close();
    }
  }
  return { addresses, shown, apart };
}

await ensureMirror();
const view = { viewport: { width: 1366, height: 768 }, scale: 1, keepProfile: false, userSettings: false } as const;
const bare = await launchLab({ build, extension: false, ...view });
const native = await run(async (path) => {
  const page = await bare.context.newPage();
  await gotoLabPage(page, new URL(path, labOrigin()));
  await page.waitForLoadState('load');
  return page;
}).finally(() => bare.close());

const faults: string[] = [];
if (native.addresses.get('one tag') !== TAGGED || native.shown !== 'greedy')
  faults.push(`the bare site does not filter: ${JSON.stringify([...native.addresses])}, shows "${native.shown}"`);

const lab = await launchLab({ build, ...view });
await lab.context.addInitScript('globalThis.__name = (f) => f');
try {
  for (const theme of options.themes.split(',')) {
    await saveLook(lab.context, { theme });
    const picture = options.out && join(options.out, `tag-filter-${theme}.png`);
    const ours = await run((path) => openSavedLook(lab.context, path), picture);
    for (const [name, address] of native.addresses)
      if (ours.addresses.get(name) !== address)
        faults.push(`${theme}, ${name}: ${ours.addresses.get(name) ?? 'nothing'} instead of ${address}`);
    faults.push(...ours.apart.map((part) => `${theme}: ${part}`));
    if (ours.shown !== native.shown)
      faults.push(`${theme}: the opened page shows "${ours.shown}", not "${native.shown}"`);
  }
} finally {
  await lab.close();
}
for (const fault of faults) console.error(fault);
console.log(
  JSON.stringify({ ok: faults.length === 0, native: Object.fromEntries(native.addresses), faults: faults.length }),
);
process.exit(faults.length === 0 ? 0 : 1);
