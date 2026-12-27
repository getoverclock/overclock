/**
 * The room to read on a problem page (D311): in Column, Desk and Bench everything over the problem leaves one to one
 * with the scroll and is there again at the top. Turns the wheel in small steps down over the point where the last of it
 * has left, and up again, on a long and on a short statement, in the window sizes of laptops and of a large monitor.
 * Fails when the text moves by anything but the scroll, when the page moves by itself, when the right side leaves the
 * lower edge of the window or changes its size back and forth, and when the header is not whole at the top. In Desk and
 * Bench it also types at the end of a long code in a scrolled page: the page may not move and the line of the caret stays
 * in view. A control of the header with the focus must be in view, Home and the up button lead back, the time left of a
 * running contest is there in a scrolled page, "Always" keeps the bar, and less motion changes nothing. Prints the
 * height of the statement in view at the top and while reading.
 *
 * It also checks that the place in the text stays through a reload, a link, a search in the page, the back button and
 * Zen, that the keys scroll the page, that the drag lines work while the header is half gone, and that the wheel over
 * the samples or the code never moves the page.
 *
 * pnpm exec tsx tools/lab/checks/reading-space.mts <lab build> [--theme overclock-dark] [--sizes 1366x650,1536x730]
 */
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { withRoundRunning } from '../derived-round';
import { labOrigin } from '../paths';

const VIEWS = ['column', 'desk', 'bench'] as const;
type View = (typeof VIEWS)[number];
const LONG = '/problemset/problem/2296/J';
const CONTEST = 2294;
const CONTEST_PROBLEM = `/contest/${String(CONTEST)}/problem/A`;
const LAPTOP = [1366, 650] as const;
/** Pixels of one step of the wheel: smaller than any part that leaves, so a jump back between two steps shows. */
const STEP = 7;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    theme: { type: 'string', default: 'overclock-dark' },
    sizes: { type: 'string', default: '1366x650,1536x730,1280x720,1440x790,1920x970,1920x1080' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: LAPTOP[0], height: LAPTOP[1] },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
await lab.context.addInitScript('globalThis.__name = (f) => f');
const faults: string[] = [];

interface Opened {
  readonly view: View;
  readonly size: readonly [number, number];
  readonly path?: string;
  readonly short?: boolean;
  readonly running?: boolean;
  readonly pins?: string;
}

async function open({ view, size, path = LONG, short, running, pins = '' }: Opened): Promise<Page> {
  const { page } = await openLabPage(lab.context, `${path}#oc-layout=${view}${pins}`, values.theme, async (tab) => {
    await tab.setViewportSize({ width: size[0], height: size[1] });
    if (!short && !running) return;
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === path,
      async (route) => {
        const answer = await route.fetch();
        let html = await answer.text();
        if (running) html = withRoundRunning(html, CONTEST);
        if (short) {
          const cut = html.replace(
            /(class="problem-statement">[\s\S]*?<\/div><\/div><div><p>)[\s\S]*?(<div class="sample-tests">)/,
            '$1One line.</p></div>$2',
          );
          if (cut === html) throw new Error('the statement was not cut');
          html = cut;
        }
        return route.fulfill({ response: answer, body: html });
      },
    );
  });
  return page;
}

interface Look {
  readonly y: number;
  readonly end: number;
  /** The lower edge of the last thing over the statement. */
  readonly over: number;
  readonly bar: number;
  readonly text: number;
  readonly statement: number;
  /** The first box of the right side and its lower edge; `null` in Column. */
  readonly work: { readonly top: number; readonly bottom: number; readonly editor: number } | null;
}

const look = (page: Page): Promise<Look> =>
  page.evaluate(() => {
    const box = (selector: string): DOMRect | undefined => document.querySelector(selector)?.getBoundingClientRect();
    const holder = box('#pageContent > .problemindexholder');
    const footer = document.querySelector('#footer');
    const drawn = [...document.querySelectorAll('.oc-work-side > *')]
      .filter((part) => part.getClientRects().length)
      .map((part) => part.getBoundingClientRect());
    const isSplit = document.documentElement.hasAttribute('data-oc-problem-layout') && drawn.length > 0;
    const parts = ['header.oc-bar', '.oc-head', '#pageContent > .oc-problem-head'].map(
      (part) => box(part)?.bottom ?? 0,
    );
    const lower = isSplit ? Math.min(innerHeight, footer?.getBoundingClientRect().top ?? innerHeight) : innerHeight;
    return {
      y: scrollY,
      end: document.documentElement.scrollHeight - innerHeight,
      over: Math.max(...parts),
      bar: box('header.oc-bar')?.top ?? NaN,
      text: box('.problem-statement > div:not(.header) p')?.top ?? NaN,
      statement: Math.round(Math.min(lower, holder?.bottom ?? 0) - Math.max(0, holder?.top ?? 0)),
      work: isSplit
        ? {
            top: Math.min(...drawn.map(({ top }) => top)),
            bottom: Math.max(...drawn.map(({ bottom }) => bottom)),
            editor: box('.oc-editor__text')?.height ?? 0,
          }
        : null,
    };
  });

