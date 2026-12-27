/**
 * Checks the slim bar of the submit box (D289): in a card of 560 px or more the language, the text size, the file, the
 * note, Clear, Run samples and Submit stand in one row of 34 px under the code; a narrower card has two such rows, and
 * a phone has targets of 44 px. It reads every layout at six window sizes and fails when a control is cut, covered or
 * out of the card, when a word of the note is cut, when the name of the box is gone for a screen reader, and when a
 * verdict, a waiting submit or an error moves a control or the first line of the code.
 * Then, in the narrowest card with one row: text sizes from 12 to 20, the longest language name, the words of a run and
 * the hint about a quick resubmit. Then: the fade under the upper edge, a dropped file, the reason of a disabled Submit,
 * the menu of the languages inside the window, the one edge that shows the focus, a contest page, the submit page, the
 * strip of Zen, and every palette theme. The handle of the drag line in Desk and Bench has a contrast of 3 or more with
 * the page and gets stronger under the pointer.
 *
 * pnpm exec tsx tools/lab/checks/slim-bar.mts <lab build> [folder for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { DESK_PROBLEM_PATH, routeDeskProblem } from '../desk-problems';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (out) mkdirSync(out, { recursive: true });

const THEME = 'overclock-dark';
const BAR = 34;
const ONE_BAR_FROM = 560;
const SIZES = [
  [390, 844],
  [1280, 586],
  [1440, 790],
  [1470, 830],
  [1536, 730],
  [1920, 960],
] as const;
const CODE = Array.from({ length: 40 }, (_, i) => `  int value${String(i)} = ${String(i)};`).join('\n');
const TEXT = '.oc-submit .oc-editor__text';
/** The states of the line with the verdict, with the classes that `setResult` in submit-panel.ts gives it. */
const RESULTS = [
  ['pending', 'Running on test 12'],
  ['ok', 'Accepted'],
  ['bad', 'Wrong answer on test 2'],
  ['error', 'Codeforces refused the submit. Your code is kept.'],
] as const;

const fails: string[] = [];
let checked = 0;
const handles: number[] = [];
const expect = (ok: boolean, what: string): void => {
  checked += 1;
  if (!ok) fails.push(what);
};

interface Bar {
  readonly card: number;
  readonly rows: number;
  readonly heights: readonly number[];
  /** Places inside the card: what loads above it in Column moves the whole card. */
  readonly buttons: Readonly<Record<string, readonly number[]>>;
  readonly centers: readonly number[];
  readonly small: readonly string[];
  readonly cut: readonly string[];
  readonly outside: readonly string[];
  readonly touching: number;
  readonly name: string;
  readonly code: number;
  readonly scroll: number;
}

