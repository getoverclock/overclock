/**
 * Checks the message window of Talks (D272) on `/usertalk?talk=<id>` with Codeforces' own form and scripts. Every
 * message in it is invented, and every POST is answered here and counted, so nothing is ever sent.
 *
 * Work (once, in Overclock Dark): the HTML of a message is the one of the bare site for every script of SCRIPTS, any
 * number of presses sends one message, Send works again after "Cancel" and after a failed request, Esc, the cross and a
 * click beside the window never drop a text unasked, whole messages stand in the history with the newest or the answered
 * one in view, Drafts opens the site's list, Tab stays inside, an error in the window gives the native form back, and so
 * does the remote flag. Classic shows the same pixels as the bare site.
 * Looks (every theme of `--themes`): each state at 1440, 1024 and 390 px and at 1280x586 stays inside the page, its text reaches 4.5:1,
 * inside the frame of the text too, nothing covers the text field, Send is in view and only the history scrolls.
 *
 * pnpm exec tsx tools/lab/checks/talk-window.mts <lab build> [--themes a,b | --themes none] [--no-work]
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { serveTalkPage, talkAddress, type TalkPageOptions } from '../talk-page.mts';

const THEME = 'overclock-dark';
const TABS = 5;
/** A phone, and a small laptop with the bars of the browser. */
const HEIGHTS: Readonly<Record<number, number>> = { 390: 844, 1280: 586 };
const WINDOW = '#facebox form[data-oc-talk-window]';
const NATIVE = '#facebox .send-talk-form form';
const SEND = `${NATIVE} input[type=submit]`;
const QUESTION = '.oc-talk-window__question';
const LABEL = `${NATIVE} .drafts-show-drafts`;
const LINK = 'https://example.com/a?b=1&c=2';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' }, 'no-work': { type: 'boolean' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes === 'none' ? [] : (options.themes?.split(',') ?? PALETTE_THEMES.map(({ id }) => id));
const LAUNCH = { build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false, userSettings: false };

type Step =
  { readonly type: string } | { readonly key: string } | { readonly tool: string } | { readonly html: string };
const type = (words: string): Step => ({ type: words });
const key = (name: string): Step => ({ key: name });
const tool = (name: string): Step => ({ tool: name });
/** `Home` moves no caret on a Mac. */
const back = (letters: number): Step[] => Array.from({ length: letters }, () => key('ArrowLeft'));

const ON_WORDS = [
  ...['bold', 'italic', 'strikeThrough', 'underline', 'subscript', 'superscript', 'h1', 'h2', 'h3'],
  ...['justifyCenter', 'justifyFull', 'justifyLeft', 'justifyRight', 'indent', 'insertOrderedList'],
  ...['insertUnorderedList', 'insertHorizontalRule', 'createLink', 'insertImage', 'insertTable'],
];
/** What a person can do in the field, as keys and buttons that both editors get. */
const SCRIPTS: Readonly<Record<string, readonly Step[]>> = {
  lines: [type('One <b> & "two"'), key('Enter'), type('Three  spaces'), key('Shift+Enter'), type('Four 😀 привет')],
  'joined lines': [
    ...[type('One'), key('Enter'), type('Two'), key('Enter'), type('Three')],
    ...[...back(5), key('Backspace'), ...back(3), key('Delete'), type('x')],
  ],
  'a joined list': [
    ...[type('Words'), key('Enter'), tool('insertUnorderedList'), type('a'), key('Enter'), type('b')],
    ...[...back(1), key('Backspace'), key('Backspace'), type('c')],
  ],
  'a heading joined to words': [
    ...[tool('h2'), type('Head'), key('Enter'), type('Words'), ...back(5), key('Backspace')],
  ],
  'a list and words after it': [
    ...[tool('insertOrderedList'), type('a'), key('Enter'), type('b'), key('Enter'), key('Enter'), type('after')],
  ],
  'bold while writing': [tool('bold'), type('bold'), tool('bold'), type(' plain '), tool('italic'), type('slanted')],
  'moved left again': [type('Words'), tool('indent'), tool('indent'), tool('outdent'), type(' end')],
  'cleared formatting': [
    ...[type('Words'), key('Shift+Home'), tool('bold'), tool('italic'), tool('removeFormat'), key('ArrowRight')],
  ],
  'Undo and Redo': [type('Words'), key('Shift+Home'), tool('bold'), tool('undo'), tool('redo'), tool('undo')],
  'a picture': [type('See '), tool('insertImage'), type(' end')],
  'a table': [type('See'), key('Enter'), tool('insertTable'), type('x')],
  'HTML and back': [type('Words'), tool('html'), { html: '<p>x <b>y</b> &lt;</p>' }, tool('html')],
  'HTML only': [tool('html'), { html: '<h2>x</h2><pre>a  b</pre>' }],
  ...Object.fromEntries(
    ON_WORDS.map((name) => [
      `${name} on words`,
      [type('Some words'), key('Shift+Home'), tool(name), key('ArrowRight')],
    ]),
  ),
};

interface Desk {
  readonly page: Page;
  /** The bodies of sent messages. */
  readonly sent: string[];
  /** The site's question before it sends, one per press that got through. */
  readonly asked: string[];
  readonly dialogs: string[];
  /** What the person answers and what the server says; a test changes them. */
  /** `hold` keeps back the answer to the question of the site; `accepts` delays, then fails the message itself, in ms. */
  readonly world: { confirms: boolean; answer: object | 'none'; hold: Promise<void> | null; accepts: number };
}

