/**
 * Checks Column, Desk and Bench on the problem page with real input and with the choice saved as a person saves it:
 * nothing moves on load, Submit and the limits of each side, the drag lines, the tests panel, the key D, the fallback
 * under 1120 px, no sideways scroll, Zen from a split and back, a control that costs the page nothing, the pairs of
 * a sample, hidden ratings and tags, and the code colors in the sides' code box after every way its size changes.
 * The samples of Desk have a drag line that keeps its limits, no fade, a scrollbar while they do not fit, a closed end
 * on a sample that is cut, and no empty room while they fit.
 * Then it loads Desk and Bench with a page that arrives in pieces, cut inside Codeforces' footer, on a slow processor:
 * every part of the footer, the samples and the code box stand from their first frame where they stand at the end, with
 * a saved share for the samples. Two quick presses of D on a slow processor end where the second one put the page, with
 * no step back between. Exits with an error and names what is off.
 *
 * pnpm exec tsx tools/lab/checks/problem-layouts.mts <lab build> [theme] [--footer-only [--runs 10]] [--long-line]
 *   [--samples-only] [--quick-keys-only [--runs 24]]
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { labOrigin } from '../paths';

type Layout = 'column' | 'desk' | 'bench';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'footer-only': { type: 'boolean', default: false },
    'long-line': { type: 'boolean', default: false },
    'samples-only': { type: 'boolean', default: false },
    'quick-keys-only': { type: 'boolean', default: false },
    runs: { type: 'string', default: '1' },
  },
});
const [build, theme = 'overclock-dark'] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const SHORT = '/problemset/problem/4/A';
const LONG = '/problemset/problem/2296/J';
const CONTEST = '/contest/2294/problem/A';
/** Shown without its samples, and opened by no other step: Codeforces tells about a statement that has changed. */
const BARE = '/gym/106905/problem/A';
/** A rating and tags that no other words of the page hold, on the page with `variant=spoilers`. */
const RATING = '3271';
const TAGS = ['brute force', 'geometry'] as const;
/** Saved writes to the settings wait 400 ms after a drag line moved. */
const SAVED_MS = 900;
/** Desk: the least heights of the samples after a drag and of the code box, with a drag and without one. */
const SAMPLES_MIN = 96;
const CODE_MIN = 160;
/** A code box narrower than 560 px has two bars of 34 px. */
const NARROW_CODE_MIN = 194;
/** The code box of Bench keeps 12 lines. */
const BENCH_CODE_MIN = 300;
/** The rows of Desk around the samples and the code box. */
const DESK_ROWS = 52;

const fails: string[] = [];
let checked = 0;
const expect = (ok: boolean, what: string): void => {
  checked++;
  if (!ok) fails.push(what);
};
const near = (a: number, b: number, tolerance = 1): boolean => Math.abs(a - b) <= tolerance;

/** Runs in the page before its own scripts: the first frames of the sides and what is in them, and every shift. */
function watchLoad(): void {
  const frames: { layout: string | null; left: number; tests: number; samples: number; card: number }[] = [];
  const shifts: { value: number; at: number; nodes: string[] }[] = [];
  Object.assign(window, { ocFrames: frames, ocShifts: shifts });
  interface Source {
    node: Node | null;
    previousRect: DOMRectReadOnly;
    currentRect: DOMRectReadOnly;
  }
  // Three movements are on the page in Column too, and none of them moves a side:
  // - Codeforces' MathJax moves the text of the statement, under our head, when it draws the formulas.
  // - The practice timer leaves the tools of a solved problem. The row ends where it did, so no other tool moves.
  // - A Codeforces script writes the time zone into the sentence with the server time, and the end of it moves.
  const nameOf = ({ node, previousRect, currentRect }: Source): string | null => {
    if (node instanceof Text && node.parentElement?.matches('#footer > div:nth-child(3)')) return null;
    const element = node instanceof Element ? node : (node?.parentElement ?? null);
    if (!element) return null;
    if (element.closest('.problem-statement') && !element.closest('.oc-problem-head, .header')) return null;
    if (element.matches('.oc-problem-head__tools') && previousRect.right === currentRect.right) return null;
    const from = [previousRect.x, previousRect.y].map(Math.round).join();
    const to = [currentRect.x, currentRect.y].map(Math.round).join();
    return `${element.localName}.${element.getAttribute('class') ?? element.id} ${from} to ${to}`;
  };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as unknown as {
      value: number;
      startTime: number;
      hadRecentInput: boolean;
      sources: Source[];
    }[])
      if (!entry.hadRecentInput)
        shifts.push({
          value: entry.value,
          at: Math.round(entry.startTime),
          nodes: entry.sources.map((source) => nameOf(source)).filter((name) => name !== null),
        });
  }).observe({ type: 'layout-shift', buffered: true });
  const sample = (): void => {
    const holder = document.querySelector('.problemindexholder');
    if (holder?.getClientRects().length)
      frames.push({
        layout: document.documentElement.getAttribute('data-oc-problem-layout'),
        left: holder.getBoundingClientRect().width,
        tests: document.querySelector('.oc-tests')?.getBoundingClientRect().height ?? 0,
        samples: document.querySelector('.oc-side-samples')?.getBoundingClientRect().height ?? 0,
        card: document.querySelector('.oc-submit .oc-editor-card')?.getBoundingClientRect().height ?? 0,
      });
    if (frames.length < 400) requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
}

interface Look {
  readonly layout: string | null;
  readonly side: number;
  readonly left: number;
  readonly right: number;
  readonly samples: number;
  readonly card: number;
  readonly cardTop: number;
  readonly tests: number;
  readonly tabs: number;
  readonly submitInView: boolean;
  /** What is wrong with Codeforces' own footer, or nothing. */
  readonly footer: string;
  readonly scrolls: readonly string[];
  readonly label: string;
  readonly nativeSamples: boolean;
  readonly sidebar: boolean;
  readonly sampleBoxes: number;
  readonly samplesScroll: boolean;
}

const look = (page: Page): Promise<Look> =>
  page.evaluate(() => {
    const box = (selector: string): DOMRect =>
      document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
    const drawn = (selector: string): boolean => !!document.querySelector(selector)?.getClientRects().length;
    const isSplit = drawn('.oc-work-side');
    const submit = [...document.querySelectorAll('.oc-submit .oc-button--primary')].at(-1)?.getBoundingClientRect();
    const footerProblem = (): string => {
      const footer = document.querySelector('#footer');
      const place = footer?.getBoundingClientRect();
      if (!footer || !place?.height) return 'it is not drawn';
      if (place.top < box(isSplit ? '.oc-work-side' : '#pageContent').bottom - 1 || place.bottom > innerHeight)
        return 'it is not under the sides';
      const links = [...footer.querySelectorAll('a')].filter((link) => link.getClientRects().length);
      const covered = links.filter((link) => {
        const { x, y, width, height } = link.getBoundingClientRect();
        const top = document.elementFromPoint(x + width / 2, y + height / 2);
        return !top || !link.contains(top);
      });
      if (!links.length || covered.length) return `${String(covered.length)} of ${String(links.length)} links covered`;
      return footer.textContent.includes('Copyright') ? '' : 'it has no copyright line';
    };
    const root = document.documentElement;
    const holder = document.querySelector('.problemindexholder');
    const content = document.querySelector('#pageContent');
    const work = document.querySelector('.oc-work-side');
    const samples = document.querySelector('.oc-side-samples');
    const scrolls: string[] = [];
    if (root.scrollWidth > innerWidth) scrolls.push(`the page by ${String(root.scrollWidth - innerWidth)} px`);
    if (root.hasAttribute('data-oc-problem-layout') && holder && content) {
      if (holder.scrollWidth > holder.clientWidth)
        scrolls.push(`the left side by ${String(holder.scrollWidth - holder.clientWidth)} px`);
      if (content.scrollWidth > content.clientWidth)
        scrolls.push(`the two sides by ${String(content.scrollWidth - content.clientWidth)} px`);
    }
    return {
      layout: root.getAttribute('data-oc-problem-layout'),
      side: work && isSplit ? work.clientHeight - parseFloat(getComputedStyle(work).paddingTop) : 0,
      left: Math.round(box('.oc-split-line--sides').left - 16 - box('#pageContent').left),
      right: box('.oc-submit').width,
      samples: box('.oc-side-samples').height,
      card: box('.oc-submit .oc-editor-card').height,
      cardTop: box('.oc-submit .oc-editor-card').top,
      tests: box('.oc-tests').height,
      tabs: document.querySelectorAll('.oc-tests [role=tab]').length,
      submitInView: !!submit && submit.height > 0 && submit.top >= 0 && submit.bottom <= innerHeight,
      footer: footerProblem(),
      scrolls,
      label: drawn('.oc-side-label')
        ? (document.querySelector('.oc-side-label > [role="heading"]')?.textContent ?? '')
        : '',
      nativeSamples: drawn('.sample-tests'),
      sidebar: drawn('#sidebar'),
      sampleBoxes: document.querySelectorAll('.sample-test .input').length,
      samplesScroll: !!samples && samples.scrollHeight > samples.clientHeight,
    };
  });

