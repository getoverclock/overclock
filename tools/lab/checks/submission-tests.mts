/**
 * Checks the tests under the source of a submission with made answers of Codeforces, in Overclock Dark and Light at
 * 1440, 1024 and 390 px: "Show tests" opens them on the failed test, closing leaves the person where they were, a second
 * opening sends no request, the keyboard does all of it, no text is cut and nothing scrolls sideways. Also 120 tests with
 * long lines, an answer without tests, no answer and a retry, a slow answer, and Classic, which keeps the link and the
 * boxes of Codeforces.
 *
 * pnpm exec tsx tools/lab/checks/submission-tests.mts <lab build> [directory for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';

const PATH = '/contest/2294/submission/401180368';
const SWITCH = '.oc-subhead__actions > [aria-controls="oc-submission-tests"]';
const SECTION = '.oc-submission-tests';
const [build, pictures] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (pictures) mkdirSync(pictures, { recursive: true });

type Answer = Record<string, string>;

function test(number: number, more: { input: string; answer: string; output?: string; checker: string }): Answer {
  const isRight = more.output === undefined;
  return {
    [`accepted#${String(number)}`]: String(isRight),
    [`rejected#${String(number)}`]: String(!isRight),
    [`verdict#${String(number)}`]: isRight ? 'OK' : 'WRONG_ANSWER',
    [`timeConsumed#${String(number)}`]: '15',
    [`memoryConsumed#${String(number)}`]: isRight ? '0' : '20480',
    [`exitCode#${String(number)}`]: '0',
    [`checkerExitCode#${String(number)}`]: isRight ? '0' : '1',
    [`input#${String(number)}`]: more.input,
    [`answer#${String(number)}`]: more.answer,
    [`output#${String(number)}`]: more.output ?? more.answer,
    [`checkerStdoutAndStderr#${String(number)}`]: more.checker,
  };
}

const SAMPLE = test(1, {
  input: '5\r\n3\r\naba\r\n4\r\nabaa\r\n5\r\naabac\r\n4\r\naaaa\r\n6\r\nzzxyzz\r\n',
  answer: '1\r\n1\r\n2\r\n4\r\n2\r\n',
  checker: 'ok 5 number(s): "1 1 2 4 2"',
});
const numbers = Array.from({ length: 60 }, (_, at) => String((at % 4) + 1));
const TWO: Answer = {
  testCount: '2',
  ...SAMPLE,
  ...test(2, {
    input: `500\n${Array.from({ length: 80 }, () => '3\nnnz').join('\n')}...`,
    answer: `${numbers.join('\n')}...`,
    output: `${numbers.with(39, '41').join('\n')}...`,
    checker: "wrong answer 40th numbers differ - expected: '4', found: '41'",
  }),
};
const LONG_LINE = Array.from({ length: 120 }, (_, at) => String(1_000_000 + at)).join(' ');
const MANY: Answer = Object.assign(
  { testCount: '120' },
  ...Array.from({ length: 120 }, (_, at) =>
    test(at + 1, {
      input: `120\n${LONG_LINE}...`,
      answer: `${LONG_LINE}...`,
      ...(at === 119 ? { output: `7 ${LONG_LINE}...` } : {}),
      checker: at === 119 ? `wrong answer 1st numbers differ - expected: '1000000', found: '7' ${LONG_LINE}` : 'ok',
    }),
  ),
) as Answer;

const faults: string[] = [];
const judge = (isRight: boolean, words: string): void => {
  if (isRight) return;
  faults.push(words);
  console.log(`FAULT ${words}`);
};

const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 2,
  keepProfile: false,
  userSettings: false,
});

interface Site {
  answer: Answer | 'none';
  waitMs?: number;
  requests: number;
}

async function open(site: Site, theme: string, width: number): Promise<Page> {
  const { page, pageErrors } = await openLabPage(lab.context, PATH, theme, async (tab) => {
    await tab.setViewportSize({ width, height: 900 });
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(/\/data\/submitSource/, async (route) => {
      site.requests++;
      if (site.waitMs) await new Promise((done) => setTimeout(done, site.waitMs));
      if (site.answer === 'none') return route.fulfill({ status: 503, contentType: 'text/html', body: 'Busy' });
      return route.fulfill({ json: site.answer });
    });
  });
  page.on('close', () => {
    judge(!pageErrors.length, `${theme} ${String(width)}: script errors ${pageErrors.join('; ')}`);
  });
  return page;
}

const settle = (page: Page): Promise<void> => page.waitForTimeout(250);
const scrollOf = (page: Page): Promise<number> => page.evaluate(() => Math.round(window.scrollY));
const topOf = (page: Page, selector: string): Promise<number> =>
  page
    .locator(selector)
    .first()
    .evaluate((node) => Math.round(node.getBoundingClientRect().top));
async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  if (pictures) await page.screenshot({ path: join(pictures, `${name}.png`), fullPage });
}

/** Text that a box cuts without a way to scroll to it, blocks out of the window, and a page wider than the window. */
const layoutFaults = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = [];
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wide > 0) found.push(`the page scrolls ${String(wide)} px sideways`);
    for (const node of document.querySelectorAll<HTMLElement>('.oc-submission-tests *')) {
      if (!node.checkVisibility()) continue;
      const box = node.getBoundingClientRect();
      const scroller = node.closest('pre');
      if (!scroller && (box.left < 0 || box.right > innerWidth + 0.5))
        found.push(`${node.className} leaves the window`);
      const { overflowX } = getComputedStyle(node);
      if (node.scrollWidth > node.clientWidth + 1 && /hidden|clip/.test(overflowX))
        found.push(`${node.className} cuts its text`);
      if (node.matches('pre')) {
        const { borderTopWidth, backgroundColor, marginBottom } = getComputedStyle(node);
        if (parseFloat(borderTopWidth) || parseFloat(marginBottom) || backgroundColor !== 'rgba(0, 0, 0, 0)')
          found.push('a block is a box inside a box');
        const first = node.firstElementChild?.getBoundingClientRect();
        if (first && first.left < box.left + 4) found.push('a block cuts the first letters of its lines');
      }
    }
    return [...new Set(found)];
  });

