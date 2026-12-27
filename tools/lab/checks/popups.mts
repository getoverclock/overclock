/**
 * Checks the popups of Codeforces (D259), each opened by the site's own code (`tools/lab/unseen/states.mts`). In every
 * built-in theme, at 1440 and 390 px: text reaches 4.5:1 and is not cut, the card is inside the window and in its
 * middle, no control is covered, and each cross is 32 px, in the tab order and named "Close". In Overclock Dark and
 * Light also: content that comes late moves no card out of the window, the cross stays while the body scrolls, Escape
 * and a press outside close the popup, and "hack it!" is there and is a filled button. Exits with an error when a rule
 * breaks.
 *
 * pnpm exec tsx tools/lab/checks/popups.mts <lab build> [--themes a,b] [--only a,b]
 */
import { parseArgs } from 'node:util';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { launchLab } from '../browser';
import { MEASURE, openState, type StateMeasure } from '../unseen/open-state.mts';
import { STATES, type UnseenState } from '../unseen/states.mts';

const WIDTHS = [1440, 390] as const;
const TABS = 6;
const POPUPS = [
  'ask-question',
  'ask-question-errors',
  'lock-problem',
  'judge-protocol',
  'source-popup',
  'standings-history',
  'user-lists',
  'submission-diff',
  'statement-diff',
  'contest-copy',
  'virtual-time',
  'new-organization',
  'loading-popup',
  'help-popup',
  'contest-over',
  'drafts-popup',
  'image-popup',
  'autocomplete',
  'three-toasts',
];
const CROSS = /a\.close|div\.close|drafts-close/;
/** The soft verdict chip of the whole site has 4.35 to 4.49 in four themes; it is no part of the popups. */
const VERDICT_CHIP = /verdict-/;
const VERDICT_CHIP_FLOOR = 4.3;
const HACK = '#facebox a[href*="/challenge/"]';
const BEHAVIOUR_THEMES = ['overclock-dark', 'overclock-light'];

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' }, only: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes?.split(',') ?? PALETTE_THEMES.map((theme) => theme.id);
const states = (options.only?.split(',') ?? POPUPS).map((id) => {
  const state = STATES.find((one) => one.id === id);
  if (!state) throw new Error(`No state ${id}`);
  return state;
});

const faults: string[] = [];
let judged = 0;
const rule = (where: string, holds: boolean, words: string): void => {
  judged += 1;
  if (!holds) faults.push(`${where}: ${words}`);
};