interface DrawnLine {
  readonly label: string;
  readonly now: string | null;
  readonly min: string | null;
  readonly max: string | null;
  readonly handle: string;
  readonly isSides: boolean;
}
/** The drag lines on the screen, with what a screen reader reads of them before anyone focuses one. */
const drawnLines = (page: Page): Promise<DrawnLine[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('.oc-split-line')]
      .filter((line) => line.getClientRects().length)
      .map((line) => ({
        label: line.getAttribute('aria-label') ?? '',
        now: line.getAttribute('aria-valuenow'),
        min: line.getAttribute('aria-valuemin'),
        max: line.getAttribute('aria-valuemax'),
        handle: getComputedStyle(line, '::after').opacity,
        isSides: line.classList.contains('oc-split-line--sides'),
      })),
  );

interface LoadWatch {
  readonly frames: { layout: string | null; left: number; tests: number; samples: number; card: number }[];
  readonly shifts: { value: number; at: number; nodes: string[] }[];
}
const loadWatch = (page: Page): Promise<LoadWatch> =>
  page.evaluate(() => {
    const { ocFrames, ocShifts } = window as unknown as {
      ocFrames: LoadWatch['frames'];
      ocShifts: LoadWatch['shifts'];
    };
    return { frames: ocFrames, shifts: ocShifts };
  });

const open = async (context: BrowserContext, path: string, width = 1440, height = 900): Promise<Page> => {
  // The window has its size before the load, as a person's window does.
  const { page } = await openLabPage(context, path, theme, (tab) => tab.setViewportSize({ width, height }));
  return page;
};

/** Chooses a layout with the control in the tab row and waits until it is saved. */
async function choose(page: Page, layout: Layout): Promise<void> {
  await page.click(`.oc-problem-layout > [data-value="${layout}"]`);
  await page.waitForTimeout(SAVED_MS);
}

