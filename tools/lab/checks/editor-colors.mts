/**
 * Checks the code colors of the editor card (D193). The colors are a second copy of the text under a transparent text
 * area, so the two must place every glyph alike: with one color for every token, a picture of the copy equals a
 * picture of the text area's own text pixel for pixel, also with tabs, wide characters, emoji, a line of 300 columns
 * scrolled sideways and trailing spaces, at zoom 90%, 100% and 125%, in a wide and a narrow window, with and without
 * scroll bars that take room. The check first proves that it sees a copy with another tab size. Then: both scroll
 * together, a saved draft has its colors in the first frame that shows it, find in page finds each word once, an
 * input method's text is underlined, undo works, and a change of the language colors again. All of the first part also
 * holds in the open editor of Zen mode, and after leaving Zen and coming back. With a build from before the colors, the
 * switched off box must equal the box of that build, in Zen too. The text sizes 12, 18 and 24 (D244) are chosen with
 * real presses: each must give one picture, also in Zen, in Desk and on the submit page, line numbers beside their
 * lines and a caret whose line stays in its place. A saved size must be there in the first frame.
 *
 * pnpm exec tsx tools/lab/checks/editor-colors.mts <lab build> [--before <lab build>] [--out <folder>]
 * pnpm exec tsx tools/lab/checks/editor-colors.mts <lab build> --first-frame 30   (only the first frame of a draft, 30
 * loads per theme at full speed and 30 on a CPU 4 times slower)
 * pnpm exec tsx tools/lab/checks/editor-colors.mts <lab build> --long-line   (only a long line that comes and goes)
 * pnpm exec tsx tools/lab/checks/editor-colors.mts <lab build> --sizes   (only the text sizes)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import pixelmatch from 'pixelmatch';
import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from '../browser';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    before: { type: 'string' },
    out: { type: 'string' },
    'first-frame': { type: 'string' },
    'long-line': { type: 'boolean' },
    sizes: { type: 'boolean' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (values.out) mkdirSync(values.out, { recursive: true });

const PATH = '/problemset/problem/4/A';
const TEXT = '.oc-editor__text';
const LAYER = '.oc-editor__layer';
const SIZE_BUTTONS = '.oc-code-size > button';

const LONG_LINE = `    string s = "${'long line '.repeat(28)}"; // the end`;
const HARD_CASES = [
  '#include <bits/stdc++.h>',
  '\tint tab;\tint second;\t\t// tabs\tin a comment',
  'a\tb  \tc   \td',
  'string wide = "日本語 한국어 中文"; // 全角 text after',
  'auto e = "😀👩‍👩‍👧 🇮🇳"; /* emoji 🎉 */ int after = 1;',
  'string mix = "é ñ ü → ≤ Ω ж"; // fallback fonts → here',
  LONG_LINE,
  'trailing spaces;     ',
  '   ',
  'if (a != b && c >= d || x->y) { a <<= 2; } // no ligatures',
  '/* a comment',
  '   over lines */ int done = 0x1F;',
  ...Array.from({ length: 40 }, (_, i) => `for (int i${i} = 0; i${i} < ${i}; ++i${i}) cout << "${i}\\n";`),
  '',
].join('\n');

let failed = false;
function report(name: string, isRight: boolean, found: unknown): void {
  process.stdout.write(`${isRight ? 'ok  ' : 'FAIL'} ${name}${isRight ? '' : `: ${JSON.stringify(found)}`}\n`);
  if (!isRight) failed = true;
}

const frame = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );

function differentPixels(name: string, a: Buffer, b: Buffer): number {
  const [left, right] = [PNG.sync.read(a), PNG.sync.read(b)];
  if (left.width !== right.width || left.height !== right.height) return Infinity;
  const diff = new PNG({ width: left.width, height: left.height });
  const count = pixelmatch(left.data, right.data, diff.data, left.width, left.height, {
    threshold: 0,
    includeAA: true,
  });
  if (count && values.out) {
    const file = join(values.out, name.replaceAll(/[^\w]+/g, '-'));
    writeFileSync(`${file}-1.png`, a);
    writeFileSync(`${file}-2.png`, b);
    writeFileSync(`${file}-diff.png`, PNG.sync.write(diff));
  }
  return count;
}

