import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page, Route } from 'playwright';

import { gotoLabPage } from './browser';
import { assertOverclockRan } from './build-check';
import { labOrigin, REPO_DIR } from './paths';

/** What the mark of the current tab was on one frame (tools/lab/checks/bar-press.js). Times are Unix ms, sizes px. */
export interface MarkFrame {
  readonly at: number;
  readonly left: number;
  readonly width: number;
  readonly shown: boolean;
  /** When the animation that runs on this frame is over, in Unix ms; 0 without one. */
  readonly ends: number;
  /** The tab that looks current: More while it stands for a tab inside it. */
  readonly tab: { readonly left: number; readonly width: number; readonly look: string } | null;
  /** The properties that run animations of the mark. */
  readonly moves: readonly string[];
}

export interface PressRecord {
  readonly press: number;
  readonly pages: readonly { readonly path: string; readonly frames: readonly MarkFrame[] }[];
}

export interface PressTimes {
  /** From the press to the first frame on which the mark or the current tab is another, in ms; null when nothing changes. */
  readonly change: number | null;
  /** From the press to the frame from which the mark stays where it ends, in ms. */
  readonly rest: number | null;
  /** How far the mark is from its end on the next page, at most, in px. */
  readonly replay: number;
  /** How far the mark ends from the tab that looks current, in px. */
  readonly miss: number;
  readonly endLook: string;
  readonly moves: readonly string[];
}

const apart = (a: { left: number; width: number }, b: { left: number; width: number }): number =>
  Math.max(Math.abs(a.left - b.left), Math.abs(a.left + a.width - b.left - b.width));

/** Reads the times out of the frames of the page that was left and of the page that came. */
export function pressTimes({ press, pages }: PressRecord): PressTimes {
  // Before the row is measured for the first time the mark has no width; that frame is never painted.
  const drawn = pages.map(({ frames }) => frames.filter(({ width }) => width > 0));
  const all = drawn.flat();
  const before = all.findLast(({ at }) => at <= press);
  const after = all.filter(({ at }) => at > press);
  const end = after.at(-1);
  if (!before || !end) throw new Error('no frame was recorded before or after the press');
  const isOther = (one: MarkFrame, than: MarkFrame): boolean =>
    apart(one, than) > 0.5 || one.shown !== than.shown || one.tab?.look !== than.tab?.look;
  const change = after.find((one) => isOther(one, before));
  const settled = after.findLastIndex((one) => apart(one, end) > 0.5) + 1;
  // A busy page skips frames, and the browser still ends an animation of `transform` on time.
  const onTheWay = after[settled - 1];
  const restAt = Math.min(after[settled]?.at ?? Infinity, onTheWay && onTheWay.ends > 0 ? onTheWay.ends : Infinity);
  const rest = change && Math.max(restAt, change.at);
  const next = pages.length > 1 ? (drawn.at(-1) ?? []) : [];
  return {
    change: change ? Math.round(change.at - press) : null,
    rest: rest === undefined ? null : Math.round(rest - press),
    replay: Math.max(0, ...next.map((one) => apart(one, end))),
    miss: end.tab ? apart(end, end.tab) : 0,
    endLook: end.tab?.look ?? 'none',
    moves: [...new Set(all.flatMap(({ moves }) => moves))],
  };
}

/** How long a person holds the button, about. */
const HOLD_MS = 80;
/** The mark must rest on the pressed tab this soon after the press. */
const REST_LIMIT_MS = 250;

export interface PressCheck {
  readonly checks: number;
  readonly fails: readonly string[];
  readonly times: readonly { readonly name: string; readonly change: number | null; readonly rest: number | null }[];
}

type Act = (page: Page) => Promise<void>;

async function pressOn(page: Page, selector: string): Promise<void> {
  await page.locator(selector).hover();
  // The pointer light of the bar fades in on hover, and is not the answer to the press.
  await page.waitForTimeout(250);
  await page.mouse.down();
  await page.waitForTimeout(HOLD_MS);
  await page.mouse.up();
}

/** Leaves the page from a script, as the palette and the keys do. In a task of its own, or Playwright waits for it. */
const leave = (path: string): string =>
  `void setTimeout(() => { dispatchEvent(new PointerEvent('pointerdown')); location.assign('${path}'); })`;

const tab = (key: string): string => `header.oc-bar .oc-nav > a.oc-nav__item[data-key="${key}"]`;