const settled = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        }),
      ),
  );

/** Turns the wheel over the statement by `delta` and waits until the page stands. */
async function turn(page: Page, delta: number): Promise<Look> {
  const from = await look(page);
  const wanted = Math.min(from.end, Math.max(0, from.y + delta));
  await page.mouse.wheel(0, delta);
  await page.waitForFunction((y) => Math.abs(scrollY - y) < 1, wanted, { timeout: 2000 }).catch(() => undefined);
  await settled(page);
  return look(page);
}

const near = (a: number, b: number, by = 1): boolean => Math.abs(a - b) <= by;

async function judge(opened: Opened): Promise<void> {
  const { view, size, short } = opened;
  const where = `${view} ${size.join('x')}${short ? ' short' : ''}`;
  const say = (fault: string): void => void faults.push(`${where}: ${fault}`);
  const page = await open(opened);
  const top = await look(page);
  if (top.y !== 0 || top.bar !== 8) say('the page does not open with its header');
  if (view !== 'column' && !top.work) say('the page is not drawn in two sides');
  await page.mouse.move(size[0] / 4, size[1] * 0.7);
  const down = Math.ceil((top.over + 60) / STEP);
  let last = top;
  const step = async (delta: number): Promise<void> => {
    const now = await turn(page, delta);
    const way = Math.sign(delta);
    if (!near(now.y, Math.min(top.end, Math.max(0, last.y + delta))))
      say(`one step of ${String(delta)} px moves the page from ${String(last.y)} to ${String(now.y)}`);
    if (!near(now.text - top.text, -now.y))
      say(`at ${String(now.y)} px the text moved by ${String(now.text - top.text)}`);
    if (now.end !== top.end) say(`at ${String(now.y)} px the page has another height`);
    if (now.work && last.work && top.work) {
      if (!near(now.work.bottom, top.work.bottom)) say(`at ${String(now.y)} px the lower edge of the right side moves`);
      if ((now.work.top - last.work.top) * way > 0.5) say(`at ${String(now.y)} px the right side jumps back`);
      if ((now.work.editor - last.work.editor) * way < -0.5) say(`at ${String(now.y)} px the code box jumps back`);
    }
    last = now;
  };
  for (let i = 0; i < down; i++) await step(STEP);
  const read = last;
  // Nothing may move by itself once the hand is still
  await page.waitForTimeout(400);
  if ((await look(page)).y !== read.y) say('the page goes on after the last step');
  // A page of Column that is not long enough cannot scroll all of it away
  const canLeave = view !== 'column' || top.end >= top.over;
  if (canLeave && read.over > 0) say(`${String(read.over)} px of the header stay in view`);
  if (read.work && !(read.work.top <= 12)) say(`the right side starts at ${String(read.work.top)} px`);
  for (let i = 0; i < down; i++) await step(-STEP);
  const back = last;
  if (back.y !== 0 || back.bar !== top.bar || back.over !== top.over || back.statement !== top.statement)
    say('the header is not back at the top');
  await turn(page, Math.min(top.end, top.over + 200));
  await page.keyboard.press('Home');
  await page.waitForFunction(() => scrollY === 0, undefined, { timeout: 2000 }).catch(() => undefined);
  if ((await look(page)).bar !== 8) say('Home does not bring the header back');
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) say('scrolls sideways');
  console.log(
    JSON.stringify({
      view,
      size: size.join('x'),
      short: short ?? false,
      over: top.over,
      statementAtTop: top.statement,
      statementReading: read.statement,
      editorAtTop: top.work?.editor,
      editorReading: read.work?.editor,
    }),
  );
  await page.close();
}