async function checkLayouts(): Promise<void> {
  const lab = await launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
  });
  try {
    const { context } = lab;
    // tsx wraps the functions inside an evaluated one in this helper, which a page does not have.
    await context.addInitScript('globalThis.__name = (fn) => fn;');
    await context.addInitScript(watchLoad);
    // Pages the lab has no fixture for: a statement without samples, a problem that takes no submissions, and a problem
    // whose rating and tags are words no other part of the page has.
    await context.route('**/problem/**?variant=*', async (route) => {
      const url = route.request().url();
      const response = await route.fetch({ url: url.replace(/variant=\w+&/, '') });
      const html = await response.text();
      const variants: Record<string, () => string> = {
        bare: () => html.replace(/<div class="sample-tests">.*?(?=<div class="note">)/s, ''),
        closed: () => html.replaceAll('submittedProblemIndex', 'closedProblemIndex'),
        spoilers: () => html.replace(/\*800\b/, `*${RATING}`).replace(/(?<=class="tag-box"[^>]*>\s*)math\b/, TAGS[1]),
      };
      await route.fulfill({ response, body: variants[/variant=(\w+)/.exec(url)?.[1] ?? '']?.() ?? html });
    });

    for (const layout of ['column', 'desk', 'bench'] as const) {
      const first = await open(context, SHORT);
      await choose(first, layout);
      await first.close();

      for (const [path, width, height] of [
        [SHORT, 1440, 900],
        [LONG, 1440, 900],
        [LONG, 1280, 800],
        [LONG, 1920, 1080],
        [CONTEST, 1440, 900],
        [`${BARE}?variant=bare`, 1440, 900],
      ] as const) {
        const at = `${layout} ${path} ${String(width)}x${String(height)}`;
        const loaded = await open(context, path, width, height);
        const { frames, shifts } = await loadWatch(loaded);
        const now = await look(loaded);
        const saved = layout === 'column' ? null : layout;
        expect(now.layout === saved, `${at}: the layout is ${String(now.layout)}`);
        expect(frames[0]?.layout === saved, `${at}: the first frame had the layout ${String(frames[0]?.layout)}`);
        // The aside of Column moves on its own while it loads; `pnpm lab aside` watches that.
        const moved = shifts.filter((shift) => shift.nodes.length);
        if (layout !== 'column') expect(!moved.length, `${at}: shifts on load ${JSON.stringify(moved)}`);
        expect(!now.scrolls.length, `${at}: scrolls sideways: ${now.scrolls.join(', ')}`);
        if (layout === 'column') {
          expect(now.sidebar, `${at}: no aside`);
          expect(now.nativeSamples || path.includes('bare'), `${at}: no native samples`);
          await loaded.close();
          continue;
        }
        const isBare = path.includes('bare');
        const lines = await drawnLines(loaded);
        expect(lines.length === (isBare ? 1 : 2), `${at}: ${String(lines.length)} drag lines`);
        for (const { label, now: value, min, max, handle, isSides } of lines) {
          expect(
            [value, min, max].every((number) => number !== null && Number.isFinite(Number(number))) &&
              Number(min) <= Number(value) &&
              Number(value) <= Number(max),
            `${at}: "${label}" has the value ${String(value)} from ${String(min)} to ${String(max)}`,
          );
          expect(handle === (isSides ? '0' : '1'), `${at}: "${label}" has a handle with opacity ${handle} at rest`);
        }
        expect(now.submitInView, `${at}: Submit is out of view`);
        expect(!now.footer, `${at}: Codeforces' footer: ${now.footer}`);
        expect(!now.nativeSamples && !now.sidebar, `${at}: the native samples or the aside are drawn`);
        expect(
          now.card >= (layout === 'desk' ? CODE_MIN : BENCH_CODE_MIN),
          `${at}: the code box is ${String(now.card)} px high`,
        );
        expect(now.left >= 480 && now.right >= 480, `${at}: sides of ${String(now.left)} and ${String(now.right)} px`);
        if (path.includes('bare')) {
          expect(now.label === 'No samples' && now.tests === 0, `${at}: the label is "${now.label}"`);
        } else if (layout === 'desk') {
          expect(
            now.samples <= now.side - DESK_ROWS - CODE_MIN + 1,
            `${at}: samples of ${String(now.samples)} of ${String(now.side)} px`,
          );
          expect(now.samples > 30, `${at}: no samples drawn`);
          const isFull = now.samples >= now.side - DESK_ROWS - CODE_MIN - 1;
          expect(now.samplesScroll === isFull, `${at}: the samples scroll: ${String(now.samplesScroll)}`);
        } else {
          expect(now.tabs === now.sampleBoxes, `${at}: ${String(now.tabs)} tabs`);
          expect(near(now.tests, Math.max(160, now.side / 4)), `${at}: a tests panel of ${String(now.tests)} px`);
        }
        await loaded.close();
      }
    }

    // The fallback, and no sideways scroll at any width, with the choice kept.
    for (const layout of ['column', 'desk', 'bench'] as const) {
      const page = await open(context, LONG);
      await choose(page, layout);
      for (const width of [360, 480, 640, 768, 1000, 1024, 1119, 1120, 1200, 1280, 1440, 1680, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(250);
        const now = await look(page);
        const at = `${layout} at ${String(width)} px`;
        const wide = width >= 1120;
        if (wide) expect(!now.scrolls.length, `${at}: scrolls sideways: ${now.scrolls.join(', ')}`);
        // Under 850 px Codeforces' footer and long formulas are wider than the window, so the control is measured alone.
        const [withControl, without] = await page.evaluate(() => {
          const control = document.querySelector<HTMLElement>('.oc-layout-control');
          const wideWith = document.documentElement.scrollWidth;
          const right = control?.getBoundingClientRect().right ?? Infinity;
          control?.style.setProperty('display', 'none');
          const wideWithout = document.documentElement.scrollWidth;
          control?.style.removeProperty('display');
          return [right > innerWidth ? Infinity : wideWith, wideWithout];
        });
        expect(withControl === without, `${at}: the control widens the page to ${String(withControl)} px`);
        if (layout === 'column') continue;
        expect(now.nativeSamples === !wide, `${at}: native samples drawn: ${String(now.nativeSamples)}`);
        expect(now.sidebar === !wide, `${at}: aside drawn: ${String(now.sidebar)}`);
        const dimmed = await page.locator('.oc-problem-layout > [aria-disabled="true"]:visible').count();
        const asMenu = await page.locator('.oc-layout-menu-button:visible').count();
        if (width < 640) expect(!dimmed && !asMenu, `${at}: a control on a phone`);
        else
          expect(asMenu ? !wide : dimmed === (wide ? 0 : 2), `${at}: ${String(dimmed)} dimmed, menu ${String(asMenu)}`);
        if (wide) expect(now.left >= 480 && now.right >= 480, `${at}: a side under 480 px`);
      }
      expect((await look(page)).layout === (layout === 'column' ? null : layout), `${layout}: the choice was lost`);
      await page.close();
    }

    // The control costs Column nothing: with titles and contest names of many lengths, the tab row, the lines of the title
    // and the start of the statement are where they are on a page without the control.
    const plain = await open(context, LONG);
    await choose(plain, 'column');
    const forms = new Set<string>();
    for (const width of [1440, 1280, 1024, 820, 700]) {
      await plain.setViewportSize({ width, height: 900 });
      await plain.waitForTimeout(250);
      const { off, form } = await plain.evaluate(() => {
        const textOf = (selector: string): Text => {
          const nodes = document.querySelector(selector)?.childNodes ?? [];
          const text = [...nodes].find((node): node is Text => node instanceof Text && node.data.trim() !== '');
          if (!text) throw new Error(`no text in ${selector}`);
          return text;
        };
        const slot = document.querySelector<HTMLElement>('.oc-head__tools');
        const control = document.querySelector<HTMLElement>('.oc-layout-control');
        const title = textOf('.problem-statement .header .title');
        const name = textOf('.oc-head__title');
        if (!slot || !control) throw new Error('no control in the tab row');
        const words = 'J. Longest Good Partition of the Array After Exactly K Swaps on a Tree of Many Colours'.split(
          ' ',
        );
        const place = (): string => {
          const range = document.createRange();
          range.selectNodeContents(title);
          const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
          const tabs = document.querySelector('.oc-tabs')?.getBoundingClientRect();
          const start = document.querySelector('.problem-statement > .header + div')?.getBoundingClientRect().top;
          return `${String(lines)} lines, tabs ${String(tabs?.x)} ${String(tabs?.width)}, text ${String(start)}`;
        };
        const off: string[] = [];
        const shown = [title.data, name.data];
        let form = '';
        for (let count = 2; count <= words.length; count++) {
          title.data = words.slice(0, count).join(' ');
          name.data = words.slice(1, count).join(' ');
          const withControl = place();
          form += control.querySelector('.oc-problem-layout')?.getClientRects().length ? 'buttons ' : '';
          form += control.querySelector('.oc-layout-menu-button')?.getClientRects().length ? 'menu ' : '';
          const next = control.nextSibling;
          const row = control.parentElement;
          control.remove();
          slot.remove();
          const without = place();
          document.querySelector('.oc-head')?.append(slot);
          row?.insertBefore(control, next);
          if (withControl !== without) off.push(`${title.data}: ${withControl}; without: ${without}`);
        }
        [title.data, name.data] = shown as [string, string];
        return { off, form };
      });
      for (const word of form.trim().split(' ')) forms.add(word);
      expect(!off.length, `the control moves Column at ${String(width)} px: ${off.join(' | ')}`);
    }
    expect(forms.has('buttons') && forms.has('menu'), `forms of the control seen: ${[...forms].join(', ')}`);
    await plain.setViewportSize({ width: 820, height: 900 });
    await plain.click('.oc-layout-menu-button');
    const offered = await plain.locator('.oc-layout-control [role="menuitem"]:visible').allTextContents();
    expect(offered.length === 3 && !!offered[1]?.includes('1120 px'), `the menu offers ${offered.join(', ')}`);
    await plain.close();

    // The pointer on a test of a sample's input marks the same test in its output.
    const pairs = await open(context, CONTEST);
    await pairs.locator('.sample-test .input .test-example-line-2').first().hover();
    const marked = pairs.locator('.sample-test .output [data-oc-sample-active]');
    const answers = await marked.evaluateAll((lines) => lines.map((line) => line.className));
    expect(
      answers.length > 0 && answers.every((name) => name.includes('test-example-line-2')),
      `Column marks ${JSON.stringify(answers)} for test 2`,
    );
    await pairs.close();

    // Hidden ratings and tags: no layout tells them or a forecast made from them, in the words of the page and in its
    // tooltips, with the aside, the tag list and the menu of the control open.
    const setSettings = async (change: object): Promise<void> => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      await worker.evaluate(
        `chrome.storage.sync.get('settings').then(({ settings }) =>
        chrome.storage.sync.set({ settings: { ...settings, ...${JSON.stringify(change)} } }))`,
      );
    };
    const told = (page: Page): Promise<string[]> =>
      page.evaluate(
        ({ rating, tags }) => {
          const words = [document.body.innerText];
          for (const node of document.querySelectorAll<HTMLElement>('[title], [aria-label], [data-tip]'))
            if (node.checkVisibility())
              words.push(node.title, node.getAttribute('aria-label') ?? '', node.dataset.tip ?? '');
          const all = words.join('\n').toLowerCase();
          const found = [rating, ...tags].filter((word) => all.includes(word));
          return [...found, ...(/\d+% chance|chance you solve|about \d+ min/.exec(all) ?? [])];
        },
        { rating: RATING, tags: TAGS },
      );
    for (const hidden of [false, true]) {
      await setSettings({
        ratingDisplay: hidden ? 'hidden' : 'shown',
        hideTags: hidden,
        solveChance: true,
        revealAfterSolve: false,
      });
      for (const layout of ['column', 'desk', 'bench'] as const) {
        const page = await open(context, `${SHORT}?variant=spoilers`);
        await choose(page, layout);
        const seen = [await told(page)];
        if (layout !== 'column') {
          await page.click('.oc-sidebar-tools .oc-button');
          seen.push(await told(page));
          await page.keyboard.press('Escape');
        }
        await page.click('.oc-facts [aria-haspopup]');
        seen.push(await told(page));
        await page.keyboard.press('Escape');
        await page.setViewportSize({ width: 820, height: 900 });
        await page.click('.oc-layout-menu-button');
        seen.push(await told(page));
        const words = [...new Set(seen.flat())];
        if (hidden) expect(!words.length, `${layout} tells hidden ratings or tags: ${words.join(', ')}`);
        // The same look at the page finds them while they are shown, so an empty answer above means something.
        else
          expect(
            [RATING, ...TAGS].every((word) => words.includes(word)),
            `${layout}, nothing hidden: found only ${words.join(', ')}`,
          );
        await page.close();
      }
    }
    await setSettings({ ratingDisplay: 'shown', hideTags: false, solveChance: false, revealAfterSolve: true });

    // The key D: Column and the last split, never from a field, nothing but words under 1120 px.
    const keys = await open(context, SHORT);
    const layoutNow = async (): Promise<string | null> => (await look(keys)).layout;
    await choose(keys, 'bench');
    await keys.keyboard.press('d');
    expect((await layoutNow()) === null, 'D from Bench does not give Column');
    await keys.keyboard.press('d');
    expect((await layoutNow()) === 'bench', 'D from Column does not give the split used last');
    expect(await keys.locator('.oc-reading-notice', { hasText: 'Layout: Bench' }).isVisible(), 'D says nothing');
    await keys.click('.oc-submit .oc-editor__text');
    await keys.keyboard.press('d');
    expect((await layoutNow()) === 'bench', 'D in the code box switches the layout');
    expect(
      await keys.evaluate(() => document.querySelector<HTMLTextAreaElement>('.oc-editor__text')?.value === 'd'),
      'D in the code box is not typed',
    );
    await keys.keyboard.press('Backspace');
    await keys.keyboard.press('Escape');
    expect(
      await keys.evaluate(() => document.activeElement?.classList.contains('problemindexholder') ?? false),
      'Esc in the code box does not go back to the statement',
    );
    await keys.click('.oc-problem-head__toolbar > .oc-button:has-text("Note")');
    await keys.waitForTimeout(1500);
    const inNote = await keys.evaluate(() => {
      const active = document.activeElement;
      return active instanceof HTMLElement && (active.isContentEditable || active.matches('input, textarea'));
    });
    expect(inNote, 'the note has no caret');
    await keys.keyboard.press('d');
    expect((await layoutNow()) === 'bench', 'D in a note switches the layout');
    await keys.reload();
    await keys.waitForTimeout(3000);
    await keys.keyboard.press('g');
    await keys.keyboard.press('d');
    expect((await layoutNow()) === 'bench', 'D after G switches the layout');
    await keys.setViewportSize({ width: 1000, height: 800 });
    await keys.waitForTimeout(1500);
    await keys.keyboard.press('d');
    expect((await layoutNow()) === 'bench', 'D under 1120 px changes the choice');
    expect(
      await keys.locator('.oc-reading-notice', { hasText: '1120 px' }).isVisible(),
      'D under 1120 px says nothing',
    );
    await keys.close();

    // The drag lines: arrow keys, a drag, both saved for the next tab, and a double click for the default.
    for (const [layout, line, size] of [
      ['desk', '.oc-split-line--sides', 'left'],
      ['bench', '.oc-split-line--sides', 'left'],
      ['bench', '.oc-split-line--tests', 'tests'],
      ['desk', '.oc-split-line--samples', 'samples'],
    ] as const) {
      const page = await open(context, LONG);
      await choose(page, layout);
      const at = `${layout} ${line}`;
      const start = (await look(page))[size];
      const [back, forth, pull] = {
        left: ['ArrowLeft', 'ArrowRight', [60, 0]],
        tests: ['ArrowDown', 'ArrowUp', [0, -60]],
        samples: ['ArrowDown', 'ArrowUp', [0, -60]],
      }[size] as [string, string, [number, number]];
      // The samples have all they need without a drag, so their line can only go up.
      const way = size === 'samples' ? -1 : 1;
      await page.focus(line);
      for (let i = 0; i < 3; i++) await page.keyboard.press(forth);
      const grown = (await look(page))[size];
      expect(
        near(grown, start + 48 * way),
        `${at}: three presses of ${forth} give ${String(start)} to ${String(grown)}`,
      );
      await page.keyboard.press(back);
      const kept = (await look(page))[size];
      expect(near(kept, start + 32 * way), `${at}: ${back} gives ${String(kept)}`);
      await page.waitForTimeout(SAVED_MS);
      const second = await open(context, LONG);
      const { frames } = await loadWatch(second);
      const settled = (await look(second))[size];
      expect(near(settled, kept), `${at}: the next tab has ${String(settled)}, not ${String(kept)}`);
      if (size === 'left')
        expect(near(frames[0]?.left ?? 0, kept + 24), `${at}: the first frame had ${String(frames[0]?.left)} px`);
      else {
        const drawn = frames.find((frame) => frame[size] > 0)?.[size];
        expect(near(drawn ?? 0, kept), `${at}: the ${size} were first drawn ${String(drawn)} px high`);
      }
      await second.close();
      const strip = await page.locator(line).boundingBox();
      if (!strip) throw new Error(`${at} is not drawn`);
      const x = strip.x + strip.width / 2;
      const y = strip.y + Math.min(strip.height / 2, 200);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + pull[0], y + pull[1], { steps: 5 });
      await page.mouse.up();
      const dragged = (await look(page))[size];
      expect(near(dragged, kept + 60 * way, 2), `${at}: a drag of 60 px gives ${String(kept)} to ${String(dragged)}`);
      await page.dblclick(line, { position: { x: 8, y: line.endsWith('sides') ? 200 : 8 } });
      await page.waitForTimeout(SAVED_MS);
      expect(near((await look(page))[size], start), `${at}: a double click does not reset`);
      await page.close();
    }

    // The tests panel: tabs by key, one shown, and a height that no test changes.
    const bench = await open(context, LONG, 1280, 800);
    await choose(bench, 'bench');
    const before = (await look(bench)).tests;
    await bench.click('.oc-tests [role=tab]');
    await bench.keyboard.press('ArrowRight');
    expect(
      (await bench.locator('.oc-tests [role=tab][aria-selected="true"]').textContent()) === 'Sample 2',
      'Right does not select the next test',
    );
    expect((await bench.locator('.oc-tests [role=tabpanel]').count()) === 1, 'more than one tabpanel');
    await bench.keyboard.press('End');
    expect((await look(bench)).tests === before, 'the tests panel changes its height with the test');
    await bench.close();

    // Zen from a split looks as Zen from Column, and leaving it gives the split back in its place.
    for (const layout of ['desk', 'bench'] as const) {
      const page = await open(context, LONG);
      await choose(page, 'column');
      await page.keyboard.press('z');
      await page.waitForTimeout(1000);
      const zenLook = (): Promise<unknown> =>
        page.evaluate(() =>
          ['.problem-statement', '.sample-tests', '.oc-submit', '.oc-side-samples', '.oc-tests', '#pageContent'].map(
            (selector) => {
              const node = document.querySelector(selector);
              const { x, width, height } = node?.getBoundingClientRect() ?? new DOMRect();
              return [selector, x, width, height].join(' ');
            },
          ),
        );
      const fromColumn = JSON.stringify(await zenLook());
      await page.keyboard.press('z');
      await page.waitForTimeout(1000);
      await choose(page, layout);
      await page.focus('.oc-split-line--sides');
      await page.keyboard.press('Shift+ArrowRight');
      await page.waitForTimeout(SAVED_MS);
      await page.evaluate(() => {
        window.scrollTo(0, 700);
      });
      await page.waitForTimeout(500);
      const place = (): Promise<unknown> =>
        page.evaluate(() => ({
          boxes: ['.problemindexholder', '.oc-submit', '.oc-split-line--sides', '.oc-tests', '.oc-side-samples'].map(
            (selector) => {
              const { x, y, width, height } =
                document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
              return [selector, x, y, width, height].join(' ');
            },
          ),
          scrolled: Math.round(scrollY),
        }));
      const inSplit = JSON.stringify(await place());
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      await page.keyboard.press('z');
      await page.waitForTimeout(1200);
      const fromSplit = JSON.stringify(await zenLook());
      expect(fromSplit === fromColumn, `Zen from ${layout}: ${fromSplit}, from Column: ${fromColumn}`);
      expect((await page.evaluate(() => scrollY)) > 300, `Zen from ${layout} loses the reader's place`);
      await page.keyboard.press('d');
      expect((await look(page)).layout === layout, `D in Zen switches ${layout}`);
      const shiftsBefore = (await loadWatch(page)).shifts.length;
      await page.keyboard.press('z');
      await page.waitForTimeout(1200);
      const back = JSON.stringify(await place());
      expect(back === inSplit, `${layout} after Zen: ${back}, before: ${inSplit}`);
      expect((await loadWatch(page)).shifts.length === shiftsBefore, `${layout}: a shift on leaving Zen`);
      await page.dblclick('.oc-split-line--sides', { position: { x: 8, y: 200 } });
      await page.waitForTimeout(SAVED_MS);
      await page.close();
    }

    // The aside as a sheet, and a problem that takes no submissions.
    const sheet = await open(context, SHORT);
    await choose(sheet, 'desk');
    await sheet.click('.oc-sidebar-tools .oc-button');
    expect((await look(sheet)).sidebar, 'Sidebar opens nothing');
    await sheet.keyboard.press('Escape');
    expect(!(await look(sheet)).sidebar, 'Esc does not close the sheet');
    await sheet.click('.oc-sidebar-tools .oc-button');
    await sheet.mouse.click(300, 500);
    expect(!(await look(sheet)).sidebar, 'a click outside does not close the sheet');
    await sheet.close();
    for (const layout of ['desk', 'bench'] as const) {
      const page = await open(context, `${SHORT}?variant=closed`);
      await choose(page, layout);
      const now = await look(page);
      const shown = layout === 'desk' ? now.samples : now.tests;
      expect(
        now.card < 60 && shown > 400,
        `closed, ${layout}: a card of ${String(now.card)}, tests ${String(shown)} px`,
      );
      await page.close();
    }
  } catch (error) {
    // What was found until then still counts.
    fails.push(`stopped: ${String(error)}`);
  } finally {
    await lab.close();
  }
}
// The code colors are a copy of the text under the text area (editor-colors.mts checks its glyphs in Column). A layout
// gives the code box another size and scrolls it elsewhere, and the copy has to follow. The processor draws, because
// the graphics card may draw equal glyphs unequally.
const CODE = [
  '#include <bits/stdc++.h>',
  'using namespace std;',
  `const string words = "${'as long as the box is wide, '.repeat(12)}"; // the end`,
  ...Array.from({ length: 24 }, (_, i) => [
    `int solve${String(i)}(int n, vector<int>& a) { // step ${String(i)}`,
    `\tfor (int j = ${String(i)}; j < n; ++j) if (a[j] % 2) return a[j] * 0x1F;`,
    '}',
  ]).flat(),
  'int main() { cout << solve0(1, {}) << "\\n"; }',
].join('\n');
const EDITOR = '.oc-submit .oc-editor__text';
const COLORS = '.oc-submit .oc-editor__layer';
const KINDS = ['keyword', 'type', 'function', 'string', 'number', 'comment'];
const ONE_INK = KINDS.map((kind) => `.oc-editor__line::highlight(oc-code-${kind}) { color: var(--site-text); }`).join(
  '',
);
const NO_COPY = `${COLORS} { visibility: hidden !important; }`;