/**
 * Presses tabs of the bar while the pages answer late, as Codeforces does, and checks that the mark answers the press
 * and not the next page. The saved settings say the theme and the bar; the pages open without a pin, because the next
 * page would not have it.
 */
export async function checkBarPress(
  context: BrowserContext,
  { delay = 600, cases = 'all' }: { delay?: number; cases?: 'all' | 'tabs' } = {},
): Promise<PressCheck> {
  const probe = readFileSync(join(REPO_DIR, 'tools', 'lab', 'checks', 'bar-press.js'), 'utf8');
  const fails: string[] = [];
  const times: { name: string; change: number | null; rest: number | null }[] = [];
  let checks = 0;
  let where = '';
  const expect = (ok: boolean, message: string): void => {
    checks++;
    if (!ok) fails.push(`${where}: ${message}`);
  };

  const page = await context.newPage();
  await page.addInitScript({ content: probe });
  page.setDefaultTimeout(8000);
  let from = '';
  const lateAnswer = async (route: Route): Promise<void> => {
    await new Promise((done) => setTimeout(done, delay));
    // The page may have given up on this request.
    await route.continue().catch(() => undefined);
  };
  /** Pages, not the files they load: a path with a dot is a file, and the API is not a page. */
  const isPage = (url: URL): boolean =>
    url.origin === labOrigin() && url.pathname !== from && !/\.|^\/(?:api|data|__)/.test(url.pathname);

  const open = async (path: string): Promise<void> => {
    await context.unroute(isPage);
    await gotoLabPage(page, new URL(path, labOrigin()));
    await assertOverclockRan(page);
    await page.locator('header.oc-bar .oc-nav__marker').waitFor({ state: 'attached' });
    await page.waitForTimeout(1200);
    from = new URL(path, labOrigin()).pathname;
    await context.route(isPage, lateAnswer);
  };
  /** Acts on the page and records until the next page is there, or for the time the answer would take. */
  const record = async (name: string, path: string, act: Act, leaves: boolean): Promise<PressTimes> => {
    where = name;
    await open(path);
    await page.evaluate('__ocPress.arm()');
    await page.waitForTimeout(100);
    if (leaves) await Promise.all([page.waitForURL((url) => url.pathname !== from, { waitUntil: 'load' }), act(page)]);
    else await act(page);
    await page.waitForTimeout(leaves ? 1000 : delay + 400);
    const result = pressTimes(await page.evaluate<PressRecord>('__ocPress.stop()'));
    times.push({ name, change: result.change, rest: result.rest });
    return result;
  };
  const expectAnswer = ({ rest, replay, miss, moves }: PressTimes): void => {
    expect(
      rest !== null && rest <= REST_LIMIT_MS,
      `the mark rests on the pressed tab ${String(rest)} ms after the press (at most ${String(REST_LIMIT_MS)}, the page answers after ${String(delay)})`,
    );
    expect(replay <= 1, `the mark moves ${replay.toFixed(1)} px again on the next page`);
    expect(miss <= 0.5, `the mark ends ${miss.toFixed(1)} px off the current tab`);
    const heavy = moves.filter((name) => name !== 'transform' && name !== 'opacity');
    expect(heavy.length === 0, `the mark animates ${heavy.join(', ')}, which needs layout or paint on every frame`);
  };
  /** The mark may answer the press, but after an act that leaves this page here it is on this page's tab. */
  const expectReturn = (result: PressTimes, startLook: string): void => {
    expect(result.miss <= 0.5, `the mark ends ${result.miss.toFixed(1)} px off the current tab`);
    expect(result.endLook.startsWith(`${startLook} `), `the tab ${result.endLook} looks current, not ${startLook}`);
  };

  const step = async (run: () => Promise<void>): Promise<void> => {
    try {
      await run();
    } catch (error) {
      fails.push(`${where}: stopped: ${error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error)}`);
      // Whatever still loads would break the start of the next step.
      await page.waitForTimeout(delay + 1500);
    }
  };

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [start, key] of [
      ['/problemset', '/contests'],
      ['/contests', '/problemset'],
      ['/problemset', '/ratings'],
    ] as const) {
      await step(async () => {
        const result = await record(`press ${key} on ${start}`, start, (on) => pressOn(on, tab(key)), true);
        expectAnswer(result);
        expect(result.endLook.startsWith(`${key} `), `the tab ${result.endLook} looks current, not ${key}`);
      });
    }
    if (cases === 'tabs') return { checks, fails, times };

    await step(async () => {
      const byKey: Act = async (on) => {
        await on.locator(tab('/contests')).focus();
        await on.evaluate(
          'document.activeElement.dispatchEvent(new PointerEvent("pointerdown", { button: 1, bubbles: true }))',
        );
        await on.keyboard.press('Enter');
      };
      expectAnswer(await record('Enter on /contests', '/problemset', byKey, true));
    });
    await step(async () => {
      const inMore: Act = async (on) => {
        await on.locator('header.oc-bar .oc-nav__more').click();
        await on.waitForTimeout(300);
        await on.evaluate('__ocPress.arm()');
        await on.waitForTimeout(50);
        await pressOn(on, 'header.oc-bar .oc-barmenu a[data-key="/help"]');
      };
      const result = await record('press Help inside More', '/problemset', inMore, true);
      expectAnswer(result);
      expect(result.endLook.startsWith('/help '), `More carries ${result.endLook}, not Help`);
    });
    await step(async () => {
      const goes: Act = async (on) => {
        await on.evaluate(leave('/contest/2294'));
      };
      expectAnswer(await record('a script opens /contest/2294', '/problemset', goes, true));
    });
    await step(async () => {
      const goes: Act = async (on) => {
        await on.evaluate(leave('/blog/entry/159436'));
      };
      const result = await record('a page without a tab', '/problemset', goes, true);
      expect(result.change === null, `the mark or the tab changed ${String(result.change)} ms after the start`);
      const isShown = await page.evaluate<boolean>(`document.querySelector('.oc-nav__marker').offsetWidth > 0`);
      expect(!isShown, 'the bar of a page without a tab shows the mark');
    });

    for (const [name, options] of [
      ['a press with Cmd', { modifiers: ['Meta'] }],
      ['a press with the middle button', { button: 'middle' }],
    ] as const) {
      await step(async () => {
        const opens: Act = async (on) => {
          const opened = context.waitForEvent('page');
          await on
            .locator(tab('/contests'))
            .click({ ...options } as Parameters<ReturnType<Page['locator']>['click']>[0]);
          await (await opened).close();
        };
        const result = await record(name, '/problemset', opens, false);
        expect(
          result.change === null,
          `the mark moved ${String(result.change)} ms after a press that opens another tab`,
        );
        expectReturn(result, '/problemset');
      });
    }
    await step(async () => {
      const stops: Act = async (on) => {
        await on.evaluate('addEventListener("click", () => setTimeout(() => stop(), 250), { once: true })');
        await pressOn(on, tab('/contests'));
      };
      const result = await record('a stopped navigation', '/problemset', stops, false);
      expect(result.change !== null, 'the mark did not answer the press');
      expectReturn(result, '/problemset');
    });
    await step(async () => {
      const slides: Act = async (on) => {
        await on.locator(tab('/contests')).hover();
        await on.mouse.down();
        await on.mouse.move(700, 600, { steps: 5 });
        await on.mouse.up();
      };
      expectReturn(await record('a press that ends elsewhere', '/problemset', slides, false), '/problemset');
    });
    await step(async () => {
      const comesBack: Act = async (on) => {
        // Playwright switches the back-forward cache off, so the event that the cache sends stands in for it.
        await on.evaluate(`addEventListener('click', () => setTimeout(() => {
          stop();
          dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        }, 250), { once: true })`);
        await pressOn(on, tab('/contests'));
      };
      expectReturn(await record('back from the cache', '/problemset', comesBack, false), '/problemset');
    });
    await step(async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const result = await record('reduced motion', '/problemset', (on) => pressOn(on, tab('/contests')), true);
      expectAnswer(result);
      // The tab changes its look in the press, the mark is placed when that frame is laid out: one frame of the record.
      const way = (result.rest ?? 0) - (result.change ?? 0);
      expect(way <= 50, `the mark travels for ${String(way)} ms`);
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await step(async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      const inMenu: Act = async (on) => {
        await on.locator('header.oc-bar .oc-nav__more').click();
        await on.waitForTimeout(300);
        await on.evaluate('__ocPress.arm()');
        await on.waitForTimeout(50);
        await pressOn(on, 'header.oc-bar .oc-barmenu a[data-key="/contests"]');
      };
      const result = await record('390 px, press Contests in the menu', '/problemset', inMenu, true);
      expectAnswer(result);
      expect(result.endLook.startsWith('/contests '), `More carries ${result.endLook}, not Contests`);
    });
  } finally {
    await context.unroute(isPage);
    await page.close();
  }
  return { checks, fails, times };
}