const faults: string[] = [];
let judged = 0;
function rule(holds: boolean, words: string): void {
  judged += 1;
  if (!holds) faults.push(words);
}
async function until(check: () => boolean | Promise<boolean>, limitMs = 8000): Promise<boolean> {
  for (const end = Date.now() + limitMs; Date.now() < end;) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  return false;
}

const DRAFTS: Readonly<Record<string, unknown>> = {
  getKey: { publicKey: 'lab', key: 'lab' },
  put: 'OK',
  get: ['<p>An <b>older</b> draft</p>'],
};

async function openTalk(
  context: BrowserContext,
  theme: string | null,
  talk: TalkPageOptions = { kind: 'reply' },
  width = 1440,
): Promise<Desk> {
  const sent: string[] = [];
  const asked: string[] = [];
  const dialogs: string[] = [];
  const world: Desk['world'] = { confirms: true, answer: { success: 'true' }, hold: null, accepts: 0 };
  const { page } = await openLabPage(context, talkAddress(talk), theme ?? '', async (tab) => {
    await tab.setViewportSize({ width, height: width < 760 ? 844 : 900 });
    tab.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      const words = /Count/.test(dialog.message()) ? '2' : LINK;
      void (world.confirms ? dialog.accept(dialog.type() === 'prompt' ? words : undefined) : dialog.dismiss());
    });
    await tab.route(
      (url) => url.pathname === '/usertalk',
      (route) => {
        const request = route.request();
        if (request.method() !== 'POST') return route.fallback();
        sent.push(new URLSearchParams(request.postData() ?? '').get('content') ?? 'no content');
        if (world.accepts) return new Promise((done) => setTimeout(done, world.accepts)).then(() => route.abort());
        return route.fulfill({ contentType: 'text/html', body: '<title>Sent</title>Sent' });
      },
    );
    await tab.route(/\/data\//, async (route) => {
      const { pathname } = new URL(route.request().url());
      const body = route.request().postData() ?? '';
      if (pathname !== '/data/usertalk') {
        const action = new URLSearchParams(body).get('action') ?? '';
        const answer = pathname === '/data/draft' ? DRAFTS[action] : {};
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer ?? {}) });
      }
      asked.push(body);
      const { answer, hold } = world;
      await hold;
      if (answer === 'none') return route.abort('failed');
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer) }).catch(() => undefined);
    });
    await serveTalkPage(tab, talk);
  });
  await page.locator(`${NATIVE} iframe`).waitFor();
  return { page, sent, asked, dialogs, world };
}

const field = (page: Page) => page.frameLocator('#facebox iframe').locator('body');
const words = (page: Page): Promise<string> => field(page).evaluate((body) => body.innerHTML);
const ourTool = (page: Page, name: string) => page.locator(`${WINDOW} [data-tool=${name}]`);
const button = (page: Page, name: string) => page.locator(WINDOW).getByRole('button', { name, exact: true });

async function openWindow(...args: Parameters<typeof openTalk>): Promise<Desk> {
  const desk = await openTalk(...args);
  await desk.page.locator(WINDOW).waitFor({ timeout: 10_000 });
  await field(desk.page).focus();
  return desk;
}

/* ---------- the message that is sent ---------- */

async function showTools(page: Page): Promise<void> {
  if (!(await page.locator('.oc-rich-editor__tools').isVisible())) await button(page, 'Formatting').click();
}

async function pressTool(page: Page, name: string, isOurs: boolean): Promise<void> {
  if (!isOurs) {
    await page.locator(`#facebox ul.toolbar li.${name}`).click();
    // The button takes the focus from the text, and a person clicks back into it.
    if (name !== 'html') await field(page).focus();
    return;
  }
  await showTools(page);
  if (!(await ourTool(page, name).isVisible())) await button(page, 'More tools').click();
  await ourTool(page, name).click();
  const panel = page.locator('.oc-rich-editor__panel');
  if (!(await panel.isVisible())) return;
  for (const input of await panel.locator('input').all()) await input.fill(name === 'insertTable' ? '2' : LINK);
  await panel.locator('button').first().click();
}

async function messageOf(context: BrowserContext, steps: readonly Step[], isOurs: boolean): Promise<string> {
  const { page, sent } = isOurs ? await openWindow(context, THEME) : await openTalk(context, null);
  // The bare field is empty; a click gives it the caret as a person does.
  if (!isOurs) await field(page).click();
  for (const step of steps) {
    if ('type' in step) await page.keyboard.type(step.type);
    else if ('key' in step) await page.keyboard.press(step.key);
    else if ('tool' in step) await pressTool(page, step.tool, isOurs);
    else await page.locator(`${NATIVE} textarea[name=content]`).fill(step.html);
  }
  await page.locator(SEND).click();
  await until(() => sent.length > 0);
  await page.close();
  return sent.length === 1 ? (sent[0] ?? '') : `${String(sent.length)} messages`;
}

async function messages(context: BrowserContext, isOurs: boolean): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  await inTurns(
    Object.entries(SCRIPTS).map(([name, steps]) => async () => {
      found[name] = await messageOf(context, steps, isOurs);
    }),
    Object.keys(SCRIPTS).map((name) => `${name} (${isOurs ? 'ours' : 'site'})`),
  );
  return found;
}

function compareMessages(ours: Readonly<Record<string, string>>, site: Readonly<Record<string, string>>): void {
  for (const name of Object.keys(SCRIPTS))
    rule(
      ours[name] !== undefined && ours[name] === site[name],
      `${name}: we send ${JSON.stringify(ours[name])}, the site ${JSON.stringify(site[name])}`,
    );
}