/** The fade over scrolled code rounds a color up or down from one picture to the next. */
const NO_FADE = '.oc-editor::before { display: none !important; }';
async function codePicture(page: Page, css: string): Promise<PNG> {
  const style = await page.addStyleTag({ content: css + NO_FADE });
  await page.waitForTimeout(60);
  const picture = await page.locator(EDITOR).screenshot({ animations: 'disabled', caret: 'hide' });
  await style.evaluate((node) => {
    (node as Element).remove();
  });
  return PNG.sync.read(picture);
}
function pixelsApart(a: PNG, b: PNG): number {
  if (a.width !== b.width || a.height !== b.height) return Infinity;
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) if (a.data.readUInt32BE(i) !== b.data.readUInt32BE(i)) count++;
  return count;
}
async function checkColors(page: Page, at: string): Promise<void> {
  // The change of a layout fades for 120 ms, and the drag lines save after 400 ms.
  await page.waitForTimeout(SAVED_MS);
  const copy = await codePicture(page, ONE_INK);
  const own = await codePicture(page, `${NO_COPY} ${EDITOR} { color: var(--site-text) !important; }`);
  const blank = await codePicture(page, NO_COPY);
  expect(pixelsApart(own, blank) > 1000, `${at}: no code drawn`);
  const apart = pixelsApart(copy, own);
  expect(apart === 0, `${at}: the colored code differs from the text area's in ${String(apart)} pixels`);
  // The picture ends where the text area ends, so a copy that is too large shows only here.
  const [room, taken] = await page.evaluate(
    ([textSelector, copySelector]) => {
      const area = document.querySelector<HTMLElement>(textSelector);
      const layer = document.querySelector<HTMLElement>(copySelector);
      if (!area || !layer) return ['', 'no copy'];
      const place = (node: HTMLElement): string => {
        const { x, y } = node.getBoundingClientRect();
        const { clientWidth, clientHeight, scrollLeft, scrollTop, scrollWidth, scrollHeight } = node;
        return [x, y, clientWidth, clientHeight, scrollLeft, scrollTop, scrollWidth, scrollHeight]
          .map(Math.round)
          .join();
      };
      return [place(area), place(layer)];
    },
    [EDITOR, COLORS] as const,
  );
  expect(Number(taken?.split(',')[2]) > 0, `${at}: the colored copy has no width`);
  expect(room === taken, `${at}: the text area is at ${String(room)}, its colored copy at ${String(taken)}`);
}