/** One ink for every token, on the copy or on the text area's own text. */
const KINDS = ['keyword', 'type', 'function', 'string', 'number', 'comment'];
const ONE_INK = KINDS.map((kind) => `.oc-editor__line::highlight(oc-code-${kind}) { color: var(--site-text); }`).join(
  '',
);
const OWN_TEXT = `${LAYER} { visibility: hidden !important; } ${TEXT} { color: var(--site-text) !important; }`;

async function pictureWith(page: Page, css: string): Promise<Buffer> {
  const style = await page.addStyleTag({ content: css });
  await frame(page);
  const picture = await page.locator(TEXT).screenshot({ animations: 'disabled' });
  await style.evaluate((node) => {
    (node as Element).remove();
  });
  return picture;
}

/**
 * A scroll bar of macOS fades for a while after a scroll, and then differs by a shade of grey between two pictures. So
 * the copy is taken before and after the text area's own text, and only equal pictures of it prove that nothing moved.
 */
async function compareCopy(page: Page, name: string, extra = ''): Promise<number> {
  let copy = await pictureWith(page, ONE_INK + extra);
  for (let attempt = 0; attempt < 20; attempt++) {
    const own = await pictureWith(page, OWN_TEXT);
    const copyAgain = await pictureWith(page, ONE_INK + extra);
    if (copy.equals(copyAgain)) return differentPixels(name, copy, own);
    copy = copyAgain;
  }
  throw new Error(`${name}: the page did not come to rest`);
}

const scrollTo = async (page: Page, left: number, top: number): Promise<void> => {
  await page.locator(TEXT).evaluate(
    (node, [x, y]) => {
      node.scrollTo(x, y);
    },
    [left, top] as const,
  );
  await frame(page);
};

const offsets = (page: Page): Promise<{ text: number[]; layer: number[] }> =>
  page.evaluate(
    ([text, layer]) => {
      const read = (selector: string): number[] => {
        const node = document.querySelector(selector);
        return node ? [node.scrollLeft, node.scrollTop] : [];
      };
      return { text: read(text), layer: read(layer) };
    },
    [TEXT, LAYER] as const,
  );

async function withBrowser(
  options: Partial<LaunchOptions>,
  run: (context: BrowserContext) => Promise<void>,
): Promise<void> {
  const lab = await launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 1000 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
    cpuRaster: true,
    ...options,
  });
  lab.context.setDefaultTimeout(15_000);
  try {
    // tsx adds calls of this helper to functions sent to the page.
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    await run(lab.context);
  } finally {
    await lab.close();
  }
}

/** Saves settings and local data through the bridge of a lab build. */
const save = (page: Page, message: Record<string, unknown>): Promise<void> =>
  page.evaluate(
    (data) =>
      new Promise<void>((done) => {
        addEventListener('message', ({ data: answer }: MessageEvent<{ type?: string } | null>) => {
          if (answer?.type === `${String(data.type)}-ok`) done();
        });
        postMessage(data, '*');
      }),
    message,
  );

async function checkExactness(): Promise<void> {
  const cases = [1, 1.25, 0.9].flatMap((zoom) => [1440, 360].map((width) => ({ zoom, width, bars: false })));
  for (const { zoom, width, bars } of [...cases, { zoom: 1, width: 1440, bars: true }]) {
    // Browser zoom is a larger device scale in a window of fewer CSS pixels.
    const viewport = { width: Math.round(width / zoom), height: Math.round(1000 / zoom) };
    await withBrowser({ viewport, scale: zoom, pageScrollbars: bars }, async (context) => {
      for (const theme of ['overclock-dark', 'classic']) {
        const { page } = await openLabPage(context, PATH, theme);
        await page.locator(TEXT).fill(HARD_CASES);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const label = `${theme}, ${zoom * 100}%, ${width} px${bars ? ', scroll bars' : ''}`;
        const places = { start: [0, 0], sideways: [1111, 0], end: [0, 99_999] } as const;
        for (const [place, [left, top]] of Object.entries(places)) {
          await scrollTo(page, left, top);
          const count = await compareCopy(page, `${label} ${place}`);
          report(`one picture: ${label}, ${place}`, count === 0, `${count} pixels differ`);
        }
        await scrollTo(page, 0, 0);
        for (const [what, css] of [
          ['tab size', `${LAYER} { tab-size: 3 !important; }`],
          ['letter spacing', `${LAYER} { letter-spacing: 0.02px !important; }`],
        ] as const) {
          const count = await compareCopy(page, `${label} control ${what}`, css);
          report(`the check sees another ${what}: ${label}`, count > 0, 'no pixel differs');
        }
        await page.locator(TEXT).fill(HARD_CASES);
        await scrollTo(page, 0, 0);
        await page.setViewportSize({ width: viewport.width - 90, height: viewport.height });
        await frame(page);
        const count = await compareCopy(page, `${label} resized`);
        report(`one picture after a resize: ${label}`, count === 0, `${count} pixels differ`);
        await page.close();
      }
    });
  }
}