/** Types at the end of a long code while the statement is scrolled, and wheels over the code. */
async function judgeTyping(view: View): Promise<void> {
  const say = (fault: string): void => void faults.push(`typing in ${view}: ${fault}`);
  const page = await open({ view, size: LAPTOP });
  const code = page.locator('.oc-submit .oc-editor__text');
  for (const y of [0, 40, 600]) {
    await code.fill('');
    await page.evaluate((to) => {
      window.scrollTo(0, to);
    }, y);
    await settled(page);
    await code.focus();
    const start = await page.evaluate(() => scrollY);
    if (start !== y) say(`the focus moves the page from ${String(y)} to ${String(start)}`);
    for (let line = 0; line < 40; line++) {
      if (line) await page.keyboard.press('Enter');
      await page.keyboard.type(`x${String(line)}`);
      const now = await page.evaluate(() => {
        const text = document.querySelector<HTMLTextAreaElement>('.oc-submit .oc-editor__text');
        const foot = document.querySelector('.oc-submit .oc-editor-card__foot')?.getBoundingClientRect();
        if (!text || !foot) throw new Error('no code box');
        return {
          y: scrollY,
          below: text.scrollHeight - text.scrollTop - text.clientHeight,
          covered: text.getBoundingClientRect().bottom - foot.top,
          foot: innerHeight - foot.bottom,
        };
      });
      if (now.y !== start) return say(`line ${String(line)} moves the page from ${String(start)} to ${String(now.y)}`);
      if (now.below > 16 || now.covered > 2 || now.foot < 0)
        return say(`the line of the caret is out of view at line ${String(line)}: ${JSON.stringify(now)}`);
    }
    // The wheel over the code moves the code alone, also past its first line
    const box = await code.boundingBox();
    if (!box) throw new Error('no code box');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -120);
    await page.waitForTimeout(300);
    if ((await page.evaluate(() => scrollY)) !== start) say('the wheel over the code scrolls the page');
  }
  await page.close();
}

async function judgeWaysBack(view: View): Promise<void> {
  const say = (fault: string): void => void faults.push(`ways back in ${view}: ${fault}`);
  const page = await open({ view, size: LAPTOP });
  const away = async (): Promise<void> => {
    await page.evaluate(() => {
      window.scrollTo(0, 700);
    });
    await page.waitForTimeout(700);
  };
  await away();
  const up = page.locator('.button-up');
  if (!(await up.isVisible())) say('no up button in a scrolled page');
  else {
    const covers = await up.evaluate((button) => {
      const own = button.getBoundingClientRect();
      return [...document.querySelectorAll('.problem-statement p, .oc-submit, .oc-tests, #footer')].some((part) => {
        const box = part.getBoundingClientRect();
        return box.right > own.left && box.left < own.right && box.bottom > own.top && box.top < own.bottom;
      });
    });
    if (view !== 'column' && covers) say('the up button covers a part of the page');
    await up.click();
    await page.waitForFunction(() => scrollY === 0, undefined, { timeout: 3000 }).catch(() => undefined);
    if ((await look(page)).bar !== 8) say('the up button does not lead to the header');
  }
  for (const part of ['.oc-bar .oc-jump', '.oc-head .oc-tabs a', '.oc-problem-head__toolbar .oc-button']) {
    await away();
    const seen = await page.evaluate((selector) => {
      const control = document.querySelector<HTMLElement>(selector);
      control?.focus();
      return control === document.activeElement;
    }, part);
    await page.waitForTimeout(300);
    const box = await page.locator(part).first().boundingBox();
    if (!seen || !box || box.y < 0 || box.y + box.height > LAPTOP[1]) say(`the focus is on ${part}, out of view`);
  }
  if (view !== 'column') {
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.click('.oc-sidebar-tools .oc-button');
    const sheet = page.locator('#sidebar');
    for (const y of [0, 700]) {
      await page.evaluate((to) => {
        window.scrollTo(0, to);
      }, y);
      await page.waitForTimeout(200);
      const box = await sheet.boundingBox();
      if (!box || box.y < 0 || box.y + box.height > LAPTOP[1] || box.x + box.width > LAPTOP[0])
        say(`the Sidebar sheet is not whole at ${String(y)} px: ${JSON.stringify(box)}`);
    }
  }
  await page.close();

  const always = await open({ view, size: LAPTOP, pins: '&oc-bar=dock,sticky=always' });
  await always.evaluate(() => {
    window.scrollTo(0, 700);
  });
  await always.waitForTimeout(300);
  const kept = await look(always);
  const bar = await always.evaluate(() => document.querySelector('header.oc-bar')?.getBoundingClientRect().bottom ?? 0);
  if (kept.bar !== 8) say('"Always" does not keep the bar');
  if (kept.work && (kept.work.top < bar || kept.work.top > bar + 16)) say('"Always" and the right side do not fit');
  await always.close();
}