/** A copy that keeps the width of a line that is gone still scrolls, and then short code is snapped to other pixels. */
async function checkLongLine(page: Page, at: string): Promise<void> {
  const area = page.locator(EDITOR);
  await area.fill(CODE.split('\n').slice(0, 2).join('\n'));
  await checkColors(page, `${at}, short code`);
  await area.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('long '.repeat(40));
  expect(await area.evaluate((node) => node.scrollLeft > 0), `${at}: the long line does not scroll the code`);
  await checkColors(page, `${at}, long line typed`);
  await area.evaluate((node) => {
    node.scrollTo(0, 0);
  });
  await checkColors(page, `${at}, long line scrolled back`);
  await area.evaluate((node: HTMLTextAreaElement) => {
    node.setSelectionRange(node.value.lastIndexOf('\n'), node.value.length);
  });
  await page.keyboard.press('Backspace');
  await checkColors(page, `${at}, long line deleted`);
}

const launchColorLab = (): ReturnType<typeof launchLab> =>
  launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    cpuRaster: true,
  });

async function checkLongLines(): Promise<void> {
  const colorLab = await launchColorLab();
  try {
    await colorLab.context.addInitScript('globalThis.__name = (fn) => fn;');
    for (const layout of ['desk', 'bench'] as const)
      for (const width of [1440, 1120]) {
        const at = `colors, ${layout}, ${String(width)} px`;
        const page = await open(colorLab.context, SHORT, width);
        await choose(page, layout);
        await checkLongLine(page, at);
        const box = await page.locator('.oc-split-line--sides').boundingBox();
        if (!box) throw new Error(`no line between the sides in ${layout}`);
        const before = (await look(page)).right;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - 40, y, { steps: 5 });
        await page.mouse.up();
        await checkColors(page, `${at}, line dragged`);
        expect((await look(page)).right > before + 10, `${at}: the drag does not change the code box`);
        await checkLongLine(page, `${at}, line dragged`);
        await page.dblclick('.oc-split-line--sides', { position: { x: 8, y: 200 } });
        await page.waitForTimeout(SAVED_MS);
        await page.close();
      }
  } catch (error) {
    fails.push(`stopped in the long lines: ${String(error)}`);
  } finally {
    await colorLab.close();
  }
}