const readBar = (page: Page): Promise<Bar> =>
  page.evaluate(() => {
    const need = (selector: string): HTMLElement => {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) throw new Error(`no ${selector}`);
      return node;
    };
    const card = need('.oc-submit > .oc-editor-card').getBoundingClientRect();
    const head = need('.oc-submit .oc-editor-card__head').getBoundingClientRect();
    const foot = need('.oc-submit .oc-editor-card__foot').getBoundingClientRect();
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(
        '.oc-submit .oc-editor-card__head button, .oc-submit .oc-editor-card__foot > button',
      ),
    ].filter((button) => button.checkVisibility() && !button.closest('.oc-lang-pop'));
    const nameOf = (button: HTMLElement): string => (button.getAttribute('aria-label') ?? button.textContent).trim();
    const boxes = buttons.map((button) => [nameOf(button), button.getBoundingClientRect()] as const);
    const words = [
      ...document.querySelectorAll<HTMLElement>(
        '.oc-submit .oc-editor-card__status, .oc-submit .oc-quick-hint, .oc-submit .oc-lang-trigger-name, .oc-tests-summary',
      ),
    ].filter((node) => node.checkVisibility() && node.getClientRects().length > 0);
    return {
      card: card.width,
      rows: Math.abs(head.top - foot.top) < 1 ? 1 : 2,
      heights: [head.height, foot.height],
      buttons: Object.fromEntries(
        boxes.map(([name, box]) => [
          name,
          [box.left - card.left, box.top - card.top, box.width, box.height].map(Math.round),
        ]),
      ),
      centers: boxes.map(([, box]) => box.top + box.height / 2),
      small: boxes.filter(([, box]) => box.width < 44 || box.height < 44).map(([name]) => name),
      cut: words
        .filter((node) => node.scrollWidth > node.clientWidth + 1)
        .map((node) => `${node.className}: ${node.innerText}`),
      outside: boxes
        .filter(
          ([, box]) => box.left < card.left || box.right > card.right || box.top < card.top || box.bottom > card.bottom,
        )
        .map(([name]) => name),
      touching: boxes.filter(([, a], index) =>
        boxes
          .slice(index + 1)
          .some(
            ([, b]) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1,
          ),
      ).length,
      name: need('.oc-submit .oc-editor-card__title').textContent,
      code: need('.oc-submit .oc-editor').getBoundingClientRect().height,
      scroll: need('.oc-submit .oc-editor__text').scrollTop,
    };
  });

function judge(bar: Bar, at: string, isPhone = false): void {
  const rows = bar.card >= ONE_BAR_FROM ? 1 : 2;
  expect(bar.rows === rows, `${at}: ${String(bar.rows)} rows in a card of ${String(Math.round(bar.card))} px`);
  const height = isPhone ? 48 : BAR;
  expect(
    bar.heights.every((now) => Math.abs(now - height) <= 1),
    `${at}: rows of ${bar.heights.join(' and ')} px, not ${String(height)}`,
  );
  expect(bar.cut.length === 0, `${at}: cut: ${bar.cut.join(' | ')}`);
  expect(bar.outside.length === 0, `${at}: outside the card: ${bar.outside.join(', ')}`);
  expect(bar.touching === 0, `${at}: ${String(bar.touching)} controls cover another`);
  expect(bar.name === 'Submit solution', `${at}: the box is named "${bar.name}"`);
  const names = Object.keys(bar.buttons).join(', ');
  for (const name of ['Language', 'Smaller', 'Larger', 'Open file', 'Clear', 'Run samples', 'Submit'])
    expect(names.includes(name), `${at}: no "${name}" in ${names}`);
  if (rows === 1)
    expect(
      Math.max(...bar.centers) - Math.min(...bar.centers) < 0.3,
      `${at}: controls off one center line: ${bar.centers.join(', ')}`,
    );
  if (isPhone) expect(bar.small.length === 0, `${at}: under 44 px: ${bar.small.join(', ')}`);
}

const setResult = (page: Page, kind: string, text: string): Promise<void> =>
  page.evaluate(
    ([name, words]) => {
      const result = document.querySelector('.oc-submit > .oc-result');
      if (!result) throw new Error('no line for the verdict');
      result.className = `oc-result is-${name}`;
      const line = document.createElement('span');
      line.className = 'oc-result__text';
      line.textContent = words;
      result.replaceChildren(line);
    },
    [kind, text] as const,
  );

