/**
 * Checks the search of the palette with real keys: the first row for short words, the theme list with its live preview,
 * Esc and Enter, a switch that turns over in its row, the search of one kind, and that nothing is cut from 390 to
 * 1920 px. With `--speed` it only measures: the time from a key to the drawn rows on a CPU 4 times slower, and the time
 * from Ctrl K to the open list. Exits with an error when a part fails or a time is over its budget.
 *
 * pnpm exec tsx tools/lab/checks/palette-search.mts <lab build> [--theme overclock-dark] [--speed | --counts]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { buildDir, ensureMirror, launchLab, openLabPage } from '../browser';
import { openState } from '../unseen/open-state.mts';
import { STATES } from '../unseen/states.mts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    counts: { type: 'boolean', default: false },
    theme: { type: 'string', default: 'overclock-dark' },
    speed: { type: 'boolean', default: false },
  },
});
const [build] = positionals;
const { theme } = values;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const FIELD = 'dialog.oc-palette[open] input';
const ACTIVE = 'dialog.oc-palette[open] .oc-palette__item.is-active';
const WIDTHS = [390, 768, 1280, 1920];
const TYPED = ['theme', 'iit bombay', 'water', 'settings', 'dp 1600', 'bangladesh', 'graph', '1900a', 'zqxjk'];
const KEY_BUDGET_MS = 16;
const OPEN_BUDGET_MS = 100;

const faults: string[] = [];
const expect = (isTrue: boolean, fault: string): void => {
  if (!isTrue) faults.push(fault);
};

/** Ctrl K, and a pause in which the lists are read, as a person needs to look at the field. */
async function openPalette(page: Page): Promise<void> {
  await page.keyboard.press('Control+k');
  await page.locator(FIELD).waitFor();
  await page.waitForTimeout(1500);
}

const activeText = async (page: Page): Promise<string> =>
  (await page.locator(`${ACTIVE} .oc-palette__title`).textContent()) ?? '';
const themeOf = (page: Page): Promise<string | null> => page.locator('html').getAttribute('data-oc-theme');

async function checkKeys(page: Page): Promise<void> {
  await openPalette(page);
  for (const [typed, title] of [
    ['th', 'Theme'],
    ['se', 'Customize Overclock'],
    ['settings', 'Customize Overclock'],
    ['iit bombay', 'IIT Bombay'],
    ['4a', 'Watermelon'],
    ['india', 'India'],
  ] as const) {
    await page.locator(FIELD).fill(typed);
    expect((await activeText(page)).startsWith(title), `"${typed}" selects "${await activeText(page)}", not ${title}`);
  }

  const before = await themeOf(page);
  await page.locator(FIELD).fill('');
  await page.keyboard.type('th');
  await page.keyboard.press('Enter');
  await page.locator('.oc-theme.is-active').waitFor();
  const shown = new Set<string | null>();
  for (let step = 0; step < 3; step++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    shown.add(await themeOf(page));
  }
  expect(shown.size === 3, `3 presses of the arrow showed ${String(shown.size)} themes`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  expect((await themeOf(page)) === before, 'Esc did not bring the old theme back');
  expect((await page.locator(FIELD).inputValue()) === 'th', 'Esc did not go back to the search');

  await page.locator(FIELD).fill('practice timer');
  const isOn = (): Promise<boolean> => page.locator(`${ACTIVE} .oc-palette__switch.is-on`).isVisible();
  const first = await isOn();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect((await isOn()) !== first, 'Enter did not turn the switch over in its row');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect((await isOn()) === first, 'a second Enter did not turn the switch back');

  await page.locator(FIELD).fill('iit');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  expect(
    (await page.locator(FIELD).inputValue()) === 'organizations: iit',
    'the right arrow did not search the one kind',
  );
  expect(
    (await page.locator('.oc-palette__kind.is-current').textContent())?.includes('Organizations') === true,
    'the kind is not marked',
  );
  await page.keyboard.press('Escape');
  expect((await page.locator(FIELD).inputValue()) === 'iit', 'Esc did not go back from the one kind');
  await page.keyboard.press('Escape');
  await page.locator('dialog.oc-palette[open]').waitFor({ state: 'detached' });

  await openPalette(page);
  await page.locator('.oc-palette__gear').click();
  await page.locator('.oc-settings-panel').waitFor();
  await page.keyboard.press('Escape');
}

/** Whether the palette is on top of everything at five of its points, and where the focus is. */
const onTop = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const dialog = document.querySelector('dialog.oc-palette[open]');
    if (!dialog?.contains(document.activeElement)) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return [0.1, 0.3, 0.5, 0.7, 0.9].every((part) =>
      dialog.contains(document.elementFromPoint(left + (right - left) * part, top + (bottom - top) * part)),
    );
  });