/**
 * What a person does: short code, a line longer than the box, a look at both of its ends, and the line deleted again.
 * The copy must have the scroll size of the text area at each step. One that still scrolls is snapped to other pixels.
 */
async function checkLongLineComesAndGoes(page: Page, label: string): Promise<void> {
  const text = page.locator(TEXT);
  const sizes = (): Promise<string[]> =>
    page.evaluate(
      (selectors) =>
        selectors.map((selector) => {
          const node = document.querySelector(selector);
          return node ? `${node.scrollWidth}x${node.scrollHeight} at ${node.scrollLeft}` : 'missing';
        }),
      [TEXT, LAYER],
    );
  const same = async (step: string): Promise<void> => {
    await frame(page);
    const [own, copy] = await sizes();
    const count = await compareCopy(page, `${label} ${step}`);
    report(`one picture and one scroll size: ${label}, ${step}`, count === 0 && own === copy, { count, own, copy });
  };
  const wide = (): Promise<boolean> => text.evaluate((node) => node.scrollWidth > node.clientWidth);
  const left = (): Promise<number> => text.evaluate((node) => node.scrollLeft);

  await text.fill(HARD_CASES.split('\n').slice(0, 5).join('\n'));
  await same('short code');
  const textWidth = (): Promise<number> => text.evaluate((node) => node.scrollWidth);
  const shortWidth = await textWidth();
  await text.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(`string s = ${'long '.repeat(40)}`);
  report(`the long line scrolls: ${label}`, (await wide()) && (await left()) > 0, await sizes());
  await same('long line typed');
  await scrollTo(page, 0, 0);
  await same('long line, back at its start');
  await text.evaluate((node: HTMLTextAreaElement) => {
    node.setSelectionRange(node.value.lastIndexOf('\n'), node.value.length);
  });
  await page.keyboard.press('Backspace');
  report(`the text is as wide as before the long line: ${label}`, (await textWidth()) === shortWidth, await sizes());
  await same('long line deleted');
}

async function checkScrolling(page: Page, where: string): Promise<void> {
  const text = page.locator(TEXT);
  const together = async (name: string, axis: 0 | 1): Promise<void> => {
    await page.waitForTimeout(300);
    const found = await offsets(page);
    report(
      `scrolls together${where}: ${name}`,
      (found.text[axis] ?? 0) > 0 && String(found.text) === String(found.layer),
      found,
    );
  };
  await text.press('ControlOrMeta+End');
  await text.evaluate((node: HTMLTextAreaElement) => {
    const end = node.value.indexOf('// the end') + 10;
    node.setSelectionRange(end, end);
  });
  await page.keyboard.type(' typed at the end of a long line');
  await together('typing at the end of a long line', 0);
  await scrollTo(page, 0, 0);
  await text.press('PageDown');
  await text.press('PageDown');
  await together('page down', 1);
  await scrollTo(page, 0, 0);
  await text.hover();
  await page.mouse.wheel(170, 230);
  await together('wheel', 1);
  await scrollTo(page, 0, 0);
}

async function checkLongLines(): Promise<void> {
  for (const zoom of [1, 1.25, 0.9])
    for (const width of [1440, 360]) {
      const viewport = { width: Math.round(width / zoom), height: Math.round(1000 / zoom) };
      await withBrowser({ viewport, scale: zoom }, async (context) => {
        for (const theme of ['overclock-dark', 'overclock-light', 'classic']) {
          const { page } = await openLabPage(context, PATH, theme);
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          const label = `${theme}, ${zoom * 100}%, ${width} px`;
          await checkLongLineComesAndGoes(page, label);
          if (width === 1440) {
            await openZenEditor(page);
            await checkLongLineComesAndGoes(page, `${label}, in Zen`);
            // Zen stays on for the next page of this browser.
            await leaveZen(page);
          }
          await page.close();
        }
      });
    }
}

