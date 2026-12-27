/**
 * Checks the writing fields of forms that are not a comment (D274): the rich text editor of the site (jWYSIWYG), its
 * Markdown editor (markItUp) and the label column forms. The lab has no saved page of a new blog entry, so the check
 * builds such a form on a blog page with the site's own scripts. Nothing is ever sent.
 *
 * Work (once): the HTML after the same keys equals the one of the bare site, undo works, Tab leaves the text, the source
 * can be written and comes back, Esc closes the link fields and nothing else.
 * Looks (every theme): the text in the frame reaches 4.5:1 on what lies behind it, both editors and their tools stay
 * inside the window at 390 and 1440 px, tools are drawn and 32 px high, and the fields stand under their labels at 390 px.
 *
 * pnpm exec tsx tools/lab/checks/writing-fields.mts <lab build> [--themes a,b]
 */
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes?.split(',') ?? PALETTE_THEMES.map(({ id }) => id);
const PATH = '/blog/entry/159570';
const TABS = 3;

const faults: string[] = [];
let judged = 0;
function rule(holds: boolean, words: string): void {
  judged += 1;
  if (!holds) faults.push(words);
}

/** A form as the site writes its label column forms, with both editors started by the calls of the site's pages. */
function buildForm(): void {
  const { $, completeSettings } = window as unknown as {
    $: (query: string) => {
      html: (words: string) => void;
      wysiwyg: (settings: unknown) => void;
      markItUp: (settings: unknown) => void;
    };
    completeSettings: unknown;
  };
  const row = (label: string, field: string): string =>
    `<tr><td class="field-name">${label}</td><td>${field}</td></tr>`;
  $('#pageContent').html(
    `<form class="lab-form"><table class="table-form">${row('Title', '<input name="title" type="text" style="width:45em">')}
     ${row('Rich', '<textarea name="rich" class="wysiwyg" rows="20" style="width:99%"><p>First <a href="/x">link</a></p></textarea>')}
     ${row('Markdown', '<textarea name="markdown" rows="20" style="width:99%">words</textarea>')}</table>
     <input type="submit" value="Save"></form>`,
  );
  $('.lab-form textarea.wysiwyg').wysiwyg({ controls: { html: { visible: true } } });
  $('.lab-form textarea[name=markdown]').markItUp(completeSettings);
}

async function open(context: BrowserContext, theme: string | null, width: number): Promise<Page> {
  let page: Page;
  const prepare = async (tab: Page): Promise<void> => {
    await tab.setViewportSize({ width, height: 900 });
    // tsx wraps named functions in a helper that a page does not have.
    await tab.addInitScript('globalThis.__name ??= (work) => work');
    await tab.route(/\/data\//, (route) => route.fulfill({ json: {} }));
  };
  if (theme) ({ page } = await openLabPage(context, PATH, theme, prepare));
  else {
    page = await context.newPage();
    await prepare(page);
    await page.goto(`http://127.0.0.1:8787${PATH}`, { waitUntil: 'load' });
  }
  await page.evaluate(buildForm);
  await page.frameLocator('.lab-form iframe').locator('body.wysiwyg').waitFor();
  if (theme)
    await page
      .locator('.lab-form .oc-rich-editor__tools')
      .waitFor({ timeout: 10_000 })
      .catch(() => undefined);
  await page.waitForTimeout(500);
  return page;
}

/** Writes with the keyboard, and gives the HTML that the form would send. */
async function writeAndRead(page: Page): Promise<string> {
  const body = page.frameLocator('.lab-form iframe').locator('body');
  await body.click();
  // Home and End mean the whole text on a Mac, so the arrows move the caret.
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Typed words');
  for (let at = 0; at < 'words'.length; at += 1) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+B');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.type('second line');
  await page.keyboard.press('Backspace');
  return page.evaluate(() => {
    return document.querySelector<HTMLIFrameElement>('.lab-form iframe')?.contentDocument?.body.innerHTML ?? '';
  });
}

async function work(context: BrowserContext): Promise<void> {
  const site = await writeAndRead(await open(context, null, 1440));
  const page = await open(context, 'overclock-dark', 1440);
  const ours = await writeAndRead(page);
  rule(/Typed.*words/.test(site) && site.includes('second lin'), `the bare site holds "${site}"`);
  rule(ours === site, `the text differs: ours ${ours}, the site ${site}`);

  const body = page.frameLocator('.lab-form iframe').locator('body');
  const readHtml = (): Promise<string> => body.evaluate((node) => node.innerHTML);
  const before = await readHtml();
  await body.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('x');
  await page.keyboard.press('ControlOrMeta+Z');
  rule((await readHtml()) === before, `after undo the text is ${await readHtml()}`);

  await page.keyboard.press('ControlOrMeta+K');
  const panel = page.locator('.lab-form .oc-rich-editor__panel');
  rule(await panel.isVisible(), 'Ctrl K opens no link fields');
  await page.keyboard.press('Escape');
  rule(!(await panel.isVisible()), 'Esc leaves the link fields open');

  await page.locator('.lab-form [aria-label="More tools"]').click();
  const source = page.locator('.lab-form [data-tool=html]');
  await source.click();
  const field = page.locator('.lab-form textarea[name=rich]');
  rule(await field.isVisible(), 'the source does not show');
  await field.fill('<p>From the source</p>');
  await source.click();
  rule((await readHtml()).includes('From the source'), `after the source the text is ${await readHtml()}`);

  await body.click();
  await page.keyboard.press('Tab');
  const stands = (): Promise<string> =>
    page.evaluate(() => {
      const node = document.activeElement;
      return node?.closest('.markItUp') ? 'the next field' : (node?.className ?? '');
    });
  rule((await stands()) === 'the next field', `Tab goes from the text to "${await stands()}"`);
  await body.click();
  await page.keyboard.press('Shift+Tab');
  rule((await stands()).includes('oc-rich-editor__tool'), `Shift Tab goes from the text to "${await stands()}"`);
}

/** The fields of the settings pages have an order of their own, which a rule for all forms can break. */
async function settings(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 900 });
  const url = new URL('http://127.0.0.1:8787/settings/general');
  url.searchParams.set('oc-theme', 'overclock-dark');
  await page.goto(url.href, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const width = await page.locator('#settings-form input[name=email]').evaluate((node) => node.clientWidth);
  rule(width >= 320, `the e-mail field of the settings is ${width} px wide at 390 px`);
}