/** Opens the palette with `press`, and holds it to what a modal dialog does. The focus must come back at the end. */
async function checkIsolation(page: Page, place: string, press = 'Control+k'): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(globalThis, { ocReached: seen, ocHadFocus: document.activeElement });
    addEventListener(
      'focusin',
      ({ target }) => {
        if (target instanceof Element && !target.closest('dialog.oc-palette')) seen.push(target.outerHTML.slice(0, 80));
      },
      true,
    );
  });
  await page.keyboard.press(press);
  await page.locator(FIELD).waitFor();
  await page.waitForTimeout(600);
  expect(await onTop(page), `${place}: something is over the palette, or it has no focus`);
  // On a button of the palette too: a press on it takes the focus out of the field.
  for (const part of ['input', '.oc-palette__kind', '.oc-palette__gear'])
    for (const key of ['Tab', 'Shift+Tab']) {
      await page.locator(`dialog.oc-palette[open] ${part}`).first().focus();
      for (let step = 0; step < 12; step++) await page.keyboard.press(key);
      expect(await onTop(page), `${place}: ${key} from ${part} leaves the palette`);
    }
  const reached = await page.evaluate(() => (globalThis as unknown as { ocReached: string[] }).ocReached);
  expect(reached.length === 0, `${place}: the focus was on the page behind: ${reached.join(', ')}`);

  const session = await page.context().newCDPSession(page);
  const { nodes } = (await session.send('Accessibility.getFullAXTree')) as {
    nodes: {
      ignored: boolean;
      role?: { value?: string };
      name?: { value?: string };
      properties?: { name: string; value: { value?: unknown } }[];
      backendDOMNodeId?: number;
    }[];
  };
  const seen = nodes.filter(({ ignored }) => !ignored);
  const dialogs = seen.filter(({ role }) => role?.value === 'dialog');
  const isModal = dialogs[0]?.properties?.some(({ name, value }) => name === 'modal' && value.value === true);
  expect(
    dialogs.length === 1 && dialogs[0]?.name?.value === 'Jump to' && isModal === true,
    `${place}: a screen reader sees ${JSON.stringify(dialogs.map(({ name }) => name?.value))}, modal ${String(isModal)}`,
  );
  const outside: string[] = [];
  for (const { role, name, backendDOMNodeId } of seen) {
    if (!['link', 'button', 'textbox', 'heading', 'table', 'combobox'].includes(role?.value ?? '')) continue;
    const { object } = await session.send('DOM.resolveNode', { backendNodeId: backendDOMNodeId });
    const { result } = await session.send('Runtime.callFunctionOn', {
      objectId: object.objectId,
      functionDeclaration: "function () { return this.closest?.('dialog.oc-palette') !== null; }",
    });
    if (result.value !== true) outside.push(`${role?.value ?? ''} ${name?.value ?? ''}`);
  }
  await session.detach();
  expect(outside.length === 0, `${place}: a screen reader reaches the page: ${outside.slice(0, 4).join(', ')}`);

  await page.keyboard.press('Escape');
  await page.locator('dialog.oc-palette[open]').waitFor({ state: 'detached' });
  const strayed = await page.evaluate(() => {
    const { ocHadFocus: had } = globalThis as unknown as { ocHadFocus: Element };
    const now = document.activeElement;
    return had === now
      ? ''
      : `${had.outerHTML.slice(0, 120)} (on the page: ${String(had.isConnected)}), now ${now?.outerHTML.slice(0, 120) ?? ''}`;
  });
  expect(!strayed, `${place}: the focus did not come back to ${strayed}`);
}