/* ---------- Send ---------- */

/** The answer waits for the test and not for a clock: on a busy computer a clock can end before the test has looked. */
function holdAnswer(world: Desk['world']): () => void {
  const { promise, resolve } = Promise.withResolvers<void>();
  world.hold = promise;
  return resolve;
}

async function oneSend(context: BrowserContext): Promise<void> {
  const { page, sent, asked, world } = await openWindow(context, THEME);
  await page.keyboard.press('ControlOrMeta+Enter');
  await page.waitForTimeout(300);
  rule(asked.length === 0 && sent.length === 0, 'an empty message is sent');
  const answerNow = holdAnswer(world);
  await page.keyboard.type('Words');
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('ControlOrMeta+Enter');
  await page
    .locator(SEND)
    .click({ force: true, timeout: 500 })
    .catch(() => undefined);
  answerNow();
  await until(() => sent.length > 0);
  await page.waitForTimeout(600);
  rule(asked.length === 1 && sent.length === 1, `5 presses ask ${asked.length} times and send ${sent.length} messages`);
  await page.close();
}

async function sendAgain(context: BrowserContext, why: 'Cancel' | 'a failed request'): Promise<void> {
  const { page, sent, asked, dialogs, world } = await openWindow(context, THEME);
  await page.keyboard.type('Words');
  if (why === 'Cancel') Object.assign(world, { confirms: false, answer: { success: 'true', confirmation: 'Sure?' } });
  else world.answer = 'none';
  await page.keyboard.press('ControlOrMeta+Enter');
  rule(await until(() => asked.length === 1), `${why}: the site is not asked`);
  rule(await until(() => page.locator(SEND).isEnabled()), `${why}: Send stays off`);
  await until(async () => (await page.locator('.oc-talk-window__status').innerText()) !== '');
  rule(/Not sent/.test(await page.locator('.oc-talk-window__status').innerText()), `${why}: no words about it`);
  if (why === 'Cancel') rule(dialogs.includes('Sure?'), 'Cancel: the question of the site is not shown');
  rule((await words(page)).includes('Words'), `${why}: the text is gone`);
  await page.waitForTimeout(600);
  rule(sent.length === 0 && asked.length === 1, `${why}: something is sent again on its own`);
  Object.assign(world, { confirms: true, answer: { success: 'true' } });
  await page.locator(SEND).click();
  rule(await until(() => sent.length === 1), `${why}: the second press sends ${sent.length} messages`);
  await page.close();
}