/** Contrast of the handle of a drag line with the page, at rest and under the pointer. */
async function judgeHandle(page: Page, at: string): Promise<void> {
  const line = page.locator('.oc-split-line:is(.oc-split-line--samples, .oc-split-line--tests):visible');
  const contrast = (): Promise<number> =>
    line.evaluate((node) => {
      const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!pen) throw new Error('no canvas');
      const light = (color: string): number => {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = color;
        pen.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0] = [...pen.getImageData(0, 0, 1, 1).data].map((value) => {
          const part = value / 255;
          return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const handle = getComputedStyle(node, '::after');
      if (handle.opacity !== '1') return 0;
      const [a, b] = [light(handle.backgroundColor), light(getComputedStyle(document.body).backgroundColor)];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  const atRest = await contrast();
  await line.hover();
  await page.waitForTimeout(500);
  const hovered = await contrast();
  await page.mouse.move(2, 2);
  handles.push(atRest);
  expect(atRest >= 3, `${at}: the handle of the drag line has a contrast of ${atRest.toFixed(2)}, not 3`);
  expect(
    hovered >= atRest * 1.2,
    `${at}: under the pointer the handle goes only from ${atRest.toFixed(2)} to ${hovered.toFixed(2)}`,
  );
}

/** Every note about a draft, with its short form and its button, as submit-panel.ts writes them. */
const DRAFT_NOTES: readonly (readonly [words: string, short: string, button: string, shortButton?: string])[] = [
  ['Your earlier draft is kept.', '', 'Restore my draft'],
  [
    'Written in GNU G++17 7.3.0, which this page does not offer. Your earlier draft is kept.',
    'Pick language',
    'Restore my draft',
    'Restore',
  ],
  ['Written in GNU G++17 7.3.0, which this page does not offer.', 'Language not offered', ''],
  ['Draft restored. Your code of 2294C1 is kept there.', '2294C1 is kept', 'Use it here', 'Use it'],
  ['Still your code of 2294C1. It is kept there too.', 'Code of 2294C1', ''],
  ['Your accepted code is kept.', 'Accepted', 'Show it'],
  ['Draft from another tab · 3 minutes ago', 'From another tab', ''],
  ['This code could not be saved in this browser. Copy it before you leave.', 'Not saved. Copy it.', ''],
  ['Reload the page to submit.', 'Reload to submit', ''],
];

/** Long code with wide lines, scrolled to its end: one scroller, and the line numbers beside their lines. */
async function judgeLongCode(page: Page, at: string): Promise<void> {
  const long = Array.from({ length: 60 }, (_, i) => `int line_${String(i + 1)} = 0; //${' wide'.repeat(80)}`).join(
    '\n',
  );
  await page.locator(TEXT).fill(long);
  const end = await page.locator(TEXT).evaluate(async (text) => {
    text.scrollTop = text.scrollHeight;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const box = text.closest('.oc-editor');
    const numbers = box?.querySelector('.oc-editor__gutter');
    return {
      code: text.scrollTop,
      numbers: numbers?.scrollTop ?? -1,
      hiddenByBox: box ? text.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom : -1,
    };
  });
  expect(
    end.code > 0 && Math.abs(end.code - end.numbers) <= 1 && Math.abs(end.hiddenByBox) <= 1,
    `${at}, the end of long code: ${JSON.stringify(end)}`,
  );
}

/** The room between Submit and the right and lower edge of the card. */
const roomOfSubmit = (page: Page): Promise<{ right: number; under: number }> =>
  page.evaluate(() => {
    const card = document.querySelector('.oc-submit > .oc-editor-card')?.getBoundingClientRect();
    const submit = document.querySelector('.oc-submit .oc-button--primary')?.getBoundingClientRect();
    return card && submit
      ? { right: card.right - submit.right, under: card.bottom - submit.bottom }
      : { right: -1, under: -1 };
  });

/** `last` is the note that stays on the page, for a picture. */
async function judgeNotes(page: Page, at: string, last?: number): Promise<void> {
  const before = await roomOfSubmit(page);
  for (const [words, short, button, shortButton = button] of [
    ...DRAFT_NOTES,
    ...(last === undefined ? [] : DRAFT_NOTES.slice(last, last + 1)),
  ]) {
    await page.evaluate(
      ([text, brief, label, briefLabel]) => {
        const note = document.createElement('span');
        note.className = 'oc-code-note';
        note.dataset['ocShort'] = brief;
        note.textContent = text;
        const status = document.querySelector('.oc-submit .oc-editor-card__status');
        if (!label) {
          status?.replaceChildren(note);
          return;
        }
        const control = document.createElement('button');
        control.className = 'oc-button oc-button--ghost oc-button--xs';
        const action = document.createElement('span');
        action.className = 'oc-code-note';
        action.dataset['ocShort'] = briefLabel;
        action.textContent = label;
        control.append(action);
        const holder = document.createElement('span');
        holder.className = brief === 'Pick language' ? 'oc-draft-note is-long' : 'oc-draft-note';
        holder.append(note, control);
        status?.replaceChildren(holder);
      },
      [words, short, button, shortButton] as const,
    );
    const { card, cut, outside, touching } = await readBar(page);
    const room = await roomOfSubmit(page);
    expect(
      Math.abs(room.right - before.right) <= 1 && room.under >= Math.min(before.under, 4) - 0.5,
      `${at}, the note "${words}" with the button "${button}" moves Submit: ${JSON.stringify({ before, room })}`,
    );
    expect(
      cut.length + outside.length + touching === 0,
      `${at}, card of ${String(Math.round(card))} px, the note "${words}" with the button "${button}": ${JSON.stringify({ cut, outside, touching })}`,
    );
  }
}

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  pageScrollbars: true,
});
await lab.context.addInitScript('globalThis.__name = (fn) => fn;');

const open = async (layout: string, [width, height]: readonly [number, number], theme = THEME): Promise<Page> => {
  const { page } = await openLabPage(lab.context, `${DESK_PROBLEM_PATH}#oc-layout=${layout}`, theme, async (tab) => {
    await tab.setViewportSize({ width, height });
    await routeDeskProblem(tab, 'three');
  });
  return page;
};
const picture = async (page: Page, name: string): Promise<void> => {
  if (out) await page.screenshot({ path: join(out, `${name}.png`) });
};

try {
  for (const layout of ['column', 'desk', 'bench']) {
    for (const size of SIZES) {
      const at = `${layout}, ${size.join('x')}`;
      const isPhone = size[0] < 480;
      const page = await open(layout, size);
      judge(await readBar(page), `${at}, no code`, isPhone);
      await page.locator(TEXT).fill(CODE);
      await page.waitForTimeout(900);
      const rest = await readBar(page);
      judge(rest, `${at}, code`, isPhone);
      await picture(page, `${layout}-${size.join('x')}`);
      for (const [kind, text] of RESULTS) {
        await setResult(page, kind, text);
        const now = await readBar(page);
        const isSame = JSON.stringify(now.buttons) === JSON.stringify(rest.buttons);
        // In Column the page scrolls and the line stands under the card, so nothing above it moves either.
        expect(isSame, `${at}, ${kind}: a control moved`);
        expect(now.code === rest.code && now.scroll === rest.scroll, `${at}, ${kind}: the code moved`);
        const inView = await page.evaluate(() => {
          const line = document.querySelector('.oc-submit > .oc-result')?.getBoundingClientRect();
          return Boolean(line && line.height >= 20);
        });
        expect(inView, `${at}, ${kind}: the line is not drawn`);
        await picture(page, `${layout}-${size.join('x')}-${kind}`);
      }
      await page.close();
    }
  }

  const page = await open('desk', [1232, 700]);
  // The draft of the pages before comes back.
  await page.locator(TEXT).fill('');
  const empty = await page.evaluate(() => {
    const submit = document.querySelector<HTMLButtonElement>('.oc-submit .oc-button--primary');
    return {
      hint: document.querySelector<HTMLTextAreaElement>('.oc-submit .oc-editor__text')?.placeholder ?? '',
      isDisabled: submit?.disabled,
      spoken: submit?.getAttribute('aria-description') ?? '',
      tooltip: submit?.parentElement?.title ?? '',
      keys: submit?.title ?? '',
    };
  });
  expect(empty.hint.startsWith('Paste or write your solution here.'), `the empty editor says "${empty.hint}"`);
  expect(
    empty.isDisabled === true && empty.spoken !== '' && empty.spoken === empty.tooltip && /\(.+\)/.test(empty.keys),
    `Submit without code: ${JSON.stringify(empty)}`,
  );
  await page.locator(TEXT).evaluate((node) => {
    const data = new DataTransfer();
    data.items.add(new File(['int dropped;'], 'a.cpp'));
    node.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await page.waitForTimeout(300);
  expect((await page.locator(TEXT).inputValue()) === 'int dropped;', 'a file dropped on the editor is not taken');

  await page.locator(TEXT).fill(CODE);
  const narrowest = (await readBar(page)).card;
  expect(narrowest >= ONE_BAR_FROM && narrowest < 575, `the narrow card is ${String(narrowest)} px wide`);
  const fade = async (top: number): Promise<string> => {
    await page.locator(TEXT).evaluate((node, to) => node.scrollTo(0, to), top);
    await page.waitForTimeout(150);
    return page.evaluate(
      () => getComputedStyle(document.querySelector('.oc-submit .oc-editor') ?? document.body, '::before').opacity,
    );
  };
  const [atTop, scrolled] = [await fade(0), await fade(200)];
  expect(atTop === '0' && scrolled === '1', `the fade is ${atTop} at the top and ${scrolled} over scrolled code`);
  await picture(page, 'scrolled');
  await page.evaluate(() => {
    const hint = document.querySelector<HTMLElement>('.oc-submit .oc-quick-hint');
    if (!hint) throw new Error('no hint');
    const words = document.createElement('span');
    words.className = 'oc-bar-words';
    words.textContent = 'Quick resubmits pass less often. ';
    hint.replaceChildren(words, 'Run the samples first.');
    hint.hidden = false;
  });
  judge(await readBar(page), 'the hint about a quick resubmit');
  await picture(page, 'hint');
  await page.evaluate(() => {
    const hint = document.querySelector<HTMLElement>('.oc-submit .oc-quick-hint');
    if (hint) hint.hidden = true;
  });
  await judgeNotes(page, 'narrow bar');
  for (const words of ['12 of 12 can be right', '12 of 12 tests failed', 'All 12 tests passed']) {
    await page.evaluate((text) => {
      const summary = document.querySelector('.oc-submit .oc-tests-summary');
      if (!summary) throw new Error('no summary');
      summary.textContent = text;
      summary.closest('.oc-submit')?.setAttribute('data-oc-tests-summary', '');
    }, words);
    judge(await readBar(page), words);
  }
  await picture(page, 'summary');
  await page.evaluate(() => {
    document.querySelector('.oc-submit')?.removeAttribute('data-oc-tests-summary');
  });
  for (const button of ['Smaller', 'Larger']) {
    for (let press = 0; press < 9; press += 1) {
      const control = page.locator(`.oc-submit .oc-code-size button[aria-label^="${button}"]`);
      if (await control.isDisabled()) break;
      await control.click();
      judge(await readBar(page), `text size, ${button} ${String(press + 1)} times`);
    }
  }
  const cutNames = await page.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('.oc-submit .oc-lang-picker select');
    const name = document.querySelector('.oc-submit .oc-lang-trigger-name');
    if (!select || !name || select.options.length < 30) return ['no list of languages'];
    const chosen = select.value;
    const choose = (value: string): void => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const cut = [...select.options].map(({ value }) => {
      choose(value);
      return name.scrollWidth > name.clientWidth ? (name.textContent ?? '') : '';
    });
    choose(chosen);
    // Its name holds the version, and the tooltip has it whole.
    return cut.filter((text) => text && !text.startsWith('PascalABC.NET'));
  });
  expect(!cutNames.length, `names of languages are cut: ${cutNames.join(', ')}`);
  await page.evaluate(() => {
    const name = document.querySelector('.oc-submit .oc-lang-trigger-name');
    if (name) name.textContent = 'GNU G++23 14.2 (64 bit, msys2)';
  });
  const long = await readBar(page);
  expect(long.rows === 1 && long.outside.length === 0 && long.touching === 0, 'a long language name breaks the bar');

  await page.locator('.oc-submit .oc-lang-trigger').click();
  const menu = await page.locator('.oc-submit .oc-lang-pop').boundingBox();
  expect(
    Boolean(menu && menu.x >= 0 && menu.y >= 0 && menu.x + menu.width <= 1232 && menu.y + menu.height <= 700),
    `the menu of the languages is out of the window: ${JSON.stringify(menu)}`,
  );
  await picture(page, 'languages');
  await page.keyboard.press('Escape');

  const ring = await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('.oc-submit');
    const card = box?.querySelector('.oc-editor-card');
    if (!box || !card) throw new Error('no box');
    const corner = getComputedStyle(card).borderTopLeftRadius;
    box.focus({ focusVisible: true } as FocusOptions);
    const [outer, inner] = [getComputedStyle(box), getComputedStyle(card)];
    return {
      focused: document.activeElement === box,
      rings: [outer.outlineStyle, inner.outlineStyle].join(),
      isSameCorner: inner.borderTopLeftRadius === corner,
    };
  });
  expect(ring.focused && ring.rings === 'none,none' && ring.isSameCorner, `the focus: ${JSON.stringify(ring)}`);
  await page.close();

  for (const path of ['/contest/2294/problem/A#oc-layout=desk', '/contest/2294/submit', '/problemset/submit']) {
    for (const [width, height] of [
      [1280, 586],
      [1440, 790],
      [390, 844],
    ] as const) {
      const { page: other } = await openLabPage(lab.context, path, THEME, (tab) =>
        tab.setViewportSize({ width, height }),
      );
      await other.locator(TEXT).fill(CODE);
      await other.waitForTimeout(900);
      const bar = await readBar(other);
      expect(bar.rows === (bar.card >= ONE_BAR_FROM ? 1 : 2), `${path}, ${String(width)}: ${String(bar.rows)} rows`);
      expect(
        bar.cut.length + bar.outside.length + bar.touching === 0,
        `${path}, ${String(width)}: ${JSON.stringify(bar)}`,
      );
      await picture(other, `${path.split('#')[0]?.replaceAll('/', '-') ?? ''}-${String(width)}`);
      await judgeNotes(other, `${path}, ${String(width)}`);
      await other.close();
    }
  }

  // With Python, Codeforces adds a line about PyPy. It has its own row, so the bar keeps its places.
  for (const path of ['/contest/2294/problem/A#oc-layout=desk', '/contest/2294/submit'] as const) {
    for (const [width, height] of [
      [1280, 586],
      [1440, 790],
    ] as const) {
      const { page: python } = await openLabPage(lab.context, path, THEME, (tab) =>
        tab.setViewportSize({ width, height }),
      );
      await python.locator(TEXT).fill(CODE);
      const pick = (name: string): Promise<void> =>
        python.locator('.oc-submit .oc-lang-picker select').evaluate((node, start) => {
          const select = node as HTMLSelectElement;
          select.value = [...select.options].find(({ text }) => text.startsWith(start))?.value ?? '';
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }, name);
      await pick('Python 3');
      const line = python.locator('.oc-submit-language-note', { hasText: 'PyPy' });
      await line.waitFor();
      await python.waitForTimeout(900);
      const at = `${path}, ${String(width)}, Python`;
      const bar = await readBar(python);
      expect(
        bar.rows === 1 && bar.cut.length + bar.outside.length + bar.touching === 0,
        `${at}: ${JSON.stringify(bar)}`,
      );
      const places = await python.evaluate(() => {
        const box = (selector: string): DOMRect | undefined =>
          document.querySelector(`.oc-submit ${selector}`)?.getBoundingClientRect();
        const [card, row, foot] = [
          box('> .oc-editor-card'),
          box('.oc-submit-language-note'),
          box('.oc-editor-card__foot'),
        ];
        return { room: (card?.width ?? 0) - (row?.width ?? 0), over: (foot?.top ?? 0) - (row?.bottom ?? 0) };
      });
      expect(
        Math.abs(places.room) <= 2 && Math.abs(places.over) <= 1,
        `${at}: the line about PyPy is no full row over the bar: ${JSON.stringify(places)}`,
      );
      await picture(python, `python-${path.includes('submit') ? 'submit' : 'desk'}-${String(width)}`);
      await judgeNotes(python, at);
      await pick('GNU G++23');
      await python.waitForTimeout(900);
      await python.close();
    }
  }

  // A ring follows the corners of its box: no rule for the focus may give a button or a tab other corners.
  for (const [path, boxes] of [
    ['/problemset/problem/4/A#oc-layout=bench', '.oc-tests__tab'],
    ['/problemset', 'a.oc-tab'],
    ['/problemset#oc-practice', 'a.oc-button'],
  ] as const) {
    const { page: other } = await openLabPage(lab.context, path, THEME);
    const box = other.locator(boxes).first();
    await box.waitFor();
    const corners = await box.evaluate((node: HTMLElement) => {
      const atRest = getComputedStyle(node).borderTopLeftRadius;
      node.focus({ focusVisible: true } as FocusOptions);
      return [node.matches(':focus-visible'), atRest, getComputedStyle(node).borderTopLeftRadius];
    });
    expect(corners[0] === true && corners[1] === corners[2], `${boxes}: corners with the focus ${corners.join(', ')}`);
    await other.close();
  }

  for (const layout of ['desk', 'bench', 'column'] as const) {
    const wide = await open(layout, [1280, 586]);
    await judgeLongCode(wide, layout);
    await wide.close();
  }

  const zen = await open('desk', [1280, 586]);
  await zen.keyboard.press('z');
  await zen.locator('html[data-oc-zen~="strip"]').waitFor();
  await zen.waitForTimeout(800);
  const strip = await zen.evaluate(() => {
    const card = document.querySelector('.oc-submit > .oc-editor-card')?.getBoundingClientRect();
    const buttons = [...document.querySelectorAll<HTMLElement>('.oc-submit .oc-editor-card button')]
      .filter((button) => button.checkVisibility() && !button.closest('.oc-lang-pop'))
      .map((button) => Math.round(button.getBoundingClientRect().height));
    return { height: Math.round(card?.height ?? 0), buttons };
  });
  expect(
    strip.height >= 34 && strip.height <= 38 && strip.buttons.length > 2 && strip.buttons.every((now) => now <= 26),
    `the strip of Zen: ${JSON.stringify(strip)}`,
  );
  await picture(zen, 'zen');
  await judgeNotes(zen, 'the strip of Zen', 1);
  await picture(zen, 'zen-note');
  await zen.locator('.oc-submit [aria-label="Open the editor"]').click();
  await judgeLongCode(zen, 'the opened editor of Zen');
  await picture(zen, 'zen-open');
  await zen.keyboard.press('Escape');
  await zen.keyboard.press('z');
  await zen.locator('html:not([data-oc-zen~="strip"])').waitFor();
  await zen.close();

  const bench = await open('bench', [1280, 586]);
  await judgeHandle(bench, 'bench');
  await bench.close();
  for (const { id } of PALETTE_THEMES) {
    const themed = await open('desk', [1280, 586], id);
    judge(await readBar(themed), id);
    await judgeNotes(themed, id);
    await judgeHandle(themed, id);
    await themed.close();
  }
} catch (error) {
  fails.push(`stopped: ${String(error)}`);
} finally {
  await lab.close();
}

console.log(
  JSON.stringify({ ok: fails.length === 0, checked, leastHandleContrast: Math.min(...handles), fails }, null, 1),
);
if (fails.length) process.exitCode = 1;