const stateOf = (id: string) => {
  const state = STATES.find((one) => one.id === id);
  if (!state) throw new Error(`No state ${id}`);
  return state;
};

/** Over the comment editor, a popup of the site and the Desk in full screen, each with its own thing in focus. */
async function checkOverOtherLayers(context: BrowserContext): Promise<void> {
  for (const [id, field] of [
    ['comment-reply', '.current-comment-reply textarea'],
    ['ask-question', '#facebox textarea'],
  ] as const) {
    const { page, fault } = await openState(context, stateOf(id), theme, 1280);
    expect(!fault, `${id} did not open: ${fault}`);
    await page.locator(field).first().focus();
    await checkIsolation(page, id);
    await page.close();
  }
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { sync: { set(items: object): Promise<void> } } };
    };
    await chrome.storage.sync.set({ settings: { problemLayout: 'desk' } });
  });
  const { page } = await openLabPage(context, '/contest/2294/problem/A', theme);
  await page.evaluate(() => document.documentElement.requestFullscreen());
  await page.waitForTimeout(800);
  const isDesk = await page.evaluate(
    () => document.documentElement.dataset.ocProblemLayout === 'desk' && document.fullscreenElement !== null,
  );
  expect(isDesk, 'the full screen desk did not open');
  await page.locator('.oc-problem-head__tools :is(a, button)').first().focus();
  await checkIsolation(page, 'full screen desk');
  await page.close();
}

const REST_MS = 5000;

/**
 * Whether the function at a place of the build is one of the two of the timing recorder (`dev/perf-probe.ts`), which only
 * development builds have. A busy machine draws a slow frame, and that wakes the recorder, not the palette.
 */
function isTimingRecorder(url: string, line: number, column: number): boolean {
  const file = join(buildDir(build!), decodeURIComponent(new URL(url).pathname));
  const source = existsSync(file) ? (readFileSync(file, 'utf8').split('\n')[line - 1] ?? '') : '';
  return (
    source.slice(0, column - 1).endsWith('new PerformanceObserver(') &&
    /\.scripts\.filter\(|\.hadRecentInput/u.test(source.slice(column - 1, column + 100))
  );
}

/** The scripts of ours that run while nobody touches the page, by their place in the build, with how often. */
async function scriptsAtRest(page: Page): Promise<Map<string, number>> {
  const session = await page.context().newCDPSession(page);
  const calls = new Map<string, number>();
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const { name, args } of value as {
      name?: string;
      args?: { data?: { url?: string; lineNumber?: number; columnNumber?: number } };
    }[]) {
      const { url = '', lineNumber = 0, columnNumber = 0 } = args?.data ?? {};
      if (name !== 'FunctionCall' || !url.startsWith('chrome-extension:')) continue;
      if (isTimingRecorder(url, lineNumber, columnNumber)) continue;
      const place = `${url.split('/').at(-1) ?? ''}:${String(lineNumber)}:${String(columnNumber)}`;
      calls.set(place, (calls.get(place) ?? 0) + 1);
    }
  });
  await session.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline' });
  await page.waitForTimeout(REST_MS);
  const done = new Promise((resolve) => {
    session.once('Tracing.tracingComplete', resolve);
  });
  await session.send('Tracing.end');
  await done;
  await session.detach();
  return calls;
}

/**
 * With the palette open and nobody touching it, no script of ours runs that does not run on the page without it (the
 * clock of Codeforces wakes the observers of the page every second), and nothing of the palette moves.
 */