/** A message that Codeforces has not accepted is never shown as sent. */
async function onItsWay(context: BrowserContext): Promise<void> {
  const { page, sent, world } = await openWindow(context, THEME);
  // The page tells it itself: a page that leaves answers no question from outside.
  const seen: string[] = [];
  await page.exposeFunction('tellCheck', (words: string) => seen.push(words));
  await page.evaluate(() => {
    new MutationObserver(() => {
      const box = document.querySelector('#facebox .oc-talk-window__sending');
      const field = document.querySelector<HTMLIFrameElement>('#facebox iframe')?.contentDocument?.body;
      if (box)
        (window as unknown as { tellCheck: (words: string) => void }).tellCheck(
          `${box.textContent} | ${field?.textContent ?? ''}`,
        );
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.keyboard.type('On its way');
  const answerNow = holdAnswer(world);
  world.accepts = 2500;
  await page.locator(SEND).click();
  await page.waitForTimeout(300);
  rule(
    (await page.locator('.oc-talk-window__status').innerText()) === 'Sending',
    'no word that the message is sending',
  );
  rule(seen.length === 0, 'the message stands in the talk before it leaves');
  answerNow();
  await until(() => sent.length === 1);
  await until(() => seen.length > 0, 2000);
  rule(
    seen[0] === 'On its waySending | On its way',
    `while Codeforces takes the message the talk and the field say "${String(seen[0])}"`,
  );
  await page.close();
}

/** A page that leaves with a text in the field asks first; a page that sends does not. */
async function leaving(context: BrowserContext): Promise<void> {
  const { page, dialogs } = await openWindow(context, THEME);
  await page.keyboard.type('Words');
  await page.evaluate(() => {
    location.reload();
  });
  rule(await until(() => dialogs.length === 1, 3000), 'a reload drops the text without a question');
  await page.close();
}

/** Rules of the site and code that is wider than its bubble. */
async function quietParts(context: BrowserContext): Promise<void> {
  const { page } = await openWindow(context, THEME, { kind: 'code' });
  const rules = page.locator('#facebox [data-oc-talk-rule]');
  rule(await rules.isHidden(), 'the rules take room in a running talk');
  await button(page, 'Rules for messages').click();
  rule((await rules.locator('li:visible').count()) === 3, 'the rules do not open in full');
  await button(page, 'Rules for messages').click();
  rule(await rules.isHidden(), 'the rules do not close');
  const code = page.locator('#facebox [data-oc-talk-part~=text] pre').first();
  const state = (): Promise<{ left: number; mask: string; isStop: boolean }> =>
    code.evaluate((box) => ({
      left: box.scrollLeft,
      mask: getComputedStyle(box).maskImage,
      isStop: box.tabIndex === 0 && box.scrollWidth > box.clientWidth,
    }));
  const start = await state();
  rule(start.isStop, 'wide code is no stop for Tab');
  rule(start.mask.includes('rgba(0, 0, 0, 0)'), `wide code shows no sign that it goes on: ${start.mask}`);
  await code.focus();
  for (let press = 0; press < 12; press += 1) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  const end = await state();
  rule(end.left > 0, 'the keys do not scroll the code');
  rule(!end.mask.includes('rgba(0, 0, 0, 0)'), 'the end of the code still fades');
  await page.close();
  const first = await openWindow(context, THEME, { kind: 'new' });
  rule(
    (await first.page.locator('#facebox [data-oc-talk-rule] li:visible').count()) === 3,
    'a first message hides rules',
  );
  await first.page.close();
}

/** While the server thinks, Send stays off however long it takes. */
async function slowAnswer(context: BrowserContext): Promise<void> {
  const { page, sent, asked, world } = await openWindow(context, THEME);
  await page.keyboard.type('Words');
  const answerNow = holdAnswer(world);
  await page.locator(SEND).click();
  await page.waitForTimeout(2200);
  rule(await page.locator(SEND).isDisabled(), 'a slow answer: Send is on before the answer');
  await page.keyboard.press('Escape');
  const said = await page.locator(QUESTION).innerText();
  rule(/still arrive/.test(said) && !/not sent|drop/i.test(said), `a slow answer: closing says "${said}"`);
  const status = page.locator('.oc-talk-window__status');
  const isSaid = await until(async () => /No answer.*still arrive/.test(await status.innerText()), 32_000);
  rule(isSaid, `30 s without an answer: the window says "${await status.innerText()}"`);
  const colors = await page
    .locator('.oc-talk-window__link:visible')
    .evaluateAll((links) => links.map((link) => getComputedStyle(link).color));
  rule(
    colors.length === 2 && colors[0] === colors[1],
    `the link to Talks has a colour of the site: ${colors.join(', ')}`,
  );
  rule(await page.locator(SEND).isDisabled(), '30 s without an answer: Send is on while the request is open');
  answerNow();
  await until(() => sent.length > 0);
  rule(asked.length === 1 && sent.length === 1, `a slow answer: ${sent.length} messages`);
  await page.close();
}

/* ---------- the text is never lost ---------- */

async function closing(context: BrowserContext): Promise<void> {
  const desk = await openWindow(context, THEME);
  const { page } = desk;
  const { keyboard } = page;
  const question = page.locator(QUESTION);
  await keyboard.type('Keep me');
  const ways: Readonly<Record<string, () => Promise<void>>> = {
    Esc: () => keyboard.press('Escape'),
    'the cross': () => page.locator('#facebox a.close').click(),
    'a click beside the window': () => page.mouse.click(20, 500),
    'Esc on a button': async () => {
      await page.locator(SEND).focus();
      await keyboard.press('Escape');
    },
  };
  for (const [way, act] of Object.entries(ways)) {
    await act();
    rule(await until(() => question.isVisible(), 2000), `${way}: no question`);
    await page.waitForTimeout(350);
    rule(await page.locator(WINDOW).isVisible(), `${way}: the window closes with a text in it`);
    rule(/Keep writing/.test(await page.evaluate(() => document.activeElement?.textContent ?? '')), `${way}: no focus`);
    await keyboard.press(way === 'Esc' ? 'Escape' : 'Enter');
    rule(await question.isHidden(), `${way}: the question stays`);
    await keyboard.type('!');
  }
  rule((await words(page)).includes('Keep me!!!!'), `after the questions the text is ${await words(page)}`);
  await keyboard.press('ControlOrMeta+k');
  await keyboard.press('Escape');
  rule((await page.locator('.oc-rich-editor__panel').count()) === 0, 'Esc does not close the link panel');
  rule(await question.isHidden(), 'Esc in the link panel asks about the message');
  await keyboard.press('Escape');
  await button(page, 'Close and drop it').click();
  rule(await until(() => page.locator('#facebox').isHidden()), '"Close and drop it" does not close');
  rule(desk.sent.length === 0, 'closing sends');
  await page.close();
  const empty = await openWindow(context, THEME);
  await empty.page.keyboard.press('Escape');
  rule(await until(() => empty.page.locator('#facebox').isHidden()), 'Esc does not close an empty window');
  await empty.page.close();
}

async function drafts(context: BrowserContext): Promise<void> {
  const { page } = await openWindow(context, THEME);
  await page.keyboard.type('Mine');
  await button(page, 'Drafts').waitFor({ timeout: 8000 });
  await button(page, 'Drafts').click();
  const list = page.locator('.drafts-popup');
  rule(await until(() => list.isVisible()), 'Drafts does not open the list of the site');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  rule(await until(() => list.isHidden()), 'Esc does not close the list of drafts');
  rule(await page.locator(WINDOW).isVisible(), 'Esc in the list of drafts closes the window');
  await button(page, 'Drafts').click();
  await until(() => list.isVisible());
  await page.waitForTimeout(500);
  await list.getByText('Use it').first().click();
  rule(await until(async () => (await words(page)).includes('<b>older</b>')), '"Use it" does not write the draft');
  rule(await page.locator('.oc-talk-window__placeholder').isHidden(), 'the hint lies over the draft');
  await page.close();
}

/* ---------- the history ---------- */

async function history(context: BrowserContext): Promise<void> {
  const inView = (page: Page, id: number): Promise<{ top: number; bottom: number; room: number }> =>
    page.evaluate((talk) => {
      const box = document.querySelector('[data-oc-talk-part~=history]')?.getBoundingClientRect() ?? new DOMRect();
      const head = document.querySelector(`#facebox [data-talkid="${String(talk)}"]`);
      const texts = [...document.querySelectorAll('#facebox [data-oc-talk-part~=text]')];
      const words = texts.find((node) => head && head.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
      const text = words?.getBoundingClientRect() ?? new DOMRect();
      return { top: text.top - box.top, bottom: box.bottom - text.bottom, room: box.height };
    }, id);
  for (const kind of ['reply', 'long'] as const) {
    const { page } = await openWindow(context, THEME, { kind });
    await page.waitForTimeout(700);
    const count = await page.locator('#facebox [data-talkid]').count();
    const { bottom, room } = await inView(page, 5_000_000 + count);
    rule(bottom >= 0 && bottom < 60, `${kind}: the newest message ends ${bottom} px above the edge`);
    rule(room >= 200, `${kind}: the history is ${room} px high`);
    const seen = await page.locator('#facebox [data-oc-talk-part~=history]').innerText();
    rule(seen.includes('The last line of the long message.'), `${kind}: a long message is cut`);
    rule(/walk\s*\n/.test(seen), `${kind}: the lines of a message are gone`);
    rule(
      (await page.locator('#facebox [data-oc-talk-part~=history] a[href="/blog/entry/1"]').count()) > 0,
      `${kind}: the link in a message is gone`,
    );
    const sides = await page.evaluate(() =>
      [...document.querySelectorAll('#facebox [data-oc-talk-part~=text]')].map((words, at) => {
        const text = words.getBoundingClientRect();
        const box = words.parentElement?.getBoundingClientRect() ?? new DOMRect();
        const head = document.querySelectorAll('#facebox [data-talkid]')[at];
        const isOwn = head?.textContent.includes('lab_member') === true;
        return isOwn === box.right - text.right < text.left - box.left;
      }),
    );
    const clocks = await page.evaluate(() =>
      [...document.querySelectorAll('#facebox [data-talkid]')].map((head) => {
        const words = head.querySelector('.format-humantime')?.textContent.trim() ?? 'none';
        const box = document.querySelectorAll('#facebox [data-oc-talk-part~=text]');
        const at = [...document.querySelectorAll('#facebox [data-talkid]')].indexOf(head);
        return words.endsWith(box[at]?.querySelector('.oc-talk-window__time')?.textContent ?? 'no clock');
      }),
    );
    rule(clocks.length === count && clocks.every(Boolean), `${kind}: a clock is not the time of its message`);
    rule(sides.length === count && sides.every(Boolean), `${kind}: own and other messages stand on one side`);
    await page.close();
  }
  const older = await openWindow(context, THEME, { kind: 'long', talk: 5_000_010 });
  await older.page.waitForTimeout(700);
  const { top } = await inView(older.page, 5_000_010);
  rule(top >= -1 && top < 80, `an answer to an older message opens ${top} px from it`);
  await older.page.close();
}

/* ---------- keys only ---------- */

async function keysOnly(context: BrowserContext): Promise<void> {
  const { page, sent } = await openWindow(context, THEME);
  await button(page, 'Drafts').waitFor({ timeout: 8000 });
  await showTools(page);
  await page.keyboard.type('Words');
  const stop = () =>
    page.evaluate(() => {
      const at = document.activeElement;
      const isInside = at?.closest('#facebox') !== null;
      const { outlineStyle, boxShadow } = at ? getComputedStyle(at) : { outlineStyle: 'none', boxShadow: 'none' };
      const name =
        at?.getAttribute('aria-label') ?? (at instanceof HTMLInputElement ? at.value : at?.textContent.trim());
      return {
        name: at?.tagName === 'IFRAME' ? 'the text' : (name ?? ''),
        isInside,
        isSeen: outlineStyle !== 'none' || boxShadow !== 'none',
      };
    });
  for (const press of ['Tab', 'Shift+Tab']) {
    const names: string[] = [];
    for (let step = 0; step < 60; step += 1) {
      await page.keyboard.press(press);
      const { name, isInside, isSeen } = await stop();
      rule(isInside, `${press}: the focus leaves the window at "${name}"`);
      rule(isSeen || name === 'the text', `${press}: "${name}" shows no focus`);
      if (names.includes(name) && name === 'the text') break;
      names.push(name);
    }
    for (const wanted of ['Drafts', 'Formatting', 'Send', 'Bold', 'the text'])
      rule(
        names.some((name) => name === wanted),
        `${press}: "${wanted}" is not reached, only ${names.join(', ')}`,
      );
  }
  await field(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('nonsense');
  await page.keyboard.press('Enter');
  rule(await page.locator('.oc-rich-editor__panel-note').isVisible(), 'a wrong address gives no words');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(LINK);
  await page.keyboard.press('Enter');
  rule((await words(page)).includes('<a href='), `Mod+K gives ${await words(page)}`);
  await page.keyboard.press('ControlOrMeta+Enter');
  rule(await until(() => sent.length === 1), 'Mod+Enter does not send');
  await page.close();
}

/* ---------- away ---------- */

async function isNativeAlive({ page, sent }: Desk, name: string): Promise<void> {
  rule(
    (await page.locator(`${NATIVE} [class^="oc-"], [data-oc-talk-part], [data-oc-talk-window]`).count()) === 0,
    `${name}: parts of the window stay`,
  );
  rule(await page.locator('#facebox ul.toolbar').isVisible(), `${name}: the tools of the site are away`);
  await page.locator(LABEL).waitFor({ state: 'attached', timeout: 8000 });
  rule(await until(() => page.locator(LABEL).isVisible()), `${name}: the native Drafts is hidden`);
  await field(page).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' native');
  await page.locator(SEND).click();
  rule(await until(() => sent.length === 1), `${name}: the native Send sends ${sent.length}`);
  rule(sent[0]?.includes('native') === true, `${name}: it sends ${String(sent[0])}`);
}

/** Two errors on purpose: names of fields hide methods of the form, for the extension too. */
async function broken(context: BrowserContext, when: 'at the start' | 'later'): Promise<void> {
  const clash = (method: string): string => `<input type="hidden" class="on-purpose" name="${method}">`;
  const isLater = when === 'later';
  const desk = isLater
    ? await openWindow(context, THEME)
    : await openTalk(context, THEME, { kind: 'reply', extra: clash('append') });
  const { page } = desk;
  if (isLater) {
    await page.keyboard.type('Before the error.');
    await page.evaluate(([form, html]) => document.querySelector(form)?.insertAdjacentHTML('beforeend', html), [
      NATIVE,
      clash('querySelector'),
    ] as const);
  } else await page.waitForTimeout(1500);
  rule(await until(async () => (await page.locator(WINDOW).count()) === 0), `an error ${when}: the window stays`);
  await page.evaluate(() => {
    for (const input of document.querySelectorAll('.on-purpose')) input.remove();
  });
  if (isLater) rule((await words(page)).includes('Before the error.'), 'an error later: the text is gone');
  await isNativeAlive(desk, `an error ${when}`);
  if (isLater) rule(desk.sent[0]?.includes('Before the error.') === true, 'an error later: the text is not sent');
  await page.close();
}

async function flaggedOff(): Promise<void> {
  const name = 'feature:talk-window';
  const lab = await launchLab({ ...LAUNCH, extension: true, flags: { off: [name], theme: THEME } });
  try {
    const desk = await openTalk(lab.context, THEME);
    await desk.page.waitForTimeout(1500);
    await isNativeAlive(desk, `${name} off`);
    await desk.page.close();
  } finally {
    await lab.close();
  }
}

/** The popup of the bare site and of Classic, once the site's Drafts button is there. */
async function popupPixels(
  context: BrowserContext,
  theme: string | null,
  kind: TalkPageOptions['kind'],
): Promise<Buffer> {
  const { page } = await openTalk(context, theme, { kind });
  await page.locator(LABEL).waitFor({ state: 'attached', timeout: 15_000 });
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#facebox iframe')?.blur();
  });
  await page.waitForTimeout(700);
  if (theme)
    rule((await page.locator('[data-oc-talk-part], [data-oc-talk-window]').count()) === 0, 'Classic has the window');
  // The page shows behind the round corners, and our button in the header of Classic with it.
  await page.addStyleTag({ content: 'body > :not(#facebox) { visibility: hidden !important; }' });
  await page.locator(`${LABEL} .drafts-online`).waitFor({ state: 'attached', timeout: 15_000 });
  const shoot = (): Promise<Buffer> =>
    page.locator('#facebox .content').screenshot({ animations: 'disabled', caret: 'hide' });
  // The label moves to its place and takes its colour in steps of the site's own timers.
  let picture = await shoot();
  let isAtRest = false;
  for (let turn = 0; turn < 10 && !isAtRest; turn += 1) {
    await page.waitForTimeout(1200);
    const next = await shoot();
    isAtRest = next.equals(picture);
    picture = next;
  }
  rule(isAtRest, `${theme ?? 'the site'}, ${kind}: the popup never rests`);
  await page.close();
  return picture;
}

/* ---------- looks ---------- */

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = `(() => {
  const faults = []; let judged = 0;
  const rule = (holds, words) => { judged += 1; if (!holds) faults.push(words); };
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (colors) => { for (const color of ['white', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = (rgb) => rgb.map((p) => p / 255).map((p) => (p <= 0.04045 ? p / 12.92 : ((p + 0.055) / 1.055) ** 2.4)).reduce((sum, p, i) => sum + p * [0.2126, 0.7152, 0.0722][i], 0);
  const styleOf = (el) => el.ownerDocument.defaultView.getComputedStyle(el);
  const groundOf = (el) => { const list = []; for (let part = el; part; part = part.parentElement || part.ownerDocument.defaultView.frameElement) list.unshift(styleOf(part).backgroundColor); return list; };
  const contrast = (ground, color) => { const a = light(paint(ground)), b = light(paint([...ground, color])); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  /** A ground with a gradient counts once for each of its colours. */
  const groundsOf = (el) => {
    let grounds = [[]]; const parts = [];
    for (let part = el.matches('.oc-talk-window__time') ? el.parentElement.parentElement : el; part; part = part.parentElement || part.ownerDocument.defaultView.frameElement) parts.unshift(part); // The clock stands beside its bubble.
    for (const part of parts) { const style = styleOf(part), stops = style.backgroundImage.startsWith('linear-gradient') ? style.backgroundImage.match(/[a-z]+\\([^()]*\\)/g) ?? [] : []; grounds = grounds.flatMap((ground) => (stops.length ? stops : ['transparent']).map((stop) => [...ground, style.backgroundColor, stop])); }
    return grounds;
  };
  const frame = document.querySelector('#facebox iframe');
  const list = document.querySelector('.drafts-popup');
  const isListOpen = !!list && list.checkVisibility();
  const roots = isListOpen ? [list] : [document.querySelector('#facebox .popup'), frame.contentDocument.body];
  const name = (el) => (typeof el.className === 'string' && el.className.split(' ')[0] || el.tagName) + ' "' + (el.value || el.textContent || '').trim().slice(0, 30) + '"';
  const hasOwnText = (el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
  for (const root of roots) for (const el of root.querySelectorAll('*')) {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.matches('style, option')) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    if (el.matches('button, input, a, textarea') && el.ownerDocument === document) {
      rule(box.left >= 0 && box.right <= innerWidth + 0.5, name(el) + ' leaves the page');
      rule(!!(el.getAttribute('aria-label') || el.value || el.textContent.trim() || el.title || el.closest('label') || el.querySelector('img') || el.matches('.close, textarea')), name(el) + ' has no name');
      if (innerWidth < 600 && el.matches('button, input[type=submit]')) rule(box.height >= 31.5, name(el) + ' is ' + box.height + ' px high');
    }
    if (!hasOwnText(el) && !(el.matches('input, textarea') && el.value)) continue;
    // Send shows its arrow, and its word is for screen readers.
    if (el.matches('[data-oc-talk-part=send]')) continue;
    const ratio = Math.min(...groundsOf(el).map((ground) => contrast(ground, styleOf(el).webkitTextFillColor)));
    rule(ratio >= 4.5, name(el) + ' has ' + ratio.toFixed(2) + ':1');
  }
  if (!isListOpen) {
    const popup = document.querySelector('#facebox .popup').getBoundingClientRect();
    rule(popup.top >= 0 && popup.bottom <= innerHeight + 0.5, 'the window ends at ' + popup.bottom + ' of ' + innerHeight + ' px');
    const send = document.querySelector('#facebox input[type=submit]').getBoundingClientRect();
    rule(send.width > 0 && send.bottom <= innerHeight && document.elementFromPoint(send.x + send.width / 2, send.y + send.height / 2)?.matches('input[type=submit]') === true, 'Send is not in view');
    const arrow = document.querySelector('.oc-talk-window__arrow > span');
    if (arrow) { const box = arrow.getBoundingClientRect(); rule(Math.abs(box.x + box.width / 2 - send.x - send.width / 2) <= 1 && Math.abs(box.y + box.height / 2 - send.y - send.height / 2) <= 1, 'the arrow is not in the middle of Send'); rule(contrast(groundOf(document.querySelector('#facebox input[type=submit]')), getComputedStyle(arrow).color) >= 3, 'the arrow on Send is pale'); }
    const scrolls = [...document.querySelectorAll('#facebox *')].filter((el) => el.checkVisibility() && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1);
    rule(scrolls.every((el) => el.matches('[data-oc-talk-part~=history], textarea') || el.contains(frame) && !el.querySelector('[data-oc-talk-part~=history]')), 'also scrolls: ' + scrolls.map(name).join(', ').slice(0, 120));
    const past = document.querySelector('[data-oc-talk-part~=history]');
    if (past) {
      const height = past.getBoundingClientRect().height;
      rule(height >= 90, 'the history is ' + height + ' px high');
      for (const el of past.querySelectorAll('*')) if (el.checkVisibility() && hasOwnText(el)) { const box = el.getBoundingClientRect(), edge = past.getBoundingClientRect(); if (!el.closest('pre, [data-oc-talk-part~=head]')) rule(box.left >= edge.left && box.right <= edge.right + 0.5, name(el) + ' leaves the history'); }
      const own = past.querySelector('[data-oc-talk-part~=text][data-oc-talk-side=own]'), other = past.querySelector('[data-oc-talk-part~=text][data-oc-talk-side=other]');
      rule(!!own && !!other && paint(groundOf(own)).join() !== paint(groundOf(other)).join(), 'own and other messages have one colour');
    }
    const words = [...document.querySelectorAll('#facebox [data-oc-talk-part~=note] li, #facebox [data-oc-talk-part~=note]')].map((el) => parseFloat(getComputedStyle(el).fontSize));
    const message = document.querySelector('[data-oc-talk-part~=text]');
    if (message) rule(words.every((size) => size <= parseFloat(getComputedStyle(message).fontSize)), 'the notice is larger than the messages');
    const text = frame.checkVisibility() ? frame : document.querySelector('#facebox textarea[name=content]');
    const at = text.getBoundingClientRect();
    rule(at.height >= 40, 'the text field is ' + at.height + ' px high');
    const over = [...document.body.querySelectorAll('*')].filter((el) => {
      if (el.contains(text) || !el.checkVisibility({ visibilityProperty: true }) || el.matches('.oc-talk-window__placeholder') || el === text) return false;
      if (!el.closest('#facebox') && !el.matches('.drafts-show-drafts, .drafts-show-drafts *')) return false;
      if (!el.matches('button, input, select, a, img') && !hasOwnText(el)) return false;
      const box = el.getBoundingClientRect();
      return Math.min(box.right, at.right) - Math.max(box.left, at.left) >= 1 && Math.min(box.bottom, at.bottom) - Math.max(box.top, at.top) >= 1;
    });
    rule(over.length === 0, 'over the text field: ' + over.map(name).join(', '));
  }
  rule(document.documentElement.scrollWidth <= innerWidth, 'the page scrolls sideways');
  return { faults: [...new Set(faults)], judged };
})()`;

const RICH =
  '<h2>Head</h2><p>Words, <b>bold</b>, <a href="/x">a link</a></p><ul><li>one</li></ul><table border="1"><tbody><tr><td>cell</td></tr></tbody></table>';

async function looks(context: BrowserContext, theme: string): Promise<void> {
  const { page, world } = await openTalk(context, theme);
  // Not `openWindow`: the build before the window must fail here with what a person sees, not with a time-out.
  await page.waitForTimeout(1000);
  await page.locator(LABEL).waitFor({ state: 'attached', timeout: 15_000 });
  await page.waitForTimeout(700);
  const look = async (tab: Page, state: string, widths: readonly number[]): Promise<void> => {
    for (const width of widths) {
      await tab.setViewportSize({ width, height: HEIGHTS[width] ?? 900 });
      await tab.waitForTimeout(260);
      const seen = await tab.evaluate<{ faults: string[]; judged: number }>(LOOK);
      judged += seen.judged;
      for (const fault of seen.faults) faults.push(`${theme}, ${state}, ${width} px: ${fault}`);
    }
    await tab.setViewportSize({ width: 1440, height: 900 });
  };
  await look(page, 'open', [390, 1024, 1280, 1440]);
  if ((await page.locator(WINDOW).count()) === 0) {
    faults.push(`${theme}: there is no message window`);
    await page.close();
    return;
  }
  await field(page).evaluate((body, html) => {
    body.innerHTML = html;
  }, RICH);
  await showTools(page);
  await button(page, 'More tools').click();
  await ourTool(page, 'createLink').click();
  await page.keyboard.type('nonsense');
  await page.keyboard.press('Enter');
  await look(page, 'text, all tools and a panel', [390, 1280, 1440]);
  await page.keyboard.press('Escape');
  await ourTool(page, 'html').click();
  await look(page, 'HTML', [390, 1440]);
  await ourTool(page, 'html').click();
  await button(page, 'More tools').click();
  world.answer = 'none';
  await page.locator(SEND).click();
  await until(() => page.locator(SEND).isEnabled());
  await page.mouse.move(2, 2);
  await page.keyboard.press('Escape');
  await page.locator(QUESTION).waitFor();
  await look(page, 'not sent, and the question', [390, 1024, 1280, 1440]);
  await page.keyboard.press('Escape');
  await button(page, 'Drafts').click();
  await page.locator('.drafts-popup').waitFor();
  await page.waitForTimeout(500);
  await look(page, 'drafts', [390, 1440]);
  await page.close();
  for (const kind of ['new', 'code'] as const) {
    const fresh = await openWindow(context, theme, { kind });
    await fresh.page.waitForTimeout(700);
    await look(fresh.page, kind === 'new' ? 'no history' : 'code in the history', [390, 1280, 1440]);
    await fresh.page.close();
  }
}

/* ---------- run ---------- */

async function inTurns(jobs: (() => Promise<void>)[], names: readonly string[]): Promise<void> {
  const queue = jobs.map((run, at) => ({ run, name: names[at] ?? '' }));
  await Promise.all(
    Array.from({ length: TABS }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { name } = job;
        await job.run().catch((error: unknown) => {
          faults.push(`${name} stopped: ${String(error).split('\n').slice(0, 3).join(' ')}`);
        });
      }
    }),
  );
}

await ensureMirror();
const start = Date.now();
const seconds = (): number => Math.round((Date.now() - start) / 1000);
// One browser at a time: a check that holds one and waits for the next can stop every other check on the machine.
if (!options['no-work']) {
  const kinds = ['reply', 'new'] as const;
  const pictures: Record<string, Buffer> = {};
  const bare = await launchLab({ ...LAUNCH, extension: false, cpuRaster: true });
  let site: Record<string, string>;
  try {
    // Before the messages on both sides: they add addresses that the browser then paints as visited links.
    for (const kind of kinds) pictures[kind] = await popupPixels(bare.context, null, kind);
    site = await messages(bare.context, false);
  } finally {
    await bare.close();
  }
  const lab = await launchLab({ ...LAUNCH, extension: true, cpuRaster: true });
  const { context } = lab;
  try {
    for (const kind of kinds) {
      const ours = await popupPixels(context, 'classic', kind);
      const isSame = pictures[kind]?.equals(ours) === true;
      rule(isSame, `Classic, ${kind}: the popup is not the one of the site, see .output/lab/talk-window-*.png`);
      if (isSame) continue;
      writeFileSync(`.output/lab/talk-window-site-${kind}.png`, pictures[kind] ?? '');
      writeFileSync(`.output/lab/talk-window-classic-${kind}.png`, ours);
    }
    compareMessages(await messages(context, true), site);
    const jobs: Readonly<Record<string, () => Promise<void>>> = {
      'one message': () => oneSend(context),
      Cancel: () => sendAgain(context, 'Cancel'),
      'a failed request': () => sendAgain(context, 'a failed request'),
      'a slow answer': () => slowAnswer(context),
      'on its way': () => onItsWay(context),
      leaving: () => leaving(context),
      'quiet parts': () => quietParts(context),
      closing: () => closing(context),
      drafts: () => drafts(context),
      history: () => history(context),
      keys: () => keysOnly(context),
      'an error at the start': () => broken(context, 'at the start'),
      'an error later': () => broken(context, 'later'),
    };
    await inTurns(Object.values(jobs), Object.keys(jobs));
  } finally {
    await lab.close();
  }
  await inTurns([flaggedOff], ['the remote flag']);
  console.log(`work: ${judged} rules judged, ${faults.length} faults, ${seconds()} s`);
}
if (themes.length) {
  const lab = await launchLab({ ...LAUNCH, extension: true });
  try {
    await inTurns(
      themes.map((theme) => () => looks(lab.context, theme)),
      themes,
    );
  } finally {
    await lab.close();
  }
}
console.log(`${themes.length} themes, ${judged} rules judged, ${faults.length} faults, ${seconds()} s`);
for (const fault of faults) console.log(`  ${fault}`);
if (faults.length) process.exitCode = 1;