/** Enters Zen with the text already in the box and opens its editor. */
async function openZenEditor(page: Page): Promise<void> {
  await page.locator(TEXT).blur();
  await page.keyboard.press('z');
  await page.locator('html[data-oc-zen~="strip"]').waitFor();
  await page.locator('.oc-zen-paste').click();
  await page.locator(TEXT).waitFor();
  // A passing hint about full screen lies over the editor, and the strip fades in.
  await page.addStyleTag({ content: '.oc-toasts { display: none !important; }' });
  await page.waitForTimeout(600);
}

async function leaveZen(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.locator(TEXT).waitFor({ state: 'hidden' });
  await page.locator('.oc-zen-paste').blur();
  await page.keyboard.press('z');
  await page.locator('html:not([data-oc-zen~="strip"])').waitFor();
  await page.locator(TEXT).waitFor();
  await page.waitForTimeout(600);
}

async function checkZen(context: BrowserContext): Promise<void> {
  const { page } = await openLabPage(context, PATH, 'overclock-dark');
  await page.locator(TEXT).fill(HARD_CASES);
  const equal = async (name: string): Promise<void> => {
    for (const [place, left, top] of [
      ['start', 0, 0],
      ['sideways', 1111, 0],
      ['end', 0, 99_999],
    ] as const) {
      await scrollTo(page, left, top);
      const count = await compareCopy(page, `zen ${name} ${place}`);
      report(`one picture: ${name}, ${place}`, count === 0, `${count} pixels differ`);
    }
    await scrollTo(page, 0, 0);
  };
  const widths = (): Promise<(number | undefined)[]> =>
    page.evaluate(
      (selectors) => selectors.map((selector) => document.querySelector(selector)?.getBoundingClientRect().width),
      [TEXT, LAYER],
    );
  const outside = await widths();
  await openZenEditor(page);
  await equal('in Zen');
  const stale = await compareCopy(page, 'zen control', `${LAYER} { width: ${(outside[1] ?? 0) - 60}px !important; }`);
  report('the check sees a copy with a stale width in Zen', stale > 0, 'no pixel differs');
  await checkScrolling(page, ' in Zen');
  await leaveZen(page);
  await equal('after Zen');
  const after = await widths();
  report('the width is the one from before Zen', String(after) === String(outside), { outside, after });
  await page.setViewportSize({ width: 1100, height: 1000 });
  await openZenEditor(page);
  await equal('in Zen again, in a narrower window');
  await page.close();
}

async function checkBehavior(context: BrowserContext): Promise<void> {
  const { page } = await openLabPage(context, PATH, 'overclock-dark');
  const text = page.locator(TEXT);
  report('an empty box has no layer', (await page.locator(LAYER).count()) === 0, 'there is a layer');
  await text.fill('int zebra = 1; # zebra\nzebra');
  const found = await page.evaluate(() => {
    getSelection()?.removeAllRanges();
    const find = (globalThis as unknown as { find: (text: string) => boolean }).find;
    let count = 0;
    while (count < 20 && find('zebra')) count++;
    return count;
  });
  report('find in page finds each word once', found === 3, `${found} finds for 3 words`);

  const marks = (): Promise<string[]> =>
    page.evaluate(() =>
      [...document.querySelectorAll('.oc-editor__line')].flatMap((line) =>
        [...CSS.highlights]
          .flatMap(([name, highlight]) => [...highlight].map((range) => ({ name: name.slice(8), range })))
          .filter(({ range }) => range.startContainer === line.firstChild)
          .sort((a, b) => a.range.startOffset - b.range.startOffset)
          .map(({ name, range }) => `${name}:${line.textContent.slice(range.startOffset, range.endOffset)}`),
      ),
    );
  report('C++ colors', String(await marks()) === 'keyword:int,number:1', await marks());
  await page.locator('.oc-lang-select').evaluate((select: HTMLSelectElement) => {
    select.value = [...select.options].find(({ text: name }) => name.startsWith('PyPy 3'))?.value ?? '';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  report('another language colors again', String(await marks()) === 'type:int,number:1,comment:# zebra', await marks());

  await text.press('ControlOrMeta+End');
  await page.keyboard.type(' = None');
  const typed = await marks();
  for (let i = 0; i < 10 && (await text.inputValue()).includes('='.concat(' None')); i++)
    await page.keyboard.press('ControlOrMeta+z');
  report(
    'undo takes back the text and its color',
    typed.at(-1) === 'keyword:None' && !String(await marks()).includes('None'),
    {
      typed,
      after: await marks(),
    },
  );

  await text.fill('x = 1 # ');
  await text.press('ControlOrMeta+End');
  const session = await context.newCDPSession(page);
  await session.send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 });
  await frame(page);
  report('composed text is underlined', String(await marks()).includes('composed:にほん'), await marks());
  if (values.out) await text.screenshot({ path: join(values.out, 'composition.png') });
  await session.send('Input.insertText', { text: '日本' });
  await frame(page);
  report('committed text is not', String(await marks()) === 'number:1,comment:# 日本', await marks());
  await page.close();
}