async function checkRest(page: Page): Promise<void> {
  await page.waitForTimeout(4000);
  const without = await scriptsAtRest(page);
  await openPalette(page);
  for (const text of ['', 'iit']) {
    await page.locator(FIELD).fill(text);
    await page.waitForTimeout(4000);
    const added = [...(await scriptsAtRest(page))].filter(([place]) => !without.has(place));
    const moving = await page.evaluate(
      () =>
        document.getAnimations().filter(({ playState, effect }) => {
          const target = effect instanceof KeyframeEffect ? effect.target : null;
          return playState === 'running' && target?.closest('dialog.oc-palette') != null;
        }).length,
    );
    const ran = added.map(([place, times]) => `${place} ${String(times)}x`).join(', ');
    console.log(
      `${build}: at rest with "${text}" for ${String(REST_MS / 1000)} s, added to the page: ${ran || 'no script'}, ${String(moving)} animations`,
    );
    expect(added.length === 0 && moving === 0, `the palette does not come to rest with "${text}"`);
  }
  console.log(
    `${build}: without the palette: ${[...without].map(([place, times]) => `${place} ${String(times)}x`).join(', ') || 'no script'}`,
  );
  await page.locator(FIELD).fill('');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

const STYLED_BUDGET = 1500;

/** How many elements Chrome styles again while `act` runs, over all its style runs. */
async function styledElements(page: Page, act: () => Promise<void>): Promise<number> {
  const session = await page.context().newCDPSession(page);
  const counts: number[] = [];
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value as { name?: string; args?: { elementCount?: number } }[])
      if (event.name === 'UpdateLayoutTree') counts.push(event.args?.elementCount ?? 0);
  });
  await session.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline' });
  await act();
  const done = new Promise((resolve) => {
    session.once('Tracing.tracingComplete', resolve);
  });
  await session.send('Tracing.end');
  await done;
  await session.detach();
  return counts.reduce((sum, count) => sum + count, 0);
}

/** The palette must not make Chrome style the page behind it again: a problem list has over 5,000 elements. */
async function checkStyleCounts(page: Page): Promise<void> {
  const all = await page.evaluate(() => document.querySelectorAll('*').length);
  const opened = await styledElements(page, () => openPalette(page));
  const closed = await styledElements(page, async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  });
  console.log(
    `${build}: styled again on open ${String(opened)}, on close ${String(closed)}, page ${String(all)} elements`,
  );
  expect(opened <= STYLED_BUDGET, `opening styles ${String(opened)} elements`);
  expect(closed <= STYLED_BUDGET, `closing styles ${String(closed)} elements`);
}

/** The texts and controls that are wider than their box, or outside the dialog. */
const cutParts = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const dialog = document.querySelector('dialog.oc-palette');
    if (!dialog) return ['no dialog'];
    const frame = dialog.getBoundingClientRect();
    const parts = dialog.querySelectorAll<HTMLElement>(
      '.oc-palette__gear, .oc-palette__kind, .oc-palette__kind-label, .oc-palette__kind-top, .oc-palette__try button, .oc-palette__group > *, .is-best .oc-palette__title, .oc-palette__item, .oc-palette__meta, .oc-palette__when, .oc-palette__when > *',
    );
    const cut = [...parts].filter((part) => {
      const box = part.getBoundingClientRect();
      return (
        box.width > 0 &&
        (part.scrollWidth > part.clientWidth + 1 || box.left < frame.left || box.right > frame.right + 0.5)
      );
    });
    const field = dialog.querySelector('input');
    // Classic keeps the width of Codeforces, which is wider than a phone with the palette closed too.
    const isSideways =
      document.documentElement.hasAttribute('data-oc-theme') &&
      document.documentElement.scrollWidth > document.documentElement.clientWidth;
    return [
      ...cut.map((part) => `${part.className}: ${part.textContent.slice(0, 40)}`),
      ...(field && field.clientWidth < 150 ? [`the field is ${String(field.clientWidth)} px wide`] : []),
      ...(frame.bottom > innerHeight ? ['the dialog ends below the window'] : []),
      ...(isSideways ? ['the page scrolls sideways'] : []),
    ];
  });

async function checkWidths(page: Page): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await openPalette(page);
    for (const typed of ['', 'th', 'iit', 'water', 'organizations: iit', 'theme ', 'problem layout: ']) {
      await page.locator(FIELD).fill(typed);
      const cut = await cutParts(page);
      expect(cut.length === 0, `${String(width)} px, "${typed}": ${cut.slice(0, 4).join(' | ')}`);
    }
    await page.locator(FIELD).fill('');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
}