async function checkSwitch(theme: string, width: number): Promise<void> {
  const at = `${theme} ${String(width)}`;
  const site: Site = { answer: TWO, requests: 0 };
  const page = await open(site, theme, width);
  const button = page.locator(SWITCH);
  judge((await button.innerText()) === 'Show tests', `${at}: the closed switch says "Show tests"`);
  judge(!(await page.locator('.tests-placeholder').isVisible()), `${at}: the place of Codeforces is hidden`);
  await page.evaluate(() => {
    window.scrollTo(0, 20);
  });
  const before = await scrollOf(page);
  await button.click();
  await page.locator('.oc-submission-test').nth(1).waitFor();
  await settle(page);
  const source = await page.locator('#program-source-text').evaluate((node) => {
    const box = (node.closest('.roundbox') ?? node).getBoundingClientRect();
    return { left: box.left, right: box.right, bottom: box.bottom };
  });
  const tests = await page.locator(SECTION).evaluate((node) => {
    const box = node.getBoundingClientRect();
    return { left: box.left, right: box.right, top: box.top };
  });
  judge(tests.top >= source.bottom, `${at}: the tests stand under the source`);
  judge(
    Math.abs(tests.left - source.left) < 1 && Math.abs(tests.right - source.right) < 1,
    `${at}: the tests and the source have one width, ${JSON.stringify({ tests, source })}`,
  );
  const failedTop = await topOf(page, '.oc-submission-test:nth-child(2)');
  const barBottom = await page
    .locator('.oc-submission-tests__bar')
    .evaluate((node) => Math.round(node.getBoundingClientRect().bottom));
  // A short last test cannot stand at the top, because the page ends under it.
  const isAtPageEnd = await page.evaluate(
    () => window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1,
  );
  judge(
    failedTop >= barBottom - 1 && (failedTop < barBottom + 60 || (isAtPageEnd && failedTop < 500)),
    `${at}: the view stands on the failed test: ${String(failedTop)}, bar ends at ${String(barBottom)}`,
  );
  const hitBar = await page.getByRole('button', { name: 'Hide tests' }).last().isVisible();
  judge(hitBar, `${at}: "Hide tests" stands at the tests`);
  for (const fault of await layoutFaults(page)) judge(false, `${at}: ${fault}`);
  const columns = await page
    .locator('.oc-submission-test:nth-child(2) .oc-submission-test__data > section')
    .evaluateAll((blocks) =>
      blocks.map((block) => {
        const { left, top, height } = block.getBoundingClientRect();
        return { left: Math.round(left), top: Math.round(top), height: Math.round(height) };
      }),
    );
  const rows = new Set(columns.map((column) => column.top)).size;
  judge(rows === (width >= 1200 ? 1 : width >= 760 ? 2 : 3), `${at}: the blocks stand in ${String(rows)} rows`);
  if (width >= 1200) judge(new Set(columns.map((one) => one.height)).size === 1, `${at}: one height in a row`);
  await shoot(page, `after-${theme}-${String(width)}`);
  await page.evaluate((top) => {
    window.scrollBy(0, top - 140);
  }, tests.top);
  await settle(page);
  await shoot(page, `after-${theme}-${String(width)}-from-test-1`);
  if (width === 1440) await shoot(page, `after-${theme}-${String(width)}-page`, true);

  await page.locator(`${SECTION}__bar button`).click();
  await settle(page);
  judge((await scrollOf(page)) === before, `${at}: closing at the tests goes back to where the person was`);
  judge(await button.evaluate((node) => node === document.activeElement), `${at}: the focus goes back to the switch`);
  judge((await button.getAttribute('aria-expanded')) === 'false', `${at}: closed is told`);

  await page.keyboard.press('Enter');
  await settle(page);
  judge(await page.locator(SECTION).isVisible(), `${at}: Enter opens`);
  judge((await button.getAttribute('aria-expanded')) === 'true', `${at}: open is told`);
  judge((await button.innerText()) === 'Hide tests', `${at}: the open switch says "Hide tests"`);
  await page.keyboard.press('Enter');
  await settle(page);
  judge(!(await page.locator(SECTION).isVisible()), `${at}: Enter closes`);
  await page.keyboard.press('Space');
  await settle(page);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await button.click();
  await settle(page);
  judge(!(await page.locator(SECTION).isVisible()), `${at}: the switch itself closes`);
  judge((await scrollOf(page)) === 0, `${at}: closing with the switch moves nothing`);
  judge(site.requests === 1, `${at}: ${String(site.requests)} requests for three openings`);
  await page.close();
}

