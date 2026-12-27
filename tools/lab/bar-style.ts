import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { BAR_STYLES, type BarStyle, DEFAULT_TOP_BAR } from '../../src/themes/bar-styles';
import { checkBarPress, type PressCheck } from './bar-press';
import { ensureMirror, launchLab, openLabPage } from './browser';
import { resolvePagePath, selectLabPages } from './pages';
import { readFixtureIndex, REPO_DIR } from './paths';

/** The widths and looks every top bar style must hold (docs/skin-engine.md, "The gate for a top bar style"). */
const WIDTHS = [1440, 1024, 720, 390, 360] as const;
const LABELS = ['text', 'icons', 'both'] as const;
const THEMES = ['overclock-dark', 'overclock-light'] as const;
const HEIGHT = 900;

const TRIGGERS = {
  More: '.oc-nav__more',
  'the account menu': '.oc-tools > .oc-account',
  'the bell panel': '.oc-tools__bell > button',
} as const;
type LayerName = keyof typeof TRIGGERS | 'the tab editor';

type Rgb = readonly [number, number, number];

const channel = (value: number): number => {
  const part = value / 255;
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** The WCAG contrast ratio of two colours. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a) + 0.05, luminance(b) + 0.05];
  return Math.max(x, y) / Math.min(x, y);
}

/** How far two colours are apart: the largest difference of one channel, 0 to 255. */
export function distance(a: Rgb, b: Rgb): number {
  return Math.max(...a.map((value, index) => Math.abs(value - (b[index] ?? 0))));
}

export interface StyleGateOptions {
  readonly build: string;
  readonly style: string;
  readonly themes?: readonly string[];
  readonly widths?: readonly number[];
  /** The tab light the style is checked with; the default one when it is left out. */
  readonly light?: string;
  /** The home mark the style is checked with; the default of the build when it is left out. */
  readonly mark?: string;
}

export interface StyleGateReport {
  readonly ok: boolean;
  readonly style: string;
  /** How many facts were compared. */
  readonly checks: number;
  /** One line per failure: where, which element, the measured value and what it should be. */
  readonly fails: readonly string[];
}

/** Saves settings from the service worker, as another tab would. */
export async function saveSettings(context: BrowserContext, patch: Record<string, unknown>): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    `chrome.storage.sync.get('settings').then(({ settings }) => {
      const patch = ${JSON.stringify(patch)};
      const topBar = { ...settings?.topBar, ...patch.topBar };
      return chrome.storage.sync.set({ settings: { ...settings, ...patch, topBar } });
    })`,
  );
}

/** One run of the gate: the page, where it is, and what failed so far. */
class StyleGate {
  readonly fails: string[] = [];
  checks = 0;
  private where = '';

  constructor(
    private readonly context: BrowserContext,
    private readonly style: BarStyle,
    private readonly widths: readonly number[],
    private readonly light: string,
    private readonly homeMark: string,
  ) {}