const sizeShown = async (page: Page): Promise<number> => Number(await page.locator(SIZE_BUTTONS).nth(1).textContent());

/** Chooses a text size as a person does, one press after another. */
async function pressToSize(page: Page, size: number): Promise<void> {
  for (let steps = 0; steps < 20; steps++) {
    const now = await sizeShown(page);
    if (now === size) return;
    await page
      .locator(SIZE_BUTTONS)
      .nth(now < size ? 2 : 0)
      .click();
  }
  throw new Error(`the control does not reach ${size}`);
}

/** Where the line of the caret stands on screen, and how far each line number in view stands from its line. */
const lineFacts = (page: Page): Promise<{ caretTop: number; textSize: number; numbersOff: number }> =>
  page.evaluate((text) => {
    const box = document.querySelector<HTMLTextAreaElement>(text);
    const gutter = document.querySelector('.oc-editor__gutter');
    if (!box || !gutter) throw new Error('no editor');
    const { fontSize, lineHeight, paddingTop } = getComputedStyle(box);
    const height = parseFloat(lineHeight);
    const firstTop = box.getBoundingClientRect().top + parseFloat(paddingTop) - box.scrollTop;
    const caretLine = box.value.slice(0, box.selectionStart).split('\n').length - 1;
    const numbersOff = Math.max(
      ...[...gutter.children].map((number, i) => Math.abs(number.getBoundingClientRect().top - firstTop - i * height)),
    );
    return { caretTop: firstTop + caretLine * height, textSize: parseFloat(fontSize), numbersOff };
  }, TEXT);

async function checkSize(page: Page, size: number, label: string): Promise<void> {
  const text = page.locator(TEXT);
  await text.fill(HARD_CASES);
  // A press scrolls the page to a button that is out of view, and that would count as a move of the line.
  await page.locator(SIZE_BUTTONS).first().scrollIntoViewIfNeeded();
  // Line 15 of 53, 100 px under the top edge: every size can scroll it there.
  await text.evaluate((node: HTMLTextAreaElement) => {
    const at = node.value.split('\n').slice(0, 14).join('\n').length + 1;
    node.setSelectionRange(at, at);
    node.scrollTop = 14 * parseFloat(getComputedStyle(node).lineHeight) - 100;
    // In a low window the box of Zen scrolls too, and taking a picture scrolls it.
    node.parentElement?.scrollTo(0, 0);
  });
  await frame(page);
  const before = await lineFacts(page);
  await pressToSize(page, size);
  await frame(page);
  const after = await lineFacts(page);
  report(`the text has ${size} px: ${label}`, after.textSize === size, after);
  report(`the line of the caret stays: ${label}`, Math.abs(after.caretTop - before.caretTop) <= 1, { before, after });
  for (const [place, left, top] of [
    ['start', 0, 0],
    ['sideways', 1111, 0],
    ['end', 0, 99_999],
  ] as const) {
    await scrollTo(page, left, top);
    const count = await compareCopy(page, `${label} ${place}`);
    report(`one picture: ${label}, ${place}`, count === 0, `${count} pixels differ`);
    const { numbersOff } = await lineFacts(page);
    report(`line numbers beside their lines: ${label}, ${place}`, numbersOff <= 1, `${numbersOff} px off`);
  }
  await scrollTo(page, 0, 0);
  const stale = await compareCopy(page, `${label} control`, `${LAYER} { font-size: ${size - 0.1}px !important; }`);
  report(`the check sees a copy of another size: ${label}`, stale > 0, 'no pixel differs');
}