/** Moves the page to `y` and waits for the frame that shows it. */
async function scrollTo(page: Page, y: number): Promise<void> {
  await page.evaluate((to) => {
    window.scrollTo(0, to);
  }, y);
  await settled(page);
}

/** The place in the text through a reload, a link, a search in the page, the back button, the keys and Zen. */
async function judgePlace(view: View): Promise<void> {
  const say = (fault: string): void => void faults.push(`place in ${view}: ${fault}`);
  const page = await open({ view, size: LAPTOP });
  const yNow = (): Promise<number> => page.evaluate(() => scrollY);
  for (const [key, least] of [
    ['ArrowDown', 30],
    ['PageDown', 400],
    ['Space', 400],
  ] as const) {
    await scrollTo(page, 0);
    await page.keyboard.press(key);
    await page.waitForTimeout(500);
    if ((await yNow()) < least) say(`${key} moves the page by ${String(await yNow())} px`);
  }
  await scrollTo(page, 700);
  const seen = await look(page);
  await page.reload();
  await page.waitForSelector('header.oc-bar', { state: 'attached' });
  await page.waitForTimeout(2500);
  const again = await look(page);
  // The formulas of Codeforces come after Chrome has put the page at its place, with the extension off too
  if (!near(again.text, seen.text, 28))
    say(`a reload moves the text from ${String(seen.text)} to ${String(again.text)} px`);
  await page.evaluate(() => {
    document.querySelectorAll('.problem-statement p')[8]?.setAttribute('id', 'oc-lab-place');
    location.hash = 'oc-lab-place';
  });
  await page.waitForTimeout(300);
  const linked = await page.locator('#oc-lab-place').boundingBox();
  if (!linked || linked.y < 0 || linked.y > 120) say(`a link puts its place at ${String(linked?.y)} px`);
  await page.goBack();
  await page.waitForTimeout(500);
  if (!near(await yNow(), again.y, 2)) say(`the back button leads to ${String(await yNow())} px`);
  await scrollTo(page, 0);
  const found = await page.evaluate(() => {
    const words =
      document
        .querySelectorAll('.problem-statement p')[12]
        ?.textContent.trim()
        .split(/[^\w ]/)[0] ?? '';
    const isFound = (window as unknown as { find(text: string): boolean }).find(words);
    const box = getSelection()?.getRangeAt(0).getBoundingClientRect();
    return { words, isFound, top: box?.top ?? -1, bottom: box?.bottom ?? -1 };
  });
  await page.waitForTimeout(200);
  if (!found.isFound || found.top < 0 || found.bottom > LAPTOP[1] - 24)
    say(`a search in the page shows its place out of view: ${JSON.stringify(found)}`);
  if (view !== 'column') {
    await scrollTo(page, 700);
    const block = (): Promise<string> =>
      page.evaluate(
        () =>
          [...document.querySelectorAll('.problem-statement p')].find(
            (part) => part.getBoundingClientRect().bottom > 90,
          )?.textContent ?? '',
      );
    const before = await block();
    await page.keyboard.press('z');
    await page.waitForTimeout(1200);
    if (!(await page.evaluate(() => document.documentElement.hasAttribute('data-oc-zen')))) say('Z opens no Zen mode');
    await page.keyboard.press('z');
    await page.waitForTimeout(1200);
    const after = await look(page);
    if (after.work?.top !== seen.work?.top) say('Zen does not give the right side back');
    if ((await block()) !== before) say('Zen and back lose the place in the text');
  }
  await page.close();
}

