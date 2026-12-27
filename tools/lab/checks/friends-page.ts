import type { Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from '../browser';
import { LAB_FRIEND_COUNTS } from '../derived-friends';
import {
  type GroupEdges,
  type GroupSelectors,
  hierarchyFaults,
  menuFaults,
  readGroupEdges,
  readMenuEdges,
} from '../group-hierarchy';

const GROUPS: GroupSelectors = {
  group: '.oc-friends-box',
  mark: '.oc-friends-title__mark',
  text: '.oc-friends-title__name',
  member: 'tr[data-oc-friend]',
  start: '.oc-friend__picture',
};
const GROUPED_PAGE = '/friends?people=60';
const LONG_PAGE = '/friends?people=500';
const WIDTHS = [1440, 1024, 500];
const NARROWEST = 360;
const GROUPINGS = ['none', 'institute', 'rank', 'country'];
const VIEWS = ['grid', 'list'];
/** The span in which codeforces.com answers `user.info`. The mirror answers in a few ms. */
const ANSWER_DELAYS_MS = [300, 600, 900];
const CPU_SLOWDOWNS = [1, 4];
const OPEN_MENU = '.oc-friends-menu:popover-open';
const LIST_READY = 'html[data-oc-friends-drawn] .oc-friends-bar';
/** Settled layouts give 0; the browser reports steps from about 0.0001. */
const MAX_SHIFT = 0.0001;

async function openMenu(page: Page, name: 'Group' | 'Sort'): Promise<void> {
  await page.click(`.oc-friends-choice[aria-label^="${name} by"]`);
  await page.waitForSelector(OPEN_MENU);
}

async function chooseGrouping(page: Page, grouping: string): Promise<void> {
  await openMenu(page, 'Group');
  await page.click(`${OPEN_MENU} [role="menuitem"]:nth-child(${String(GROUPINGS.indexOf(grouping) + 1)})`);
  await page.waitForSelector(`html[data-oc-friends-group="${grouping}"]`);
}

async function chooseView(page: Page, view: string): Promise<void> {
  await page.click(`.oc-friends-views > button:nth-child(${String(VIEWS.indexOf(view) + 1)})`);
  await page.waitForSelector(`html[data-oc-friends-view="${view}"]`);
}

/**
 * What of the Friends page reaches past the window. The whole document counts on the narrowest screen only: between
 * 360 and about 840 px Codeforces' footer makes every page wider than the window.
 */
function readWideParts(isWholePage: boolean): string[] {
  const parts = [
    ...document.querySelectorAll('.oc-friends-bar, .oc-friends-bar *, [data-oc-friends-table] tr, .oc-friends-title *'),
  ];
  const { scrollWidth } = document.documentElement;
  return [
    ...parts
      .filter((part) => part.getBoundingClientRect().right > innerWidth)
      .slice(0, 3)
      .map((part) => `${part.getAttribute('class') ?? part.localName} ends past the window`),
    ...(isWholePage && scrollWidth > innerWidth ? [`the page is ${String(scrollWidth)} px wide`] : []),
  ];
}

/** Group titles and column names that are narrower than their box: a width rule for table cells reached them. */
function readNarrowHeads(): string[] {
  return [...document.querySelectorAll('.oc-friends-box, .oc-friends-labels')]
    .filter((row) => {
      const head = row.querySelector('.oc-friends-title, .oc-friends-columns');
      return head && head.getBoundingClientRect().width < row.getBoundingClientRect().width - 4;
    })
    .slice(0, 3)
    .map((row) => `the head "${(row.textContent ?? '').trim().slice(0, 30)}" does not fill its box`);
}

/** Closes and opens the first group. Codeforces' own table script must not take the press as one on a column. */
async function pressTitle(page: Page): Promise<string[]> {
  for (let press = 0; press < 2; press++) await page.locator('.oc-friends-title').first().click();
  await page.waitForTimeout(300);
  const messages = await page.locator('.jGrowl-notification .jGrowl-message, .jGrowl-notification .message').count();
  return messages > 0 ? ['a press on a group title shows a message of Codeforces'] : [];
}

const edgesText = (groups: readonly GroupEdges[]): string => {
  const [first] = groups;
  return first
    ? `mark ${String(first.mark)}, text ${String(first.text)}, member ${String(first.members[0]?.start)}`
    : '';
};

/** Every grouping in both views at three widths, the two menus, and the width of the page on a small phone. */
async function layoutFaults(launch: LaunchOptions, theme: string): Promise<{ faults: string[]; edges: string[] }> {
  const faults: string[] = [];
  const edges: string[] = [];
  const lab = await launchLab(launch);
  try {
    const { page } = await openLabPage(lab.context, GROUPED_PAGE, theme);
    await page.waitForSelector(LIST_READY);
    for (const name of ['Group', 'Sort'] as const) {
      await openMenu(page, name);
      const menu = await readMenuEdges(page, name, OPEN_MENU, 'svg[data-oc-friends-mark]', '.oc-friends-menu__label');
      faults.push(...menuFaults(menu));
      await page.keyboard.press('Escape');
    }
    for (const view of VIEWS) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await chooseView(page, view);
      for (const grouping of GROUPINGS) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await chooseGrouping(page, grouping);
        for (const width of [...WIDTHS, NARROWEST]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(150);
          const run = `${view}, ${grouping}, ${String(width)} px`;
          const wide = await page.evaluate(readWideParts, width === NARROWEST);
          const narrow = await page.evaluate(readNarrowHeads);
          faults.push(...[...wide, ...narrow].map((part) => `${run}: ${part}`));
          if (grouping === 'none') continue;
          const groups = await readGroupEdges(page, GROUPS);
          faults.push(...hierarchyFaults(groups).map((fault) => `${run}: ${fault}`));
          edges.push(`${run}: ${edgesText(groups)}`);
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    faults.push(...(await pressTitle(page)));
    await page.close();
  } finally {
    await lab.close();
  }
  return { faults, edges };
}

interface LateLoad {
  readonly shift: number;
  readonly sources: readonly string[];
  readonly before: string;
  readonly after: string;
  readonly filled: number;
}

/** Runs before the page's own scripts. A string, because tsx wraps named functions in a helper the page does not have. */
const RECORD = `(() => {
  if (window !== top) return;
  // The clock in Codeforces' footer grows after the load and pushes the words of its own line sideways, on every page.
  const isSiteClock = ({ node, previousRect, currentRect }) =>
    previousRect.y === currentRect.y &&
    Math.abs(previousRect.x - currentRect.x) <= 48 &&
    Boolean((node instanceof Element ? node : node?.parentElement)?.closest('#footer'));
  const store = (window.ocLate = { shift: 0, sources: [] });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.hadRecentInput || (entry.sources.length > 0 && entry.sources.every(isSiteClock))) continue;
      store.shift += entry.value;
      for (const { node } of entry.sources) store.sources.push(entry.value.toFixed(5) + ' ' + (node?.className || node?.nodeName));
    }
  }).observe({ type: 'layout-shift', buffered: true });
})();`;

/** The place of every friend, and the size of every part of the first ones. */
const PLACES = `JSON.stringify([...document.querySelectorAll('tr[data-oc-friend]')].slice(0, 60).map((row) => [
  row.dataset.ocFriend,
  ...[row, ...row.querySelectorAll('.oc-friend__picture, a.rated-user, .oc-friend__name')].map((part) => {
    const { x, y, height } = part.getBoundingClientRect();
    return [x, y, height].map(Math.round).join(' ');
  }),
]))`;

/** A first visit in which Codeforces answers late: the list is on screen before, and nothing moves when it comes. */
async function lateDataLoad(launch: LaunchOptions, theme: string, delay: number): Promise<LateLoad> {
  // A profile of its own for each load, since a stored answer would leave nothing to wait for.
  const lab = await launchLab(launch);
  try {
    let before = '';
    let answer: () => void = () => undefined;
    await lab.context.route(/\/api\/user\.info/, async (route) => {
      const response = await route.fetch();
      const [page] = lab.context.pages().slice(-1);
      await page?.waitForSelector(LIST_READY);
      await page?.waitForTimeout(delay);
      before ||= String(await page?.evaluate(PLACES));
      await route.fulfill({ response });
      answer();
    });
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const { page } = await openLabPage(lab.context, LONG_PAGE, theme, async (blank) => {
      await blank.addInitScript(RECORD);
    });
    await Promise.race([answered, page.waitForTimeout(20_000)]);
    await page.waitForFunction(() => document.querySelector('.oc-friend__rating')?.textContent !== '');
    await page.waitForTimeout(500);
    const { shift, sources } = (await page.evaluate('window.ocLate')) as Pick<LateLoad, 'shift' | 'sources'>;
    const after = String(await page.evaluate(PLACES));
    const filled = await page.locator('.oc-friend__rating:not(:empty)').count();
    return { shift, sources, before, after, filled };
  } finally {
    await lab.close();
  }
}

export function lateDataFaults({ shift, sources, before, after, filled }: LateLoad, delay: number): string[] {
  const load = `answer after ${String(delay)} ms`;
  return [
    ...(before ? [] : [`${load}: the page asked for nothing`]),
    ...(before && before !== after ? [`${load}: a friend moved`] : []),
    ...(shift > MAX_SHIFT ? [`${load}: layout shift ${shift.toFixed(5)}: ${sources.slice(0, 4).join(', ')}`] : []),
    ...(filled > 0 ? [] : [`${load}: no rating came`]),
  ];
}

/**
 * Loads a list of `count` friends twice in one profile: a first visit, then one with the list grouped, whose order
 * waits for stored data. Nothing on the page may move, the footer least of all.
 */
async function loadFaults(launch: LaunchOptions, theme: string, count: number, slowdown: number): Promise<string[]> {
  const faults: string[] = [];
  const lab = await launchLab(launch);
  try {
    for (const visit of ['first visit', 'grouped']) {
      const { page } = await openLabPage(lab.context, `/friends?people=${String(count)}`, theme, async (blank) => {
        await blank.addInitScript(RECORD);
        const session = await lab.context.newCDPSession(blank);
        await session.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
      });
      await page.waitForSelector('html[data-oc-friends-drawn]');
      await page.waitForTimeout(800);
      const { shift, sources } = (await page.evaluate('window.ocLate')) as Pick<LateLoad, 'shift' | 'sources'>;
      if (shift > MAX_SHIFT)
        faults.push(
          `${String(count)} friends, ${visit}, CPU slowed ${String(slowdown)} times: layout shift ${shift.toFixed(5)}: ${sources.slice(0, 4).join(', ')}`,
        );
      if (visit === 'first visit' && count > 0) {
        await chooseGrouping(page, 'institute');
        await page.waitForTimeout(500);
      }
      await page.close();
    }
  } finally {
    await lab.close();
  }
  return faults;
}

export async function friendsLoadFaults(launch: LaunchOptions, theme: string): Promise<string[]> {
  const faults: string[] = [];
  for (const slowdown of CPU_SLOWDOWNS)
    for (const count of LAB_FRIEND_COUNTS) faults.push(...(await loadFaults(launch, theme, count, slowdown)));
  return faults;
}

/** The guards of the Friends page that need a real layout (D165). */
export async function friendsPageCheck(options: {
  readonly launch: LaunchOptions;
  readonly theme: string;
}): Promise<{ ok: boolean; faults: string[]; edges: string[]; lateShifts: Record<string, number> }> {
  await ensureMirror();
  const { faults, edges } = await layoutFaults(options.launch, options.theme);
  faults.push(...(await friendsLoadFaults(options.launch, options.theme)));
  const lateShifts: Record<string, number> = {};
  for (const delay of ANSWER_DELAYS_MS) {
    const load = await lateDataLoad(options.launch, options.theme, delay);
    faults.push(...lateDataFaults(load, delay));
    lateShifts[`${String(delay)} ms`] = Number(load.shift.toFixed(5));
  }
  return { ok: faults.length === 0, faults, edges, lateShifts };
}