async function checkCodeColors(): Promise<void> {
  const colorLab = await launchColorLab();
  try {
    await colorLab.context.addInitScript('globalThis.__name = (fn) => fn;');
    const scrollCode = (page: Page, left: number, top: number): Promise<void> =>
      page.locator(EDITOR).evaluate(
        (area, [x, y]) => {
          area.scrollTo(x, y);
        },
        [left, top] as const,
      );
    for (const layout of ['desk', 'bench'] as const) {
      // Only long samples give the line of Desk room to move.
      const page = await open(colorLab.context, layout === 'desk' ? LONG : SHORT);
      await choose(page, layout);
      await page.locator(EDITOR).fill(CODE);
      await scrollCode(page, 0, 0);
      await checkColors(page, `colors, ${layout}`);
      await scrollCode(page, 0, 99_999);
      await checkColors(page, `colors, ${layout}, at the end`);
      await scrollCode(page, 200, 30);
      await checkColors(page, `colors, ${layout}, scrolled sideways`);
      const lines = ['.oc-split-line--sides', `.oc-split-line--${layout === 'bench' ? 'tests' : 'samples'}`];
      for (const line of lines) {
        const isSides = line.endsWith('sides');
        const box = await page.locator(line).boundingBox();
        if (!box) throw new Error(`no ${line} in ${layout}`);
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(isSides ? x - 90 : x, isSides ? y : y - 90, { steps: 5 });
        await checkColors(page, `colors, ${layout}, ${line} held`);
        await page.mouse.up();
        await checkColors(page, `colors, ${layout}, ${line} dragged`);
        await page.focus(line);
        for (let i = 0; i < 3; i++) await page.keyboard.press(isSides ? 'ArrowRight' : 'ArrowDown');
        await checkColors(page, `colors, ${layout}, ${line} moved with the keys`);
      }
      // 1200 px is still a split; at 1024 px the page falls back to Column.
      for (const width of [1200, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await checkColors(page, `colors, ${layout}, window of ${String(width)} px`);
      }
      for (const line of lines) await page.dblclick(line, { position: { x: 8, y: line.endsWith('sides') ? 200 : 8 } });
      await checkColors(page, `colors, ${layout}, lines back at rest`);
      // Zen draws the open editor its own way. The copy has no width in a parent that is no grid, and the code is unseen.
      await page.addStyleTag({ content: '.oc-toasts { display: none !important; }' });
      await page.locator(EDITOR).blur();
      await page.keyboard.press('z');
      await page.locator('html[data-oc-zen~="strip"]').waitFor();
      await page.click('.oc-zen-paste');
      await page.locator(EDITOR).waitFor();
      await scrollCode(page, 200, 30);
      await checkColors(page, `colors, Zen from ${layout}`);
      await page.keyboard.press('Escape');
      await page.locator(EDITOR).waitFor({ state: 'hidden' });
      await page.locator('.oc-zen-paste').blur();
      await page.keyboard.press('z');
      await page.locator('html:not([data-oc-zen~="strip"])').waitFor();
      await page.locator(EDITOR).waitFor();
      expect((await look(page)).layout === layout, `colors: ${layout} is not back after Zen`);
      await scrollCode(page, 200, 30);
      await checkColors(page, `colors, ${layout} after Zen`);
      await page.close();
    }
    const page = await open(colorLab.context, SHORT);
    await choose(page, 'column');
    await page.locator(EDITOR).fill(CODE);
    await scrollCode(page, 0, 300);
    for (const layout of ['desk', 'bench', 'desk', 'column', 'bench', 'column'] as const) {
      await choose(page, layout);
      await checkColors(page, `colors, switched to ${layout}`);
    }
    await page.close();
  } catch (error) {
    fails.push(`stopped in the colors: ${String(error)}`);
  } finally {
    await colorLab.close();
  }
}

interface SamplesArea {
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
  readonly height: number;
  readonly card: number;
  readonly cardTop: number;
  readonly line: { readonly top: number; readonly bottom: number } | null;
  /** The samples in the order of the Tab key: before the line, and the line before the code box. */
  readonly inOrder: boolean;
  readonly scrolls: boolean;
  /** A scrollbar is seen beside the samples, while nothing scrolls. */
  readonly bar: boolean;
  readonly mask: string;
  readonly right: number;
  /** The right edges of every sample and of the code box. */
  readonly rightEdges: readonly number[];
  readonly lastSampleBottom: number;
  /** The value a screen reader reads from the line, in percent of the side. */
  readonly value: number;
  readonly saved: string | null;
  /** The sample that the end of the area cuts, if one is cut. */
  readonly cut: { readonly left: number; readonly right: number } | null;
}
async function samplesArea(page: Page): Promise<SamplesArea> {
  const area = await page.evaluate(() => {
    const list = document.querySelector<HTMLElement>('.oc-side-samples');
    const card = document.querySelector('.oc-submit .oc-editor-card');
    const line = document.querySelector('.oc-split-line--samples');
    if (!list || !card) throw new Error('no samples or no code box');
    const box = list.getBoundingClientRect();
    const samples = [...list.querySelectorAll('.oc-side-sample')].map((sample) => sample.getBoundingClientRect());
    const cut = samples.find((sample) => sample.top < box.bottom - 1 && sample.bottom > box.bottom + 1);
    const follows = (a: Element, b: Element): boolean =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const lineBox = line?.getClientRects()[0];
    const work = document.querySelector('.oc-work-side');
    return {
      side: work ? work.clientHeight - parseFloat(getComputedStyle(work).paddingTop) : 0,
      top: box.top,
      bottom: box.bottom,
      height: box.height,
      card: card.getBoundingClientRect().height,
      cardTop: card.getBoundingClientRect().top,
      line: lineBox ? { top: lineBox.top, bottom: lineBox.bottom } : null,
      inOrder: !!line && line.getAttribute('tabindex') === '0' && follows(list, line) && follows(line, card),
      scrolls: list.scrollHeight > list.clientHeight,
      mask: getComputedStyle(list).maskImage,
      right: box.right,
      rightEdges: [...samples, card.getBoundingClientRect()].map(({ right }) => right),
      lastSampleBottom: samples.at(-1)?.bottom ?? 0,
      value: Number(line?.getAttribute('aria-valuenow')),
      saved: localStorage.getItem('oc-samples-ratio'),
      cut: cut ? { left: cut.left, right: cut.right } : null,
    };
  });
  const x = Math.ceil(area.rightEdges[0] ?? area.right) + 1;
  const width = Math.floor(area.right) - x;
  if (width < 4) return { ...area, bar: false };
  // Less 12 px at the end, where the focus ring of the line can stand.
  const { data } = await pictureOf(page, { x, y: Math.ceil(area.top), width, height: Math.floor(area.height) - 12 });
  const inks = new Set(Array.from({ length: data.length / 4 }, (_, i) => data.readUInt32BE(i * 4)));
  return { ...area, bar: inks.size > 1 };
}

const pictureOf = async (page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<PNG> =>
  PNG.sync.read(await page.screenshot({ clip, animations: 'disabled' }));

const isOneEdge = ({ rightEdges }: SamplesArea): boolean =>
  rightEdges.every((right) => near(right, rightEdges.at(-1) ?? 0));

/** True when one of the last rows of the area is a line over the whole width of the sample it cuts. */
async function isCutClosed(page: Page, { bottom, cut }: SamplesArea): Promise<boolean> {
  if (!cut) return true;
  // Without the round corners a sample may have right here.
  const picture = await pictureOf(page, {
    x: Math.ceil(cut.left) + 20,
    y: Math.floor(bottom) - 8,
    width: Math.floor(cut.right - cut.left) - 40,
    height: 14,
  });
  const inkAt = (x: number, y: number): number => picture.data.readUInt32BE((y * picture.width + x) * 4);
  const [ground, pageGround] = [inkAt(1, 1), inkAt(0, 13)];
  return [6, 7, 8, 9].some((y) => {
    const ink = inkAt(0, y);
    // The page under the area is one ink too, and it is no line.
    if (ink === ground || ink === pageGround) return false;
    return Array.from({ length: picture.width }, (_, x) => inkAt(x, y)).every((other) => other === ink);
  });
}

async function dragSamplesLine(page: Page, by: number): Promise<SamplesArea> {
  const strip = await page.locator('.oc-split-line--samples').boundingBox();
  if (!strip) throw new Error('no line under the samples');
  const [x, y] = [strip.x + strip.width / 2, strip.y + strip.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + by, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  return samplesArea(page);
}

/** What the default gives the samples and the code box in a low window. */
const lowWindows: Record<string, string> = {};

/** The samples of Desk: they say that they scroll, and a person gives them more or less room with a line. */
async function checkSamplesArea(): Promise<void> {
  const samplesLab = await launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    pageScrollbars: true,
  });
  try {
    const { context } = samplesLab;
    await context.addInitScript('globalThis.__name = (fn) => fn;');
    await context.addInitScript(watchLoad);
    const first = await open(context, SHORT);
    await choose(first, 'desk');
    await first.close();
    for (const width of [1440, 1120])
      for (const path of [LONG, SHORT]) {
        const at = `samples, ${path}, ${String(width)} px`;
        const codeMin = width === 1120 ? NARROW_CODE_MIN : CODE_MIN;
        // So low that the samples of the long problem do not fit.
        const page = await open(context, path, width, path === LONG ? 640 : 900);
        const rest = await samplesArea(page);
        const whole = await page.evaluate(() => document.querySelector('.oc-side-samples')?.scrollHeight ?? 0);
        const isShort = path === SHORT;
        expect(rest.mask === 'none', `${at}: the end fades`);
        expect(rest.scrolls === !isShort, `${at}: scrolls: ${String(rest.scrolls)}`);
        if (isShort) {
          expect(!rest.bar, `${at}: a scrollbar beside samples that fit`);
          expect(near(rest.bottom, rest.lastSampleBottom), `${at}: room under the last sample`);
        } else {
          const atRest = rest.side - DESK_ROWS - codeMin;
          expect(near(rest.height, atRest), `${at}: ${String(rest.height)} px at rest`);
          expect(rest.bar, `${at}: no scrollbar is drawn`);
          expect(rest.cut !== null, `${at}: no sample is cut, so its end is not tested`);
          expect(await isCutClosed(page, rest), `${at}: the sample that is cut has no lower edge`);
          for (const [index, part] of ['.oc-test-field__head > .oc-button', '.oc-test-field__text'].entries()) {
            await page.hover(`.oc-side-samples ${part}`);
            await page.mouse.wheel(0, 40);
            await page.waitForTimeout(400);
            const top = await page.evaluate(() => document.querySelector('.oc-side-samples')?.scrollTop ?? 0);
            expect(top > index * 40, `${at}: the wheel over ${part} leaves the samples at ${String(top)} px`);
          }
          await page.evaluate(() => document.querySelector('.oc-side-samples')?.scrollTo(0, 0));
        }
        expect(isOneEdge(rest), `${at}: right edges at ${rest.rightEdges.join(', ')}`);
        const { line } = rest;
        expect(line !== null, `${at}: no line between the samples and the code box`);
        if (!line) {
          await page.close();
          continue;
        }
        expect(
          near(line.top, rest.bottom) && near(line.bottom, rest.cardTop),
          `${at}: the line is from ${String(line.top)} to ${String(line.bottom)}, not between the two`,
        );
        expect(rest.inOrder, `${at}: the Tab key does not reach the line between the samples and the code`);

        const least = Math.min(SAMPLES_MIN, whole);
        const most = Math.min(whole, rest.height + rest.card - codeMin);
        const sum = rest.height + rest.card;
        const isAt = (now: SamplesArea, height: number, what: string): void => {
          expect(
            near(now.height, height),
            `${at}: ${what} gives samples of ${String(now.height)}, not ${String(height)}`,
          );
          expect(near(now.card, sum - height), `${at}: ${what} gives a code box of ${String(now.card)} px`);
          expect(now.card >= codeMin - 1, `${at}: ${what} leaves ${String(now.card)} px for the code`);
          expect(now.scrolls === now.bar, `${at}: ${what}: scrolls ${String(now.scrolls)}, bar ${String(now.bar)}`);
          const percent = (now.height / now.side) * 100;
          expect(
            near(now.value, percent),
            `${at}: ${what}: the line says ${String(now.value)}, not ${String(percent)}`,
          );
          expect(isOneEdge(now), `${at}: ${what}: right edges at ${now.rightEdges.join(', ')}`);
          expect(now.scrolls || near(now.bottom, now.lastSampleBottom), `${at}: ${what} leaves empty room`);
        };
        isAt(await dragSamplesLine(page, 60), Math.min(most, rest.height + 60), 'a drag of 60 px down');
        isAt(await dragSamplesLine(page, 900), most, 'a drag to the bottom');
        const small = await dragSamplesLine(page, -900);
        isAt(small, least, 'a drag to the top');
        expect(await isCutClosed(page, small), `${at}: a sample cut after a drag has no lower edge`);
        const press = async (key: string): Promise<SamplesArea> => {
          await page.focus('.oc-split-line--samples');
          await page.keyboard.press(key);
          await page.waitForTimeout(100);
          return samplesArea(page);
        };
        isAt(await press('ArrowDown'), Math.min(most, least + 16), 'Down');
        isAt(await press('Shift+ArrowDown'), Math.min(most, least + 80), 'Shift and Down');
        isAt(await press('ArrowUp'), Math.max(least, Math.min(most, least + 80) - 16), 'Up');
        isAt(await press('Home'), least, 'Home');
        isAt(await press('End'), most, 'End');
        await page.dblclick('.oc-split-line--samples', { position: { x: 8, y: 8 } });
        await page.waitForTimeout(SAVED_MS);
        const reset = await samplesArea(page);
        isAt(reset, rest.height, 'a double click');
        expect(reset.saved === null, `${at}: a double click keeps the share ${String(reset.saved)}`);
        await page.close();
      }

    // In a low window the default leaves the code box 5 lines, and a share the person chose stays theirs.
    const codeLines = (page: Page): Promise<number> =>
      page.locator(EDITOR).evaluate((area) => {
        const { paddingTop, paddingBottom, lineHeight } = getComputedStyle(area);
        const room = area.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
        return Math.round((room / parseFloat(lineHeight)) * 10) / 10;
      });
    for (const height of [760, 800]) {
      const at = `samples, ${LONG}, window ${String(height)} px high`;
      const page = await open(context, LONG, 1440, height);
      const rest = await samplesArea(page);
      const lines = await codeLines(page);
      lowWindows[at] = `samples ${String(rest.height)} px, code box ${String(rest.card)} px, ${String(lines)} lines`;
      expect(lines >= 5, `${at}: ${String(lines)} lines of code`);
      expect(rest.height >= SAMPLES_MIN, `${at}: samples of ${String(rest.height)} px`);
      if (!(await page.locator('.oc-split-line--samples').count())) {
        await page.close();
        continue;
      }
      const chosen = await dragSamplesLine(page, -100);
      expect(near(chosen.height, rest.height - 100), `${at}: a drag of 100 px up gives ${String(chosen.height)} px`);
      await page.waitForTimeout(SAVED_MS);
      await page.close();
      const next = await open(context, LONG, 1440, height);
      const kept = await samplesArea(next);
      expect(near(kept.height, chosen.height), `${at}: the saved share gives ${String(kept.height)} px`);
      expect((await codeLines(next)) > lines, `${at}: the saved share gives the code no more lines`);
      await next.dblclick('.oc-split-line--samples', { position: { x: 8, y: 8 } });
      await next.waitForTimeout(SAVED_MS);
      expect(near((await samplesArea(next)).height, rest.height), `${at}: a double click does not reset`);
      await next.close();
    }

    // A saved share is there in the first frame, and a pull on samples that are too short to move does not change it.
    const page = await open(context, LONG);
    if (!(await page.locator('.oc-split-line--samples').count())) return;
    const kept = await dragSamplesLine(page, -100);
    await page.waitForTimeout(SAVED_MS);
    await page.close();
    for (const path of [LONG, SHORT]) {
      const next = await open(context, path);
      const now = await samplesArea(next);
      const at = `samples, ${path}, saved share`;
      const { frames, shifts } = await loadWatch(next);
      const drawn = frames.filter((frame) => frame.samples > 0);
      expect(drawn.length > 0, `${at}: no frame with samples was seen`);
      expect(
        drawn.every((frame) => near(frame.samples, now.height) && near(frame.card, now.card)),
        `${at}: the samples and the code box move after their first frame`,
      );
      const moved = shifts.filter((shift) => shift.nodes.length);
      expect(!moved.length, `${at}: shifts on load ${JSON.stringify(moved)}`);
      if (path === LONG) expect(near(now.height, kept.height), `${at}: ${String(now.height)} px in the next tab`);
      else {
        const pulled = await dragSamplesLine(next, 100);
        await next.waitForTimeout(SAVED_MS);
        expect(pulled.saved === kept.saved, `${at}: a pull that moves nothing saves ${String(pulled.saved)}`);
      }
      await next.close();
    }
  } catch (error) {
    fails.push(`stopped in the samples: ${String(error)}`);
  } finally {
    await samplesLab.close();
  }
}

/** The answer stops before each of these: a paint there shows the footer without the parts that follow. */
const FOOTER_STOPS = [
  /<div>The only programming/,
  /<div>Server time/,
  /<div>Desktop version/,
  /<div class="smaller">/,
  /<a href="\/terms"/,
  /<div[^>]*>\s*Supported by/,
  /<div[^>]*>\s*<a href="https:\/\/telegram/,
];
/** Long enough for a frame with the processor 6 times slower. */
const STOP_MS = 250;

/** Sends the problem in pieces. The browser asks it in place of the mirror, so the address stays the same. */
async function startPieces(): Promise<{
  readonly origin: string;
  /** The words of Codeforces' own copyright line. */
  readonly copyright: string;
  close: () => void;
}> {
  const source = await (await fetch(new URL(LONG, labOrigin()))).text();
  const copyright = (/<div id="footer"[^>]*>\s*<div>(.*?)<\/div>/s.exec(source)?.[1] ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!copyright.includes('Copyright')) throw new Error('the page has no copyright line to compare with');
  const server = createServer((request, response) => {
    void (async () => {
      const html = await (await fetch(new URL(request.url ?? '/', labOrigin()))).text();
      const footer = html.indexOf('<div id="footer"');
      const cuts = FOOTER_STOPS.map((stop) => footer + html.slice(footer).search(stop));
      if (footer < 0 || cuts.some((cut, i) => cut <= (cuts[i - 1] ?? footer)))
        throw new Error('the footer has other parts than the stops, so nothing would be tested');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      for (const [i, cut] of [...cuts, html.length].entries()) {
        response.write(html.slice(cuts[i - 1] ?? 0, cut));
        await pause(STOP_MS);
      }
      response.end();
    })().catch((error: unknown) => {
      console.error(error);
      response.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    copyright,
    origin: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () => server.close(),
  };
}

/** Runs in the page before its own scripts: every place a part of the footer has while it is on the screen. */
function watchFooter(): void {
  if (window !== top) return;
  const places: Record<string, string[]> = {};
  const boxes: Record<string, string[]> = {};
  const shifts: string[] = [];
  Object.assign(window, { ocFooter: { places, boxes, shifts } });
  const parts = {
    copyright: 'div:first-child',
    'server time': 'div:nth-child(3)',
    'mobile version': 'div:nth-child(4)',
    privacy: '.smaller > a:first-child',
    terms: '.smaller > a:last-child:not(:first-child)',
    'supported by': '.smaller + div',
    sponsor: '.smaller + div + div',
  };
  const look = (): void => {
    for (const [part, selector] of Object.entries(parts)) {
      const box = document.querySelector(`#footer > ${selector}`)?.getBoundingClientRect();
      if (!box?.width || box.top >= innerHeight) continue;
      // A Codeforces script writes the time zone into the time, which then ends later.
      const start = `${box.left.toFixed(1)},${box.top.toFixed(1)}`;
      const place = part === 'server time' ? start : `${start}-${box.right.toFixed(1)}`;
      const seen = (places[part] ??= []);
      if (seen.at(-1) !== place) seen.push(place);
    }
    for (const [part, selector] of [
      ['samples', '.oc-side-samples'],
      ['code box', '.oc-submit .oc-editor-card'],
    ] as const) {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      if (!box?.height) continue;
      const place = `${box.top.toFixed(1)}-${box.bottom.toFixed(1)}`;
      const seen = (boxes[part] ??= []);
      if (seen.at(-1) !== place) seen.push(place);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  new PerformanceObserver((list) => {
    for (const { value, sources } of list.getEntries() as unknown as {
      value: number;
      sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
    }[])
      for (const { node, previousRect, currentRect } of sources) {
        const element = node instanceof Element ? node : node?.parentElement;
        // The same script moves the last words of the sentence with the time.
        if (!element?.closest('#footer') || (node instanceof Text && element.matches('div:nth-child(3)'))) continue;
        shifts.push(
          `${value.toFixed(4)} ${element.className || element.localName} ${String(Math.round(previousRect.x))} to ${String(Math.round(currentRect.x))}`,
        );
      }
  }).observe({ type: 'layout-shift', buffered: true });
}

/** Loads whose footer moved, of all loads of that kind. */
const footerMoves: Record<string, string> = {};

async function checkFooterInPieces(): Promise<void> {
  const pieces = await startPieces();
  const footerLab = await launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
  });
  try {
    const { context } = footerLab;
    await context.addInitScript('globalThis.__name = (fn) => fn;');
    for (const layout of ['desk', 'bench'] as const) {
      const first = await open(context, LONG);
      await choose(first, layout);
      if (layout === 'desk' && (await first.locator('.oc-split-line--samples').count())) {
        await first.focus('.oc-split-line--samples');
        await first.keyboard.press('Shift+ArrowUp');
        await first.waitForTimeout(SAVED_MS);
      }
      await first.close();
      // 1120 px is the narrowest split. At 1024 px the page is Column, and its footer is under the screen.
      for (const width of [1920, 1440, 1366, 1280, 1200, 1120, 1024])
        for (const cpu of [4, 6]) {
          const at = `footer in pieces, ${layout}, ${String(width)} px, processor ${String(cpu)} times slower`;
          const runs = Number(options.runs);
          let moved = 0;
          for (let run = 0; run < runs; run++) {
            const { page } = await openLabPage(context, LONG, theme, async (tab) => {
              await tab.setViewportSize({ width, height: 900 });
              await tab.addInitScript(watchFooter);
              const session = await context.newCDPSession(tab);
              await session.send('Emulation.setCPUThrottlingRate', { rate: cpu });
              // The service worker of Codeforces answers from the second load on, and a page route never sees that.
              await session.send('Network.enable');
              await session.send('Network.setBypassServiceWorker', { bypass: true });
              await tab.route(
                (url) => url.pathname === LONG,
                (route) => route.continue({ url: route.request().url().replace(labOrigin(), pieces.origin) }),
              );
            });
            const { places, boxes, shifts, answerMs, cut, overlaps, copyright } = await page.evaluate(() => {
              const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
              const { ocFooter } = window as unknown as {
                ocFooter: { places: Record<string, string[]>; boxes: Record<string, string[]>; shifts: string[] };
              };
              const parts = [
                ...document.querySelectorAll<HTMLElement>('#footer > div:not(.smaller), #footer > .smaller > a'),
              ]
                .filter((part) => part.getClientRects().length)
                .map((part) => {
                  const range = document.createRange();
                  range.selectNodeContents(part);
                  return { part, words: range.getBoundingClientRect(), text: part.textContent.trim().slice(0, 20) };
                });
              const footer = document.querySelector('#footer')?.getBoundingClientRect() ?? new DOMRect();
              const cut = parts
                .filter(
                  ({ part, words }) =>
                    part.scrollWidth > part.clientWidth || words.right > footer.right || words.bottom > footer.bottom,
                )
                .map(({ text }) => text);
              const overlaps = parts.flatMap(({ words: a, text }, i) =>
                parts
                  .slice(i + 1)
                  .filter(
                    ({ words: b }) =>
                      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5,
                  )
                  .map((other) => `${text} and ${other.text}`),
              );
              const copyright = parts[0]?.part.innerText.trim();
              return {
                ...ocFooter,
                cut,
                overlaps,
                copyright,
                answerMs: load ? load.responseEnd - load.responseStart : 0,
              };
            });
            expect(answerMs > STOP_MS * (FOOTER_STOPS.length - 1), `${at}: the page did not come in pieces`);
            const drawn = Object.keys(places).length;
            if (width >= 1120) expect(drawn === 7, `${at}: ${String(drawn)} of 7 parts of the footer on the screen`);
            if (width >= 1120) {
              expect(!cut.length, `${at}: ${cut.join(', ')} is not shown in full`);
              expect(!overlaps.length, `${at}: ${overlaps.join(', ')} stand on each other`);
              expect(copyright === pieces.copyright, `${at}: the copyright reads "${String(copyright)}"`);
              const expected = layout === 'desk' ? ['samples', 'code box'] : ['code box'];
              for (const part of expected)
                expect(boxes[part]?.length === 1, `${at}: the ${part}: ${boxes[part]?.join(' to ') ?? 'not drawn'}`);
            }
            const movedParts = Object.entries(places)
              .filter(([, seen]) => seen.length > 1)
              .map(([part, seen]) => `${part} ${seen.join(' to ')}`);
            if (movedParts.length || shifts.length) moved++;
            expect(!movedParts.length && !shifts.length, `${at}: ${[...movedParts, ...shifts].join('; ')}`);
            await page.close();
          }
          footerMoves[at] = `${String(moved)} of ${String(runs)}`;
        }
    }
  } catch (error) {
    fails.push(`stopped in the footer: ${String(error)}`);
  } finally {
    pieces.close();
    await footerLab.close();
  }
}

/** Pairs of quick presses of D after which the page did not go straight to Column and back, of all pairs. */
let quickKeyFlips = '';

/**
 * Two presses of D with no wait between them, with the processor 6 times slower. The storage event of the first save
 * then comes after the second press, and must not bring its layout back (D210).
 */
async function checkQuickKeys(): Promise<void> {
  const keysLab = await launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
  });
  try {
    const { context } = keysLab;
    await context.addInitScript('globalThis.__name = (fn) => fn;');
    const first = await open(context, SHORT);
    await choose(first, 'bench');
    await first.close();
    const runs = options['quick-keys-only'] ? Number(options.runs) : 6;
    let flips = 0;
    for (let run = 1; run <= runs; run++) {
      const page = await open(context, SHORT);
      await page.evaluate(() => {
        const root = document.documentElement;
        const seen: string[] = [];
        Object.assign(window, { ocLayoutsSeen: seen });
        new MutationObserver(() => {
          seen.push(root.getAttribute('data-oc-problem-layout') ?? 'column');
        }).observe(root, { attributeFilter: ['data-oc-problem-layout'] });
      });
      const session = await context.newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate: 6 });
      await page.keyboard.press('d');
      await page.keyboard.press('d');
      await page.waitForTimeout(SAVED_MS * 2);
      const seen = await page.evaluate(() => (window as unknown as { ocLayoutsSeen: string[] }).ocLayoutsSeen);
      if (seen.join() !== 'column,bench') flips++;
      expect(seen.join() === 'column,bench', `two quick presses of D from Bench, run ${String(run)}: ${seen.join()}`);
      await page.close();
    }
    quickKeyFlips = `${String(flips)} of ${String(runs)}`;
  } catch (error) {
    fails.push(`stopped in the quick keys: ${String(error)}`);
  } finally {
    await keysLab.close();
  }
}

await ensureMirror();
const isWhole =
  !options['footer-only'] && !options['long-line'] && !options['samples-only'] && !options['quick-keys-only'];
if (isWhole) {
  await checkLayouts();
  await checkCodeColors();
}
if (isWhole || options['quick-keys-only']) await checkQuickKeys();
if (isWhole || options['samples-only']) await checkSamplesArea();
if (isWhole || options['long-line']) await checkLongLines();
if (isWhole || options['footer-only']) await checkFooterInPieces();
console.log(
  JSON.stringify(
    { ok: !fails.length, build, theme, checked, lowWindows, footerMoves, quickKeyFlips, fails: [...new Set(fails)] },
    null,
    2,
  ),
);
if (fails.length) process.exitCode = 1;