async function checkMany(theme: string, width: number): Promise<void> {
  const at = `120 tests ${theme} ${String(width)}`;
  const page = await open({ answer: MANY, requests: 0 }, theme, width);
  await page.locator(SWITCH).click();
  await page.locator('.oc-submission-test').nth(119).waitFor();
  await settle(page);
  judge((await page.locator('.oc-submission-test[open]').count()) === 1, `${at}: only the failed test is open`);
  judge(await page.locator('.oc-submission-test').nth(119).isVisible(), `${at}: the failed test is there`);
  const top = await topOf(page, '.oc-submission-test[open]');
  judge(top > 0 && top < 700, `${at}: the failed test is in view, at ${String(top)}`);
  await shoot(page, `after-120-tests-${theme}-${String(width)}`);
  for (const fault of await layoutFaults(page)) judge(false, `${at}: ${fault}`);
  await page.locator('.oc-submission-test').nth(116).locator('summary').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  const opened = page.locator('.oc-submission-test').nth(116);
  judge(await opened.locator('pre').first().isVisible(), `${at}: Enter opens a passed test`);
  for (const fault of await layoutFaults(page)) judge(false, `${at}, two open: ${fault}`);
  await page.locator(`${SECTION}__bar button`).click();
  await settle(page);
  // In the page, so that no time of the lab is in it: the way from the press to the next frame.
  const ms = await page.locator(SWITCH).evaluate(async (node) => {
    const start = performance.now();
    (node as HTMLButtonElement).click();
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    return performance.now() - start;
  });
  console.log(`${at}: a second opening is drawn after ${ms.toFixed(0)} ms`);
  await page.close();
}

async function checkWords(): Promise<void> {
  const site: Site = { answer: 'none', requests: 0, waitMs: 1200 };
  const page = await open(site, 'overclock-dark', 1440);
  const summary = page.locator(`${SECTION}__summary`);
  await page.locator(SWITCH).click();
  await settle(page);
  judge(/Loading the tests/.test(await summary.innerText()), 'a slow answer is named');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.locator(SECTION, { hasText: 'did not answer' }).waitFor();
  judge(site.requests === 1, `closing and opening while it loads sends ${String(site.requests)} requests`);
  await shoot(page, 'after-no-answer');
  site.answer = TWO;
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.locator('.oc-submission-test').nth(1).waitFor();
  judge(site.requests === 2, 'a retry sends one request');
  await page.close();

  const none = await open({ answer: { source: 'x' }, requests: 0 }, 'overclock-dark', 1440);
  await none.locator(SWITCH).click();
  await none.locator(SECTION, { hasText: 'Codeforces shows no tests of this submission.' }).waitFor();
  await none.close();
}

async function checkClassic(): Promise<void> {
  const page = await open({ answer: TWO, requests: 0 }, 'classic', 1440);
  judge(!(await page.locator('.oc-subhead').isVisible()), 'Classic shows no head');
  await page.locator('a.click-to-view-tests').click();
  await settle(page);
  await shoot(page, 'classic-after-press', true);
  await page.locator('.tests-placeholder > .roundbox:not(.testResultBoxPrototype)').nth(1).waitFor();
  judge(!(await page.locator(SECTION).isVisible()), 'Classic shows no tests of ours');
  await page.close();
}

const NAMES: readonly [string, () => Promise<void>][] = [
  ...['overclock-dark', 'overclock-light'].flatMap((theme) =>
    [1440, 1024, 390].map((width): [string, () => Promise<void>] => [
      `${theme} ${String(width)}`,
      () => checkSwitch(theme, width),
    ]),
  ),
  ['120 tests', () => checkMany('overclock-dark', 1440)],
  ['120 tests on a phone', () => checkMany('overclock-light', 390)],
  ['words', checkWords],
  ['classic', checkClassic],
];
for (const [name, run] of NAMES) {
  try {
    await run();
    console.log(`done ${name}`);
  } catch (error) {
    judge(false, `${name}: ${String(error)}`);
  }
}
await lab.close();
if (faults.length) {
  console.log(`${String(faults.length)} faults`);
  process.exit(1);
}
console.log('submission tests: all rules hold');