/** The drag lines while the header is half gone, and the wheel over the parts of the right side. */
async function judgeRightSide(view: View): Promise<void> {
  const say = (fault: string): void => void faults.push(`right side of ${view}: ${fault}`);
  const page = await open({ view, size: LAPTOP });
  const half = 60;
  await scrollTo(page, half);
  const sizeOf = (selector: string, side: 'width' | 'height'): Promise<number> =>
    page.evaluate(([part, name]) => document.querySelector(part)?.getBoundingClientRect()[name as 'width'] ?? 0, [
      selector,
      side,
    ] as const);
  for (const [line, part, side, by] of [
    ['.oc-split-line--sides', '#pageContent > .problemindexholder', 'width', [-30, 0]],
    view === 'desk'
      ? ['.oc-split-line--samples', '.oc-side-samples', 'height', [0, -30]]
      : ['.oc-split-line--tests', '.oc-tests', 'height', [0, -30]],
  ] as [string, string, 'width' | 'height', [number, number]][]) {
    const before = await sizeOf(part, side);
    const box = await page.locator(line).boundingBox();
    if (!box) throw new Error(`${line} is not drawn`);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by[0], y + by[1], { steps: 5 });
    await page.mouse.up();
    await settled(page);
    const changed = (await sizeOf(part, side)) - before;
    const wanted = line.endsWith('tests') ? 30 : -30;
    if (!near(changed, wanted, 2)) say(`a drag of ${line} by 30 px changes ${part} by ${String(changed)} px`);
    if ((await page.evaluate(() => scrollY)) !== half) say(`a drag of ${line} moves the page`);
    const now = await look(page);
    if (now.work && !near(now.work.top, now.over)) say(`after a drag the right side starts at ${String(now.work.top)}`);
  }
  // With no code and with long code, with samples that fit and that do not: the page stands
  for (const code of ['', Array.from({ length: 60 }, (_, at) => `int x${String(at)};`).join('\n')]) {
    await page.locator('.oc-submit .oc-editor__text').fill(code);
    await scrollTo(page, half);
    for (const part of ['.oc-submit .oc-editor__text', view === 'desk' ? '.oc-side-samples' : '.oc-tests']) {
      const box = await page.locator(part).boundingBox();
      if (!box) throw new Error(`${part} is not drawn`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (const delta of [120, -120]) {
        for (let i = 0; i < 15; i++) await page.mouse.wheel(0, delta);
        await page.waitForTimeout(250);
        const y = await page.evaluate(() => scrollY);
        if (y !== half) say(`the wheel over ${part} (${code ? 'long' : 'no'} code) moves the page to ${String(y)}`);
        await scrollTo(page, half);
      }
    }
  }
  // The right side is in view as a whole, so the focus on its code has nothing to bring into view
  await scrollTo(page, 400);
  const moved = await page.evaluate(() => {
    const code = document.querySelector<HTMLElement>('.oc-submit .oc-editor__text');
    if (!code) throw new Error('no code box');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const from = scrollY;
    code.focus();
    code.scrollIntoView({ block: 'nearest' });
    return scrollY - from;
  });
  if (moved) say(`the focus on the code moves a scrolled page by ${String(moved)} px`);
  await page.close();
}

/** The time left stands in a scrolled page, and the page is the same for a person who asks for less motion. */
async function judgeContest(view: View): Promise<void> {
  const page = await open({ view, size: LAPTOP, path: CONTEST_PROBLEM, running: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    window.scrollTo(0, 700);
  });
  await page.waitForTimeout(1300);
  const clocks = await page.evaluate(() =>
    [...document.querySelectorAll('[role="timer"], .oc-contest-line__label')]
      .filter((clock) => {
        const box = clock.getBoundingClientRect();
        return (
          box.height > 0 &&
          box.top >= 0 &&
          box.bottom <= innerHeight &&
          clock.checkVisibility({ opacityProperty: true })
        );
      })
      .map((clock) => clock.textContent),
  );
  if (clocks.length !== 1 || !/^1:\d\d:\d\d left/.test(clocks[0] ?? ''))
    faults.push(`contest in ${view}: the time left in a scrolled page is ${JSON.stringify(clocks)}`);
  const { over, work } = await look(page);
  if (over > 0) faults.push(`contest in ${view}: ${String(over)} px of the header stay in view`);
  if (work && work.top > 12) faults.push(`contest in ${view}: with less motion the right side does not grow`);
  await page.close();
}

const sizes = values.sizes.split(',').map((size) => size.split('x').map(Number) as [number, number]);
const jobs = VIEWS.flatMap((view) => [
  ...sizes.map((size) => (): Promise<void> => judge({ view, size })),
  (): Promise<void> => judge({ view, size: LAPTOP, short: true }),
  (): Promise<void> => judgeWaysBack(view),
  (): Promise<void> => judgeContest(view),
  ...(view === 'column' ? [] : [(): Promise<void> => judgeTyping(view)]),
]);
async function work(): Promise<void> {
  for (let job = jobs.shift(); job; job = jobs.shift())
    await job().catch((error: unknown) => faults.push(String(error).slice(0, 300)));
}
try {
  await Promise.all([work(), work(), work(), work()]);
  // One at a time: Zen and the drag lines are stored, and the other pages would follow them
  jobs.push(
    ...VIEWS.map((view) => (): Promise<void> => judgePlace(view)),
    (): Promise<void> => judgeRightSide('desk'),
    (): Promise<void> => judgeRightSide('bench'),
  );
  await work();
} finally {
  await lab.close();
}
for (const fault of faults) console.error(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, faults: faults.length }));
if (faults.length) process.exitCode = 1;