interface Looks {
  readonly contrast: number;
  readonly outside: string[];
  readonly smallTools: string[];
  readonly bareTools: string[];
  readonly beside: string[];
}
const readLooks = (page: Page): Promise<Looks> =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    if (!pen) throw new Error('No canvas');
    /** The colour on the screen: every layer from the root down to `node`. */
    const colour = (layers: readonly string[]): number[] => {
      pen.fillStyle = '#fff';
      for (const layer of ['#fff', ...layers]) {
        pen.fillStyle = layer;
        pen.fillRect(0, 0, 1, 1);
      }
      return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const light = (rgb: readonly number[]): number =>
      rgb
        .map((part) => part / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
        .reduce((sum, part, at) => sum + part * (([0.2126, 0.7152, 0.0722] as const)[at] ?? 0), 0);
    const layersOf = (node: Element | null): string[] => {
      const layers: string[] = [];
      for (let box = node; box; box = box.parentElement) layers.unshift(getComputedStyle(box).backgroundColor);
      return layers;
    };
    const frame = document.querySelector<HTMLIFrameElement>('.lab-form iframe');
    const inner = frame?.contentDocument?.body;
    if (!frame || !inner) throw new Error('No frame');
    const back = [...layersOf(frame), ...layersOf(inner)];
    const [a = 0, b = 0] = [light(colour(back)), light(colour([...back, getComputedStyle(inner).color]))].sort(
      (one, two) => two - one,
    );
    const name = (node: Element): string =>
      node.getAttribute('aria-label') ?? node.getAttribute('title') ?? node.getAttribute('name') ?? node.tagName;
    const seen = (query: string): Element[] =>
      [...document.querySelectorAll(query)].filter((node) => node.checkVisibility());
    const tools = seen('.lab-form .oc-rich-editor__tool, .lab-form .markItUpHeader > ul > li > a');
    return {
      contrast: (a + 0.05) / (b + 0.05),
      outside: [...seen('.lab-form input, .lab-form textarea, .lab-form iframe'), ...tools]
        .filter((node) => {
          const { left, right } = node.getBoundingClientRect();
          return left < 0 || right > document.documentElement.clientWidth;
        })
        .map(name),
      smallTools: tools.filter((node) => node.getBoundingClientRect().height < 31.5).map(name),
      bareTools: tools
        .filter((node) => {
          const drawn = getComputedStyle(node, '::before');
          const has = node.children.length > 0 || node.classList.contains('oc-rich-editor__tool--words');
          return !has && drawn.maskImage === 'none' && !/\w/.test(drawn.content.replace('none', ''));
        })
        .map(name),
      beside: seen('.lab-form td.field-name')
        .filter((label) => {
          const field = label.nextElementSibling?.getBoundingClientRect();
          return !field || field.top < label.getBoundingClientRect().bottom - 1;
        })
        .map((label) => label.textContent),
    };
  });

async function looks(context: BrowserContext, theme: string): Promise<void> {
  const page = await open(context, theme, 1440);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const { contrast, outside, smallTools, bareTools, beside } = await readLooks(page);
    const at = `${theme} at ${width} px`;
    rule(contrast >= 4.5, `${at}: the text in the frame has ${contrast.toFixed(2)}:1`);
    rule(outside.length === 0, `${at}: outside the window: ${outside.join(', ')}`);
    rule(smallTools.length === 0, `${at}: tools under 32 px: ${smallTools.join(', ')}`);
    rule(bareTools.length === 0, `${at}: tools without a picture: ${bareTools.join(', ')}`);
    if (width === 390) rule(beside.length === 0, `${at}: labels beside their field: ${beside.join(', ')}`);
  }
  await page.close();
}

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
const attempt = async (name: string, run: () => Promise<void>): Promise<void> => {
  try {
    await run();
  } catch (error) {
    faults.push(`${name} did not finish: ${String(error).slice(0, 300)}`);
  }
};
await attempt('work', () => work(lab.context));
await attempt('settings', () => settings(lab.context));
const waiting = [...themes];
await Promise.all(
  Array.from({ length: TABS }, async () => {
    for (let theme = waiting.shift(); theme; theme = waiting.shift()) {
      const id = theme;
      await attempt(id, () => looks(lab.context, id));
    }
  }),
);
await lab.close();
console.log(`${themes.length} themes, ${judged} rules, ${faults.length} broken`);
for (const fault of faults) console.log(`- ${fault}`);
process.exitCode = faults.length ? 1 : 0;