  /** Runs one part of the gate. A part that cannot finish, such as a control that takes no click, is a failure. */
  private async part(name: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.fails.push(`${this.where}: the check of ${name} stopped: ${reason.split('\n').slice(0, 4).join(' ')}`);
    }
  }

  private expect(ok: boolean, message: string): void {
    this.checks++;
    if (!ok) this.fails.push(`${this.where}: ${message}`);
  }

  private expectNone(problems: readonly string[], checks: number): void {
    this.checks += checks;
    this.fails.push(...problems.map((problem) => `${this.where}: ${problem}`));
  }

  /** Fails for every value that differs from the first one, by name. */
  private expectSame(what: string, values: readonly (readonly [name: string, value: unknown])[]): void {
    const [first, ...rest] = values;
    if (!first) return;
    for (const [name, value] of rest)
      this.expect(value === first[1], `${what} of ${name} is ${String(value)}, of ${first[0]} ${String(first[1])}`);
  }

  private read<T>(page: Page, call: string): Promise<T> {
    return page.evaluate<T>(`window.__ocBar.${call}`);
  }

  private async open(path: string, theme: string): Promise<Page> {
    const probe = readFileSync(join(REPO_DIR, 'tools', 'lab', 'checks', 'bar-style.js'), 'utf8');
    const { page } = await openLabPage(this.context, path, theme, async (blank) => {
      await blank.addInitScript({ content: probe });
    });
    if (!(await this.read<boolean>(page, 'ready()'))) throw new Error(`${path} has no top bar in ${theme}`);
    page.setDefaultTimeout(5000);
    return page;
  }

  /** Saves settings the way another tab would, so the open page follows them. */
  private async save(page: Page, patch: Record<string, unknown>): Promise<void> {
    await saveSettings(this.context, patch);
    await this.settle(page);
  }

  private async settle(page: Page): Promise<void> {
    await page.waitForTimeout(350);
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  }

  private async resize(page: Page, width: number): Promise<void> {
    await page.setViewportSize({ width, height: HEIGHT });
    await this.settle(page);
  }

  /** The colours of the window at the given points. */
  private async pixels(page: Page, points: readonly (readonly [x: number, y: number])[]): Promise<Rgb[]> {
    const image = PNG.sync.read(await page.screenshot());
    return points.map(([x, y]) => {
      const at = (Math.round(y) * image.width + Math.round(x)) * 4;
      return [image.data[at] ?? 0, image.data[at + 1] ?? 0, image.data[at + 2] ?? 0];
    });
  }

  async run(theme: string): Promise<void> {
    const themeName = theme.replace('overclock-', '');
    const page = await this.open('/problemset', theme);
    const defaults = {
      theme,
      ratingDisplay: 'shown',
      practicePage: true,
      navTabs: { order: [], hidden: [] },
      topBar: {
        style: this.style.id,
        sticky: 'always',
        accent: 'theme',
        rating: true,
        light: this.light,
        homeMark: this.homeMark,
      },
    };
    this.where = themeName;
    await this.save(page, { ...defaults, topBar: { ...defaults.topBar, labels: 'text' } });
    this.expect(
      (await this.read<string>(page, 'style()')) === this.style.id,
      `the page does not draw ${this.style.id}`,
    );
    if (await this.read<boolean>(page, 'vertical()')) throw new Error('the gate is for a bar that lies on its side');

    for (const labels of this.style.refuses?.labels ? (['text'] as const) : LABELS) {
      await this.save(page, { topBar: { labels } });
      // From wide to narrow and back up, so the mark is also checked after the row lost and got back its tabs.
      for (const width of [...this.widths, this.widths[0] ?? 1440]) {
        this.where = `${themeName} ${String(width)} ${labels}`;
        await page.mouse.move(2, HEIGHT - 2);
        await this.resize(page, width);
        await this.checkGeometry(page);
        await this.checkCurrentTab(page);
      }
      for (const width of [this.widths[0] ?? 1440, 390]) {
        this.where = `${themeName} ${String(width)} ${labels}`;
        await this.resize(page, width);
        await this.part('the hover fields', () => this.checkFields(page));
        await this.part('the focus rings', () => this.checkRings(page));
      }
    }

    // The mark must follow its tab when the labels change width without a resize.
    this.where = `${themeName} 1440 labels changed`;
    await this.resize(page, 1440);
    for (const labels of LABELS) {
      await this.save(page, { topBar: { labels } });
      this.expectNone((await this.read<{ fails: string[] }>(page, 'marker()')).fails, 1);
    }
    await this.save(page, { topBar: { labels: 'text' } });
    this.expect(
      (await this.read<number>(page, 'height()')) === this.style.height,
      `the bar is ${String(await this.read<number>(page, 'height()'))} px high, its row in BAR_STYLES says ${String(this.style.height)}`,
    );

    for (const width of [1440, 390]) {
      this.where = `${themeName} ${String(width)}`;
      await this.resize(page, width);
      await this.part('the layers', () => this.checkLayers(page));
    }
    this.where = themeName;
    await this.resize(page, 1440);
    await this.part('the rating', () => this.checkRating(page));
    for (const width of [1440, 360]) {
      this.where = `${themeName} ${String(width)} picker`;
      await this.resize(page, width);
      await this.part('the picker', () => this.checkPicker(page, width));
    }
    await page.close();

    await this.part('a page inside More', () => this.checkCurrentInMore(theme, themeName));
    this.where = `${themeName} press`;
    await this.part('a press on a tab', async () => {
      const { checks, fails } = await checkBarPress(this.context);
      this.expectNone(fails, checks);
    });
    await this.part('a page of posts', () => this.checkPostPages(theme, themeName));
    await this.part('a scrolled page', () => this.checkScrolled(theme, themeName));
    await this.part('a list of the page', () => this.checkPagePopovers(theme, themeName));
    await this.part('the palette switched off', () => this.checkWithoutPalette(theme, themeName));
    await this.part('the picture', () => this.checkPicture(theme, themeName));
    await this.part('a guest', () => this.checkGuest(theme, themeName));
  }

  /** `hasTab` is false on a page that belongs to no tab, such as a post: the bar then draws no mark. */
  private async checkGeometry(page: Page, hasTab = true): Promise<void> {
    const minHit = this.style.group === 'compact' ? 24 : 32;
    const { fails, tabs } = await this.read<{ fails: string[]; tabs: string[] }>(
      page,
      `geometry(${JSON.stringify({ minHit })})`,
    );
    this.expectNone(fails, (await this.read<number>(page, 'count()')) * 5);
    this.expect(tabs.length > 0, 'no tab is shown');
    const { fails: markFails, tab } = await this.read<{ fails: string[]; tab: string | null }>(page, 'marker()');
    if (hasTab) this.expectNone(markFails, 2);
    else this.expect(tab === null, `the tab ${String(tab)} is marked on a page that belongs to none`);
  }

  private async checkCurrentTab(page: Page): Promise<void> {
    interface Current {
      readonly name: string;
      readonly box: { left: number; right: number; top: number; bottom: number };
      readonly isRaised: boolean;
      readonly color: string;
      readonly weight: number;
      readonly otherWeight: number;
      readonly line: { height: number; color: string };
      readonly hasText: boolean;
      readonly other: { x: number; y: number } | null;
    }
    const current = await this.read<Current | null>(page, 'currentTab()');
    if (!current) return;
    if (current.other) {
      await page.mouse.move(current.other.x, current.other.y);
      await page.waitForTimeout(250);
    }
    const { left, right, top, bottom } = current.box;
    const x = (left + right) / 2;
    // The colour of the mark's shape near its top and its bottom, clear of the label, and the bar's own there.
    const rows = [top + 3, bottom - 4];
    const bar = await this.read<{ left: number; free: [number, number] }>(page, 'barBox()');
    // Without free room the bar shows its own colour in its left padding, at half its height: the rows of the mark cross
    // the round corner there.
    const isFree = bar.free[1] - bar.free[0] > 8;
    const plain = isFree ? (bar.free[0] + bar.free[1]) / 2 : bar.left + 6;
    const colors = await this.pixels(page, [
      ...rows.map((y) => [x, y] as const),
      ...rows.map((y) => [plain, isFree ? y : (top + bottom) / 2] as const),
    ]);
    await page.mouse.move(2, HEIGHT - 2);
    const pageColor = await this.read<Rgb>(page, 'page()');
    const color = await this.read<Rgb>(page, `rgb(${JSON.stringify(current.color)})`);
    const line = await this.read<Rgb>(page, `rgb(${JSON.stringify(current.line.color)})`);
    const marks = colors.slice(0, 2);
    const bodies = colors.slice(2);
    // A person cannot tell colours apart that differ by fewer than 8 of 255. A mark that falls off to one side has the
    // bar's colour there, so it still reads as light on the bar.
    const isHole = marks.every(
      (mark, index) => distance(mark, bodies[index] ?? mark) > 8 && distance(mark, pageColor) < 8,
    );
    const isPage = marks.some(
      (mark, index) => distance(mark, bodies[index] ?? mark) > 1 && distance(mark, pageColor) < 2,
    );
    this.expect(
      current.isRaised || !(isHole || isPage),
      `the mark of ${current.name} is rgb(${marks.map((mark) => mark.join(', ')).join(') and rgb(')}), the page rgb(${pageColor.join(', ')}), so it reads as a hole in the bar`,
    );
    marks.forEach((mark) => {
      const ratio = contrast(color, mark);
      this.expect(ratio >= 4.5, `the label of ${current.name} has ${ratio.toFixed(2)}:1 on its mark (at least 4.5)`);
    });
    const strongest = Math.max(
      ...marks.map((mark, index) => contrast(mark, bodies[index] ?? mark)),
      current.line.height > 0 ? contrast(line, bodies[1] ?? line) : 1,
    );
    const isBolder = current.hasText && current.weight > current.otherWeight;
    const least = isBolder ? 1.03 : current.hasText ? 3 : 1.03;
    this.expect(
      strongest >= least,
      `the mark of ${current.name} has ${strongest.toFixed(2)}:1 against the bar (at least ${String(least)})`,
    );
  }

  private async checkFields(page: Page): Promise<void> {
    interface Field {
      readonly name: string;
      readonly kind: 'home' | 'tab' | 'tool';
      readonly current: boolean;
      readonly isField: boolean;
      readonly x: number;
      readonly y: number;
      readonly fill: string;
      readonly lit: boolean;
      readonly height: number;
      readonly radius: string;
    }
    const count = await this.read<number>(page, 'count()');
    const fields: Field[] = [];
    for (let index = 0; index < count; index++) {
      const rest = await this.read<Field>(page, `field(${String(index)})`);
      if (rest.kind === 'home') continue;
      await page.mouse.move(rest.x, rest.y);
      await page.waitForTimeout(260);
      fields.push(await this.read<Field>(page, `field(${String(index)})`));
    }
    await page.mouse.move(2, HEIGHT - 2);
    this.expectSame(
      'the height',
      fields.map(({ name, height }) => [name, height] as const),
    );
    this.expectSame(
      'the corner radius',
      fields.map(({ name, radius }) => [name, radius] as const),
    );
    // The mark carries the current tab, and a search field has a fill of its own at rest.
    const filled = fields.filter(({ current, isField }) => !current && !isField);
    // A style with a light for the current tab answers the pointer on a tab with a small light, in place of the fill.
    const isLit = await this.read<boolean>(page, 'hasPointerLight()');
    for (const { name, kind, lit, fill } of filled) {
      if (!isLit || kind !== 'tab') continue;
      this.expect(lit, `${name} shows no light under the pointer`);
      this.expect(fill === 'rgba(0, 0, 0, 0)', `${name} has a hover fill (${fill}) beside the light under the pointer`);
    }
    this.expectSame(
      'the hover fill',
      filled.filter(({ kind }) => !isLit || kind !== 'tab').map(({ name, fill }) => [name, fill] as const),
    );
  }

  private async checkRings(page: Page): Promise<void> {
    interface Ring {
      readonly name: string;
      readonly focused: boolean;
      readonly ring: string;
      readonly offset: string;
    }
    await page.keyboard.press('Tab');
    const count = await this.read<number>(page, 'count()');
    const rings: Ring[] = [];
    for (let index = 0; index < count; index++) rings.push(await this.read<Ring>(page, `ring(${String(index)})`));
    for (const { name, focused, ring } of rings) {
      this.expect(focused, `${name} cannot take the keyboard focus`);
      this.expect(!ring.startsWith('none'), `${name} shows no ring with the keyboard focus (${ring})`);
    }
    this.expectSame(
      'the focus ring',
      rings.map(({ name, ring }) => [name, ring] as const),
    );
    this.expectSame(
      'the offset of the focus ring',
      rings.map(({ name, offset }) => [name, offset] as const),
    );
    await page.evaluate('document.activeElement?.blur()');
  }

  private async openLayer(page: Page, name: LayerName): Promise<string> {
    const trigger = name === 'the tab editor' ? TRIGGERS.More : TRIGGERS[name];
    await page.locator(trigger).click();
    await page.waitForTimeout(300);
    if (name === 'the tab editor') {
      await page.locator('.oc-bar .oc-barmenu:popover-open >> text=Customize tabs').click();
      await page.waitForTimeout(500);
    }
    return trigger;
  }

  private async checkLayers(page: Page): Promise<void> {
    interface Layer {
      readonly count: number;
      readonly gap: number;
      readonly inWindow: boolean;
      readonly right: number;
      readonly bottom: number;
      readonly radius: string;
      readonly padding: string;
      readonly shadow: string;
      readonly fill: string;
      readonly rowHeight: number | null;
      readonly rowRadius: string | null;
      readonly native: string[];
    }
    const layers: (readonly [LayerName, Layer])[] = [];
    for (const name of ['More', 'the account menu', 'the bell panel', 'the tab editor'] as const) {
      const trigger = await this.openLayer(page, name);
      const layer = await this.read<Layer>(page, 'layer()');
      this.expect(layer.count === 1, `${name}: ${String(layer.count)} layers are open, not one`);
      if (layer.count === 1) {
        layers.push([name, layer]);
        this.expect(
          layer.inWindow,
          `${name} reaches to ${String(layer.right)}, ${String(layer.bottom)}, outside the window`,
        );
        this.expectNone(
          layer.native.map((problem) => `${name}: the link ${problem}, the site's own look`),
          1,
        );
        await page.keyboard.press(name === 'the tab editor' || name === 'the bell panel' ? 'Tab' : 'ArrowDown');
        const row = await this.read<{ name: string; ring: string; offset: string }>(page, 'rowRing()');
        this.expect(!row.ring.startsWith('none'), `${name}: the row ${row.name} shows no ring with the keyboard focus`);
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(350);
      const left = await this.read<number>(page, 'openCount()');
      this.expect(left === 0, `Escape does not close ${name}`);
      const isBack = await this.read<boolean>(page, `focusIsOn(${JSON.stringify(trigger)})`);
      this.expect(isBack, `after Escape in ${name} the focus is on ${await this.read<string>(page, 'focused()')}`);
    }
    for (const fact of ['gap', 'radius', 'padding', 'shadow', 'fill', 'rowHeight', 'rowRadius'] as const) {
      this.expectSame(
        { rowHeight: 'the row height', rowRadius: 'the row radius', gap: 'the gap to the bar' }[fact as string] ??
          `the ${fact}`,
        layers.map(([name, layer]) => [name, layer[fact]] as const),
      );
    }
    const gap = layers[0]?.[1].gap ?? 0;
    this.expect(gap >= 4 && gap <= 10, `the layers open ${String(gap)} px under the bar (4 to 10)`);

    // One at a time: each opens while another is open. The pointer goes through an open layer to its trigger.
    const names = Object.keys(TRIGGERS) as (keyof typeof TRIGGERS)[];
    for (const [index, name] of names.entries()) {
      const before = names[(index + 1) % names.length] ?? name;
      await page.locator(TRIGGERS[before]).click();
      await page.waitForTimeout(250);
      await page.locator(TRIGGERS[name]).click();
      await page.waitForTimeout(350);
      const open = await this.read<number>(page, 'openCount()');
      this.expect(open === 1, `with ${before} open, a click for ${name} leaves ${String(open)} layers open`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
  }

  private async checkRating(page: Page): Promise<void> {
    interface Account {
      readonly button: string;
      readonly menu: string;
      readonly rank: string;
      readonly rating: string;
    }
    const readMode = async (patch: Record<string, unknown>): Promise<Account> => {
      await this.save(page, patch);
      await page.locator(TRIGGERS['the account menu']).click();
      await page.waitForTimeout(300);
      const account = await this.read<Account>(page, 'accountText()');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      return account;
    };
    const shown = await readMode({ ratingDisplay: 'shown' });
    const number = shown.rating;
    this.expect(/^\d+$/.test(number), `with ratings Shown the bar shows "${number}" for the rating`);
    if (!number) return;
    const ranks = /newbie|pupil|specialist|expert|master/i;
    const off = await readMode({ topBar: { rating: false } });
    this.expect(!off.button.includes(number), `without Rating in the bar the account button says ${off.button}`);
    const color = await readMode({ ratingDisplay: 'color', topBar: { rating: true } });
    this.expect(!(color.button + color.menu).includes(number), `with ratings Colour the account says ${number}`);
    this.expect(color.rank !== '', 'with ratings Colour the picture has no rank colour');
    const hidden = await readMode({ ratingDisplay: 'hidden' });
    this.expect(!(hidden.button + hidden.menu).includes(number), `with ratings Hidden the account says ${number}`);
    this.expect(!ranks.test(hidden.button + hidden.menu), `with ratings Hidden the account says ${hidden.button}`);
    this.expect(hidden.rank === '', `with ratings Hidden the picture has the rank colour ${hidden.rank}`);
    await this.save(page, { ratingDisplay: 'shown' });
  }

  private async checkPicker(page: Page, width: number): Promise<void> {
    interface Parts {
      readonly home: string[];
      readonly tools: string[];
    }
    interface Card {
      readonly panelTop: number;
      readonly barBottom: number;
      readonly columns: number;
      readonly note: string;
      readonly preview: Parts;
      readonly fill: [string, string];
      readonly markOff: number | null;
      readonly cut: boolean;
      readonly height: number;
    }
    await this.resize(page, 1440);
    const real = await this.read<Parts>(page, 'barParts()');
    await this.resize(page, width);
    await page.locator('.oc-tools > .oc-bar__icon-button').click();
    await page.waitForTimeout(900);
    await page.locator('.oc-settings-panel .oc-sheet__actions >> text=Top bar').click();
    await page.waitForTimeout(300);
    const card = await this.read<Card | null>(page, `picker(${JSON.stringify(this.style.id)})`);
    if ((BAR_STYLES as readonly unknown[]).length < 2)
      this.expect(!card, 'the picker is there, but there is only one style to pick');
    else if (card) {
      const columns = width === 1440 ? 2 : 1;
      this.expect(card.panelTop >= card.barBottom, `the panel starts at ${String(card.panelTop)}, over the bar`);
      this.expect(
        card.columns === columns,
        `the cards stand in ${String(card.columns)} columns, not ${String(columns)}`,
      );
      for (const part of ['home', 'tools'] as const) {
        const [seen, wanted] = [card.preview[part].join(' '), real[part].join(' ')];
        this.expect(seen === wanted, `the card shows ${seen || 'nothing'} where the bar shows ${wanted || 'nothing'}`);
      }
      this.expect(card.fill[0] === card.fill[1], `the card's bar is ${card.fill[0]}, the real one ${card.fill[1]}`);
      this.expect((card.markOff ?? 99) <= 0.5, `the card's mark is ${String(card.markOff)} px off its tab`);
      this.expect(!card.cut, 'the card cuts its bar');
      this.expect(card.height === this.style.height, `the card's bar is ${String(card.height)} px high`);
      this.expect(card.note.includes(`${String(this.style.height)} px tall`), `the card says "${card.note}"`);
    } else this.expect(false, 'the picker has no card for the style');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }

  /** `/top` is a page whose tab the default layout keeps in More, and whose posts stand in a narrow frame at every width. */
  private async checkCurrentInMore(theme: string, themeName: string): Promise<void> {
    const page = await this.open('/top', theme);
    for (const width of this.widths) {
      this.where = `${themeName} ${String(width)} /top`;
      await this.resize(page, width);
      const { fails, tab, inMore } = await this.read<{ fails: string[]; tab: string | null; inMore?: boolean }>(
        page,
        'marker()',
      );
      this.expectNone(fails, 1);
      this.expect(inMore === true && tab === 'Top', `More does not carry the current tab Top but ${String(tab)}`);
      await this.checkGeometry(page);
    }
    await page.close();
  }

  /** The other pages whose posts get a frame narrower than the site's column, in a window under 1000 px. */
  private async checkPostPages(theme: string, themeName: string): Promise<void> {
    for (const target of selectLabPages(['blog-entry', 'blog-tutorial', 'blog'])) {
      const page = await this.open(resolvePagePath(target, readFixtureIndex().vars), theme);
      for (const width of this.widths) {
        this.where = `${themeName} ${String(width)} ${target.id}`;
        await this.resize(page, width);
        await this.checkGeometry(page, false);
      }
      await page.close();
    }
  }

  private async checkScrolled(theme: string, themeName: string): Promise<void> {
    const page = await this.open('/contest/2294/standings', theme);
    for (const width of this.widths) {
      this.where = `${themeName} ${String(width)} scrolled standings`;
      await this.resize(page, width);
      await page.mouse.move(width / 2, 600);
      const plain = await this.read<Rgb>(page, 'page()');
      let above = 0;
      let through = 1;
      for (const step of [417, 11, 13]) {
        await page.mouse.wheel(0, step);
        await page.waitForTimeout(250);
        const box = await this.read<{ top: number; bottom: number; free: [number, number] }>(page, 'barBox()');
        if (box.bottom < 0) break;
        const xs = Array.from({ length: Math.floor(width / 3) }, (_, index) => index * 3);
        // The last row above the bar holds the edge line that the bar draws outside its box.
        const strip = Array.from({ length: Math.max(0, Math.floor(box.top) - 2) }, (_, y) => y);
        const shadow =
          strip.length > 0
            ? await this.pixels(
                page,
                strip.flatMap((y) => xs.map((x) => [x, y] as const)),
              )
            : [];
        above = Math.max(above, ...shadow.map((color) => distance(color, plain)));
        const free = xs.filter((x) => x > box.free[0] + 4 && x < box.free[1] - 4);
        const rows = [0.3, 0.5, 0.7].map((part) => box.top + (box.bottom - box.top) * part);
        const inside =
          free.length > 0
            ? await this.pixels(
                page,
                rows.flatMap((y) => free.map((x) => [x, y] as const)),
              )
            : [];
        if (inside.length > 0) {
          const lights = inside.toSorted((a, b) => luminance(a) - luminance(b));
          through = Math.max(through, contrast(lights[0] ?? plain, lights.at(-1) ?? plain));
        }
      }
      // The shadow of the bar tints the strip by a few steps; text of the page differs by a hundred.
      this.expect(
        above <= 12,
        `the page shows above the bar: ${String(above)} of 255 off the page colour (at most 12)`,
      );
      this.expect(through <= 1.25, `the page shows through the bar at ${through.toFixed(2)}:1 (at most 1.25)`);
    }
    await page.close();
  }

  /** Without the command palette the bar has no Jump to and closes the gap; it is back, and works, once it is on. */
  private async checkWithoutPalette(theme: string, themeName: string): Promise<void> {
    const settingsPage = await this.open('/problemset', theme);
    await this.save(settingsPage, { palette: false });
    await settingsPage.close();
    const page = await this.open('/problemset', theme);
    const jump = page.locator('header.oc-bar .oc-tools > .oc-jump');
    try {
      for (const width of this.widths) {
        this.where = `${themeName} ${String(width)} palette off`;
        await this.resize(page, width);
        this.expect(!(await jump.isVisible()), 'Jump to shows although the command palette is off');
        await this.checkGeometry(page);
      }
    } finally {
      await this.save(page, { palette: true });
    }
    for (const width of this.widths) {
      this.where = `${themeName} ${String(width)} palette on again`;
      await this.resize(page, width);
      this.expect(await jump.isVisible(), 'Jump to stays away after the command palette was switched on');
      await this.checkGeometry(page);
    }
    await jump.click();
    await this.settle(page);
    this.expect(await page.locator('dialog.oc-palette[open]').isVisible(), 'a click on Jump to opens nothing');
    await page.close();
  }

  /** An open list or panel of the page lies over the bar where the two meet, so its first row can be read and used. */
  private async checkPagePopovers(theme: string, themeName: string): Promise<void> {
    for (const { name, path, trigger, layer } of [
      {
        name: 'the language list',
        path: '/problemset/problem/4/A',
        trigger: '.oc-lang-trigger',
        layer: '.oc-lang-pop',
      },
      {
        name: 'the tag filter',
        path: '/problemset',
        trigger: '.oc-filter-bar__trigger',
        layer: '.oc-filter-bar__panel',
      },
    ]) {
      const page = await this.open(path, theme);
      for (const width of this.widths) {
        this.where = `${themeName} ${String(width)} ${name}`;
        // In a low window the list opens upwards and reaches the bar.
        await page.setViewportSize({ width, height: 560 });
        await this.settle(page);
        const button = page.locator(trigger).filter({ visible: true }).first();
        await button.evaluate((node) => {
          // A page that ends just under the list could not bring it to the bar.
          document.body.style.setProperty('padding-bottom', '600px', 'important');
          scrollBy(0, node.getBoundingClientRect().top - 440);
        });
        await this.settle(page);
        await button.click();
        await this.settle(page);
        const probe = `popoverOnBar(${JSON.stringify(layer)})`;
        const { top } = await this.read<{ top: number }>(page, probe);
        await page.evaluate(`scrollBy(0, ${String(top - 10)})`);
        await this.settle(page);
        const { points, covered, by } = await this.read<{ points: number; covered: number; by: string }>(page, probe);
        this.expect(points > 0, `${name} did not open or never reached the bar, so nothing was checked`);
        this.expect(covered === 0, `${by} covers ${name} at ${String(covered)} of ${String(points)} points`);
        await page.keyboard.press('Escape');
      }
      await page.close();
    }
  }

  /** The picture of the user: a request that fails leaves the initial, and one that is not square stays in its ring. */
  private async checkPicture(theme: string, themeName: string): Promise<void> {
    const isPicture = (url: URL): boolean => url.pathname.includes('/avatar') || url.hostname.startsWith('userpic');
    const read = async (): Promise<{ initial: string; image: boolean }> => {
      const page = await this.open('/problemset', theme);
      await page.waitForTimeout(500);
      const account = await this.read<{ initial: string; image: boolean }>(page, 'accountText()');
      await page.close();
      return account;
    };
    this.where = `${themeName} picture fails`;
    await this.context.route(isPicture, (route) => route.abort());
    const failed = await read();
    this.expect(
      !failed.image && /^\p{L}$/u.test(failed.initial),
      `the account shows "${failed.initial}", not the initial`,
    );
    await this.context.unroute(isPicture);

    const page = await this.open('/problemset', theme);
    for (const width of this.widths) {
      this.where = `${themeName} ${String(width)} picture that is not square`;
      await this.resize(page, width);
      this.expectNone(await this.read<string[]>(page, 'accountPictures()'), 1);
    }
    await page.close();
  }

  /** The lab has no saved page of a guest, so the links to the profile and Log out become Enter and Register. */
  private async checkGuest(theme: string, themeName: string): Promise<void> {
    const isPage = (url: URL): boolean => url.pathname === '/problemset';
    // Every request for the page: from the second visit on, a service worker of the site fetches it.
    await this.context.route(isPage, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /(<div class="lang-chooser">\s*<div[^>]*>[\s\S]*?<\/div>\s*)<div[^>]*>[\s\S]*?<\/div>/,
        '$1<div><a href="/enter?back=%2F">Enter</a> | <a href="/register">Register</a></div>',
      );
      return route.fulfill({ response, body });
    });
    const page = await this.open('/problemset', theme);
    for (const width of this.widths) {
      this.where = `${themeName} ${String(width)} guest`;
      await this.resize(page, width);
      await this.checkGeometry(page);
      const guest = await this.read<{ links: string[]; language: number }>(page, 'guest()');
      this.expect(guest.links.join() === 'Enter,Register', `the bar has the links ${guest.links.join() || 'none'}`);
      this.expect(guest.language === 0, 'the bar has a language control');
    }
    await page.locator(TRIGGERS.More).click();
    await page.waitForTimeout(300);
    const { languageInMore } = await this.read<{ languageInMore: boolean }>(page, 'guest()');
    this.expect(languageInMore, 'More has no language choice');
    await page.close();
    await this.context.unroute(isPage);
  }
}