interface Times {
  /** From the key to the end of the script that draws the rows. */
  readonly script: number[];
  /** From the key to the frame that shows them. */
  readonly frame: number[];
  readonly open: number[];
  /** Every text with its time to the rows. */
  readonly slow: [string, number][];
}

const at = (times: readonly number[], share: number): number =>
  times.toSorted((a, b) => a - b)[Math.min(times.length - 1, Math.floor(times.length * share))] ?? 0;
const summary = (times: readonly number[]): string =>
  `median ${at(times, 0.5).toFixed(1)}, 95% ${at(times, 0.95).toFixed(1)}, most ${at(times, 1).toFixed(1)} ms (${String(times.length)})`;

async function measureSpeed(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    const times = {
      script: [] as number[],
      frame: [] as number[],
      open: [] as number[],
      slow: [] as [string, number][],
    };
    Object.assign(globalThis, { ocTimes: times });
    let keyAt = 0;
    addEventListener(
      'input',
      () => {
        keyAt = performance.now();
      },
      true,
    );
    addEventListener('input', () => {
      const start = keyAt;
      times.script.push(performance.now() - start);
      const typed = document.querySelector<HTMLInputElement>('dialog.oc-palette[open] input')?.value ?? '';
      times.slow.push([typed, performance.now() - start]);
      requestAnimationFrame(() => {
        setTimeout(() => times.frame.push(performance.now() - start), 0);
      });
    });
    let openAt = 0;
    addEventListener(
      'keydown',
      (event) => {
        if (event.key.toLowerCase() === 'k' && event.ctrlKey) openAt = performance.now();
      },
      true,
    );
    new MutationObserver(() => {
      if (!openAt || !document.querySelector('dialog.oc-palette[open] .oc-palette__item')) return;
      const start = openAt;
      openAt = 0;
      requestAnimationFrame(() => {
        setTimeout(() => times.open.push(performance.now() - start), 0);
      });
    }).observe(document.body, { childList: true, subtree: true });
  });
  for (let round = 0; round < 5; round++) {
    await page.keyboard.press('Control+k');
    await page.locator(FIELD).waitFor();
    await page.waitForTimeout(round ? 800 : 6000);
    if (round < 3)
      for (const typed of TYPED) {
        await page.locator(FIELD).fill('');
        for (const letter of typed) {
          await page.keyboard.type(letter);
          await page.waitForTimeout(90);
        }
      }
    await page.locator(FIELD).fill('');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  const times = await page.evaluate(() => (globalThis as unknown as { ocTimes: Times }).ocTimes);
  console.log(`${build}, CPU 4 times slower`);
  console.log(`  key to rows in the page: ${summary(times.script)}`);
  const slowest = times.slow.toSorted((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(`  slowest texts: ${slowest.map(([typed, ms]) => `"${typed}" ${ms.toFixed(0)}`).join(', ')}`);
  console.log(`  key to the drawn frame:  ${summary(times.frame)}`);
  console.log(`  Ctrl K to the open list: ${summary(times.open)}`);
  expect(at(times.script, 0.95) <= KEY_BUDGET_MS, `a key takes ${at(times.script, 0.95).toFixed(1)} ms`);
  expect(at(times.open, 0.5) <= OPEN_BUDGET_MS, `opening takes ${at(times.open, 0.5).toFixed(1)} ms`);
}

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1280, height: 800 }, scale: 1, keepProfile: false });
try {
  const { page } = await openLabPage(lab.context, '/problemset', theme);
  await page.waitForTimeout(1500);
  if (values.speed) await measureSpeed(page);
  else if (values.counts) await checkStyleCounts(page);
  else {
    await checkStyleCounts(page);
    await checkRest(page);
    await page.locator('a[href]').first().focus();
    await checkIsolation(page, 'problem list');
    await checkKeys(page);
    await checkWidths(page);
    await page.close();
    await checkOverOtherLayers(lab.context);
  }
} finally {
  await lab.close();
}
for (const fault of faults) console.error(`FAIL ${fault}`);
if (faults.length) process.exitCode = 1;
else console.log(`${build}: the search of the palette is right`);