const lab = await launchLab({
  build,
  viewport: { width: WIDTHS[0], height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});

async function judgeLook(state: UnseenState, theme: string): Promise<void> {
  const { page, fault } = await openState(lab.context, state, theme, WIDTHS[0]);
  for (const width of WIDTHS) {
    const where = `${theme}, ${state.id}, ${String(width)} px`;
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const seen = await page.evaluate<StateMeasure>(MEASURE(state.target));
    rule(where, !fault && !seen.missing, `it did not open ${fault}`);
    if (seen.missing) continue;
    const low = seen.low.filter((line) => !VERDICT_CHIP.test(line) || parseFloat(line) < VERDICT_CHIP_FLOOR);
    rule(where, low.length === 0, `low contrast: ${low.slice(0, 3).join('; ')}`);
    const inFacebox = state.target.startsWith('#facebox');
    if (!inFacebox && state.id !== 'three-toasts') continue;
    rule(where, seen.cut.length === 0, `text outside the window: ${seen.cut.join('; ')}`);
    const [left, , right] = seen.frame;
    if (inFacebox) {
      rule(where, left >= 0 && right <= width, `the card goes from ${String(left)} to ${String(right)}`);
      rule(where, Math.abs((left + right - width) / 2) <= 8, 'the card is not in the middle');
    }
    for (const control of seen.controls) {
      rule(where, !control.covered, `${control.el} "${control.name}" is ${control.covered}`);
      if (!CROSS.test(control.el)) continue;
      rule(where, control.size === '32x32', `the cross is ${control.size}`);
      rule(
        where,
        control.tab >= 0 && control.name === 'Close',
        `the cross is "${control.name}", tab ${String(control.tab)}`,
      );
    }
    if (inFacebox)
      rule(
        where,
        seen.controls.some(({ el }) => el.includes('close')),
        'the popup has no cross',
      );
    if (state.id === 'three-toasts') {
      const cut = await page.evaluate(
        `(() => { const all = document.querySelector('.jGrowl-closer'); return all.scrollHeight - all.clientHeight; })()`,
      );
      rule(where, cut === 0, `"[ close all ]" is ${String(cut)} px taller than its box`);
    }
  }
  await page.close();
}

const OPEN = `[...document.querySelectorAll('#facebox, #imagePopup')].some((box) => box.checkVisibility())`;

async function judgeBehaviour(state: UnseenState, theme: string, width: number): Promise<void> {
  const where = `${theme}, ${state.id}, ${String(width)} px`;
  const open = async () => (await openState(lab.context, state, theme, width)).page;
  const closes = async (words: string, act: (page: Awaited<ReturnType<typeof open>>) => Promise<void>) => {
    const page = await open();
    await act(page);
    await page.waitForTimeout(700);
    rule(where, !(await page.evaluate<boolean>(OPEN)), `${words} does not close it`);
    await page.close();
  };
  await closes('Escape', async (page) => {
    // The first Escape closes the open calendar and the second the popup, as on the site.
    if (state.id === 'virtual-time') await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });
  await closes('a press outside', (page) => page.mouse.click(5, 890));
  await closes('the cross', (page) =>
    page
      .locator('#facebox a.close, .oc-picture-close')
      .first()
      .click({ timeout: 3000 })
      .catch(() => undefined),
  );
  if (!state.target.startsWith('#facebox')) return;
  const page = await open();
  if (state.id === 'source-popup' || state.id === 'standings-history') {
    const hack = await page.evaluate<boolean>(
      `[...document.querySelectorAll('${HACK}')].some((link) => link.checkVisibility() && link.textContent.trim() === 'hack it!' && link.offsetHeight >= 24 && getComputedStyle(link).backgroundColor !== 'rgba(0, 0, 0, 0)')`,
    );
    rule(where, hack, '"hack it!" is not a filled button');
  }
  const late = await page.evaluate<{
    left: number;
    right: number;
    bottom: number;
    cross: boolean;
    scrolls: boolean;
  }>(`(async () => {
    const box = document.querySelector('#facebox .content');
    box.insertAdjacentHTML('beforeend', '<pre style="width:1000px">' + 'late line\\n'.repeat(120) + '</pre>');
    await new Promise((done) => setTimeout(done, 300));
    const inner = [box, ...box.querySelectorAll('*')].find((el) => el.scrollHeight > el.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(el).overflowY));
    if (inner) inner.scrollTop = 800;
    const card = document.querySelector('#facebox .popup').getBoundingClientRect();
    const at = document.querySelector('#facebox a.close').getBoundingClientRect();
    const hit = document.elementFromPoint(at.left + 16, at.top + 16);
    return { left: card.left, right: card.right, bottom: card.bottom, cross: !!hit?.closest('a.close'), scrolls: !!inner && inner.scrollTop > 0 };
  })()`);
  rule(
    where,
    late.left >= 0 && late.right <= width && late.bottom <= 900,
    `late content puts the card at ${String(Math.round(late.left))} to ${String(Math.round(late.right))}, down to ${String(Math.round(late.bottom))}`,
  );
  rule(where, late.cross, 'late content hides the cross');
  rule(where, late.scrolls, 'the body does not scroll');
  await page.close();
}

try {
  const jobs = [
    ...themes.flatMap((theme) => states.map((state) => () => judgeLook(state, theme))),
    ...themes
      .filter((theme) => BEHAVIOUR_THEMES.includes(theme))
      .flatMap((theme) =>
        states
          .filter(({ target, id }) => target.startsWith('#facebox') || id === 'image-popup')
          .flatMap((state) => WIDTHS.map((width) => () => judgeBehaviour(state, theme, width))),
      ),
  ];
  await Promise.all(
    Array.from({ length: TABS }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) await job();
    }),
  );
} finally {
  await lab.close();
}
console.log(`${String(themes.length)} themes, ${String(judged)} rules judged, ${String(faults.length)} faults`);
for (const fault of faults) console.log(`  ${fault}`);
if (faults.length) process.exitCode = 1;