async function checkSizes(): Promise<void> {
  for (const zoom of [1, 1.25])
    await withBrowser({ viewport: { width: 1440 / zoom, height: 1000 / zoom }, scale: zoom }, async (context) => {
      for (const theme of ['overclock-dark', 'classic']) {
        const { page } = await openLabPage(context, PATH, theme);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const label = (size: number, where = ''): string => `${theme}, ${zoom * 100}%, ${size} px${where}`;
        for (const size of [12, 18, 24]) await checkSize(page, size, label(size));
        await openZenEditor(page);
        for (const size of [12, 18, 24]) await checkSize(page, size, label(size, ', in Zen'));
        await page.locator(TEXT).focus();
        await leaveZen(page);
        if (theme !== 'classic') {
          await save(page, { type: 'oc-dev-settings', patch: { problemLayout: 'desk' } });
          await page.locator('html[data-oc-problem-layout="desk"]').waitFor();
          for (const size of [12, 18, 24]) await checkSize(page, size, label(size, ', in Desk'));
          await save(page, { type: 'oc-dev-settings', patch: { problemLayout: 'column' } });
        }
        await page.locator(SIZE_BUTTONS).nth(1).click();
        report(`a press on the number brings back 13: ${label(13)}`, (await lineFacts(page)).textSize === 13, 'not 13');
        await page.close();
      }
    });
  await withBrowser({}, async (context) => {
    const { page } = await openLabPage(context, '/contest/2294/submit', 'overclock-dark');
    for (const size of [12, 18, 24]) await checkSize(page, size, `submit page, ${size} px`);
    const { page: other } = await openLabPage(context, PATH, 'overclock-dark');
    report('another page opens in the same size', (await lineFacts(other)).textSize === 24, await lineFacts(other));
    await pressToSize(page, 20);
    await frame(other);
    report('an open tab follows', (await lineFacts(other)).textSize === 20, await lineFacts(other));
    await other.locator(SIZE_BUTTONS).nth(2).focus();
    await other.keyboard.press('Enter');
    await other.keyboard.press('Space');
    report('the keyboard presses A+', (await sizeShown(other)) === 22, await sizeShown(other));
  });
}