export interface PressReport extends PressCheck {
  readonly ok: boolean;
  readonly delay: number;
}

/** Only the presses of the gate, with the milliseconds, for pages that answer after each of `delays`. */
export async function measureBarPress(
  build: string,
  style: string,
  theme: string,
  delays: readonly number[],
  light: string,
): Promise<PressReport[]> {
  await ensureMirror();
  const lab = await launchLab({
    build,
    viewport: { width: 1440, height: HEIGHT },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    const { page } = await openLabPage(lab.context, '/problemset', theme);
    const topBar = { style, sticky: 'always', accent: 'theme', rating: true, labels: 'text', light };
    await saveSettings(lab.context, { theme, practicePage: true, topBar });
    await page.waitForTimeout(500);
    await page.close();
    const reports: PressReport[] = [];
    for (const [index, delay] of delays.entries()) {
      const press = await checkBarPress(lab.context, { delay, cases: index === 0 ? 'all' : 'tabs' });
      reports.push({ ok: press.fails.length === 0, delay, ...press });
    }
    return reports;
  } finally {
    await lab.close();
  }
}

/**
 * The gate every top bar style passes before it is offered: it opens the lab build with the style, uses the bar the
 * way a person does, at every width, in Dark and Light and with every Labels option, and lists what is off.
 */
export async function checkBarStyle({
  build,
  style: id,
  themes = THEMES,
  widths = WIDTHS,
  light = DEFAULT_TOP_BAR.light,
  mark = DEFAULT_TOP_BAR.homeMark,
}: StyleGateOptions): Promise<StyleGateReport> {
  const style = (BAR_STYLES as readonly BarStyle[]).find((row) => row.id === id);
  if (!style) throw new Error(`no style ${id} in BAR_STYLES: ${BAR_STYLES.map((row) => row.id).join(', ')}`);
  await ensureMirror();
  const lab = await launchLab({
    build,
    viewport: { width: widths[0] ?? 1440, height: HEIGHT },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    const gate = new StyleGate(lab.context, style, widths, light, mark);
    for (const theme of themes) await gate.run(theme);
    return { ok: gate.fails.length === 0, style: id, checks: gate.checks, fails: gate.fails };
  } finally {
    await lab.close();
  }
}