/** `loads` loads per theme, on a CPU `rate` times slower. Only a slow load shows what a late font or style moves. */
async function checkFirstFrame(context: BrowserContext, loads: number, rate: number, size: number): Promise<void> {
  const first = await openLabPage(context, PATH, 'overclock-dark');
  const code = `int main() {\n${'  return 0;\n'.repeat(12)}}`;
  await save(first.page, { type: 'oc-dev-import', local: { 'draft:4A': { code, t: Date.now() } } });
  await pressToSize(first.page, size);
  await first.page.close();
  for (const theme of ['overclock-dark', 'classic']) {
    const wrong: string[][] = [];
    for (let load = 0; load < loads; load++) {
      const { page } = await openLabPage(context, PATH, theme, async (tab) => {
        await (await context.newCDPSession(tab)).send('Emulation.setCPUThrottlingRate', { rate });
        await tab.addInitScript(
          ([text, layer]) => {
            const frames: { drawn: string; colors: number; place: string; size: string }[] = [];
            Object.assign(globalThis, { ocFrames: frames });
            const look = (): void => {
              const box = document.querySelector<HTMLTextAreaElement>(text);
              if (box?.value) {
                const copy = document.querySelector(layer);
                const lines = [...(copy?.querySelectorAll('.oc-editor__line') ?? [])];
                const { x, width, height } = box.getBoundingClientRect();
                frames.push({
                  drawn: lines.map((line) => line.textContent).join('\n') === box.value ? 'whole' : 'missing',
                  colors: [...CSS.highlights.values()].reduce((sum, { size }) => sum + size, 0),
                  place: `${width}x${height} at ${x}`,
                  size: getComputedStyle(box).fontSize,
                });
              }
              requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
          },
          [TEXT, LAYER] as const,
        );
      });
      const frames = await page.evaluate(
        () => (globalThis as unknown as { ocFrames: { drawn: string; colors: number; place: string }[] }).ocFrames,
      );
      const kinds = [...new Set(frames.map((each) => JSON.stringify(each)))];
      if (kinds.length !== 1 || !String(kinds).includes('whole') || !String(kinds).includes(`"${size}px"`))
        wrong.push(kinds);
      await page.close();
    }
    report(
      `${theme}: a draft has its colors and its place in its first frame, ${size} px, ${loads} loads, CPU ${rate} times slower`,
      wrong.length === 0,
      { wrongLoads: wrong.length, first: wrong[0] },
    );
  }
}

/** The card with the colors switched off, or as a build without them draws it. */
async function plainCards(name: string): Promise<Buffer[]> {
  const pictures: Buffer[] = [];
  await withBrowser({ build: name }, async (context) => {
    for (const theme of ['overclock-dark', 'overclock-light', 'classic']) {
      const { page } = await openLabPage(context, PATH, theme);
      await save(page, { type: 'oc-dev-settings', patch: { editorColors: false } });
      for (const code of ['', HARD_CASES]) {
        await page.locator(TEXT).fill(code);
        await page.waitForTimeout(700);
        await frame(page);
        pictures.push(await page.locator('.oc-editor').screenshot({ animations: 'disabled' }));
      }
      const isOff = (await page.locator(LAYER).count()) === 0;
      await save(page, { type: 'oc-dev-settings', patch: { editorColors: true } });
      await page.waitForTimeout(200);
      // A build from before the colors has no layer, so its text area draws the text.
      const inkOfBefore = `${TEXT} { color: var(--site-text); }`;
      const hasLayer = (await page.locator(LAYER).count()) > 0;
      pictures.push(await pictureWith(page, hasLayer ? ONE_INK : inkOfBefore));
      await page.locator(TEXT).fill('');
      await frame(page);
      pictures.push(await page.locator('.oc-editor').screenshot({ animations: 'disabled' }));
      await save(page, { type: 'oc-dev-settings', patch: { editorColors: false } });
      await page.locator(TEXT).fill(HARD_CASES);
      await openZenEditor(page);
      await page.locator(TEXT).blur();
      pictures.push(await page.locator('.oc-editor').screenshot({ animations: 'disabled' }));
      // Zen stays on for the next page of this browser.
      await page.locator(TEXT).focus();
      await leaveZen(page);
      report(`${name}: no layer while off, ${theme}`, isOff, 'there is a layer');
      await page.close();
    }
  });
  return pictures;
}

async function checkAll(): Promise<void> {
  await checkExactness();
  await checkLongLines();
  await withBrowser({}, async (context) => {
    const { page } = await openLabPage(context, PATH, 'overclock-dark');
    await page.locator(TEXT).fill(HARD_CASES);
    await checkScrolling(page, '');
    await page.close();
  });
  await withBrowser({}, checkZen);
  await withBrowser({}, checkBehavior);
  await checkSizes();
  await checkFirstFrames(3);
  if (values.before) {
    const [off, before] = [await plainCards(build ?? ''), await plainCards(values.before)];
    for (const [i, picture] of off.entries()) {
      const count = differentPixels(`off ${i}`, picture, before[i] ?? Buffer.alloc(0));
      const what =
        ['switched off and empty', 'switched off with code', 'on, in one color', 'on and empty', 'switched off in Zen'][
          i % 5
        ] ?? '';
      report(`${what}, picture ${i + 1} equals the build before`, count === 0, `${count} pixels differ`);
    }
  }
}

/** The code font can arrive after the first frame. Chance decides that in a load, so here another font takes its place. */
async function checkFontArrival(context: BrowserContext): Promise<void> {
  for (const theme of ['overclock-dark', 'classic']) {
    const { page } = await openLabPage(context, PATH, theme);
    await page.locator(TEXT).fill(HARD_CASES);
    const place = (): Promise<string> =>
      page.locator(TEXT).evaluate((node) => {
        const { x, width, height } = node.getBoundingClientRect();
        return `${width}x${height} at ${x}`;
      });
    const withCodeFont = await place();
    await page.addStyleTag({ content: `.oc-editor__gutter, ${TEXT} { font-family: serif !important; }` });
    const withoutCodeFont = await place();
    report(`${theme}: the box does not move when the code font arrives`, withCodeFont === withoutCodeFont, {
      withCodeFont,
      withoutCodeFont,
    });
    await page.close();
  }
}

async function checkFirstFrames(loads: number): Promise<void> {
  await withBrowser({}, checkFontArrival);
  for (const size of [13, 18])
    for (const rate of [1, 4]) await withBrowser({}, (context) => checkFirstFrame(context, loads, rate, size));
}

await ensureMirror();
if (values['first-frame']) await checkFirstFrames(Number(values['first-frame']));
else if (values.sizes) await checkSizes();
else await (values['long-line'] ? checkLongLines() : checkAll());
if (failed) process.exitCode = 1;
