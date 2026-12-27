/**
 * Checks that no text written in a popup of Codeforces is lost, and that the edit of a comment has the comment editor
 * (D274). Every request to `/data/` is answered here, so nothing is ever sent.
 *
 * Question popup of a contest: a text waits after Esc, a press beside the popup, its cross, another popup over it and a
 * reload, and a text that arrived does not come back. Edit of a comment: the same, Save sends once and byte for byte
 * what the bare site sends, a refused Save keeps the text, and an edit without a change keeps nothing.
 *
 * pnpm exec tsx tools/lab/checks/popup-texts.mts <lab build>
 */
import type { BrowserContext, Locator, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const [build] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const BLOG = '/blog/entry/159570';
const CONTEST = '/contest/2294';
const POSTED = 'The words that are on Codeforces.';
const WRITTEN = 'Is n even? a < b & c %20 + "x"\n\n    code\nПривет';

const faults: string[] = [];
let judged = 0;
function rule(holds: boolean, words: string): void {
  judged += 1;
  if (!holds) faults.push(words);
}
async function until(check: () => Promise<boolean>, limitMs = 6000): Promise<boolean> {
  const end = Date.now() + limitMs;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

interface Desk {
  readonly page: Page;
  readonly calls: { readonly path: string; readonly body: string }[];
  /** What the site answers to a text that is sent. */
  answer: unknown;
}

async function openDesk(context: BrowserContext, path: string, theme: string | null): Promise<Desk> {
  const calls: Desk['calls'] = [];
  const prepare = async (tab: Page): Promise<void> => {
    tab.on('dialog', (dialog) => void dialog.accept());
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(/\/data\//, async (route) => {
      const { pathname } = new URL(route.request().url());
      const body = route.request().postData() ?? '';
      const action = new URLSearchParams(body).get('action');
      if (pathname === '/data/draft')
        return route.fulfill({ json: action === 'getKey' ? { publicKey: 'lab', key: 'lab' } : [] });
      calls.push({ path: pathname, body });
      if (action === 'content')
        return route.fulfill({
          json: { success: 'true', content: POSTED, allowChangeLocale: 'true', commentLocale: 'en' },
        });
      return route.fulfill({ json: desk.answer });
    });
    // The saved page belongs to somebody else, so its comments get the link that their author sees.
    await tab.route(/\/blog\/entry\/159570(?:\?|$)/, async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      await route.fulfill({
        response,
        body: html.replace(
          'class="reply info">',
          'class="reply info"><a class="editCommentLink" commentId="1410773" href="#">Edit</a>',
        ),
      });
    });
  };
  const desk = { calls, answer: { success: 'false' } } as unknown as Desk & { page: Page };
  if (theme) desk.page = (await openLabPage(context, path, theme, prepare)).page;
  else {
    desk.page = await context.newPage();
    await prepare(desk.page);
    await desk.page.goto(`http://127.0.0.1:8787${path}`, { waitUntil: 'load' });
  }
  return desk;
}

interface PopupCase {
  readonly name: string;
  readonly path: string;
  readonly open: (page: Page) => Promise<unknown>;
  readonly field: string;
  readonly send: string;
}
const pressEdit = (page: Page): Promise<void> =>
  page.evaluate(() => document.querySelector<HTMLElement>('a.editCommentLink')?.click());

const QUESTION: PopupCase = {
  name: 'question',
  path: CONTEST,
  open: (page) => page.evaluate(() => document.querySelector<HTMLElement>('.ask-question-link')?.click()),
  field: '#facebox textarea[name=question]',
  send: '#facebox input[type=submit]',
};
const EDIT: PopupCase = {
  name: 'edit of a comment',
  path: BLOG,
  open: pressEdit,
  field: '#facebox textarea[name=editContent]',
  send: '#facebox .oc-comment-editor__go > button:first-child',
};

/** The box around the popup has no size of its own, so Playwright calls it hidden while the popup is open. */
const isOpen = (page: Page) => () => page.locator('#facebox .popup').isVisible();
const isDrawn = (page: Page) => () => page.locator('#facebox .oc-comment-editor__foot').isVisible();
const isClosed = (page: Page) => async () => !(await isOpen(page)());

async function openPopup(page: Page, { open, field, path }: PopupCase): Promise<Locator> {
  await page.waitForTimeout(700);
  await open(page);
  const box = page.locator(field);
  await box.waitFor();
  if (path === BLOG) await until(async () => (await box.inputValue()) !== '' && (await box.isEditable()));
  // The editor takes the keys over when it is drawn, so a press before that proves nothing.
  if (path === BLOG && (await page.locator('html[data-oc-theme]').count()))
    rule(await until(isDrawn(page)), 'the edit of a comment has no comment editor');
  await page.waitForTimeout(300);
  rule(await isOpen(page)(), 'the popup does not count as open when it is open');
  return box;
}
async function write(page: Page, box: Locator, words: string): Promise<void> {
  await box.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.evaluate((inserted) => document.execCommand('insertText', false, inserted), words);
}

const CLOSERS: Readonly<Record<string, (page: Page) => Promise<unknown>>> = {
  Esc: (page) => page.keyboard.press('Escape'),
  'a press beside the popup': (page) => page.locator('#facebox_overlay').click({ position: { x: 5, y: 5 } }),
  'the cross': (page) => page.locator('#facebox a.close').click(),
};

async function keepsText(context: BrowserContext, popup: PopupCase): Promise<void> {
  const { page, calls } = await openDesk(context, popup.path, 'overclock-dark');
  for (const [name, close] of Object.entries(CLOSERS)) {
    const words = `${WRITTEN} (${name})`;
    await write(page, await openPopup(page, popup), words);
    await close(page);
    rule(await until(isClosed(page)), `${popup.name}: ${name} does not close the popup`);
    const now = await (await openPopup(page, popup)).inputValue();
    rule(now === words, `${popup.name}: after ${name} the field holds "${now}"`);
    await page.keyboard.press('Escape');
    await until(isClosed(page));
  }
  const over = `${WRITTEN} (another popup)`;
  await write(page, await openPopup(page, popup), over);
  await page.evaluate(() => {
    const { Codeforces } = window as unknown as { Codeforces: { alert: (words: string) => void } };
    Codeforces.alert('An announcement');
  });
  await page.locator('#facebox').getByText('An announcement').waitFor();
  await page.keyboard.press('Escape');
  await until(isClosed(page));
  const afterOther = await (await openPopup(page, popup)).inputValue();
  rule(afterOther === over, `${popup.name}: after another popup the field holds "${afterOther}"`);

  const last = `${WRITTEN} (reload)`;
  await write(page, page.locator(popup.field), last);
  await page.reload({ waitUntil: 'load' });
  const afterReload = await (await openPopup(page, popup)).inputValue();
  rule(afterReload === last, `${popup.name}: after a reload the field holds "${afterReload}"`);
  rule(!calls.some(({ body }) => /action=update/.test(body)), `${popup.name}: a text was sent without a press`);
}

async function dropsWhatArrived(context: BrowserContext, popup: PopupCase, before: string): Promise<void> {
  const desk = await openDesk(context, popup.path, 'overclock-dark');
  const { page } = desk;
  desk.answer = { success: 'true' };
  await write(page, await openPopup(page, popup), 'This one arrives.');
  if (popup === QUESTION) await page.locator('#facebox select').first().selectOption({ index: 1 });
  await Promise.all([page.waitForEvent('load'), page.locator(popup.send).click()]);
  const now = await (await openPopup(page, popup)).inputValue();
  rule(now === before, `${popup.name}: after it arrived the field holds "${now}"`);
}

const steady = (body: string): string => body.replace(/\b(ftaa|bfaa|_tta|csrf_token)=[^&]*/g, '$1=*');

/** The request of Save, ours and the one of the bare site. */
async function saves(context: BrowserContext, theme: string | null): Promise<string[]> {
  const desk = await openDesk(context, BLOG, theme);
  const { page, calls } = desk;
  desk.answer = { success: 'false', error__content: 'Field is too long' };
  const box = page.locator(EDIT.field);
  await openPopup(page, EDIT);
  await write(page, box, WRITTEN);
  const save = page.locator(theme ? EDIT.send : '#facebox input[name=save]');
  // A double press sends one request with our editor. The bare site would send two, so it gets one press.
  await save.evaluate(
    (button: HTMLElement, presses) => {
      for (let press = 0; press < presses; press += 1) button.click();
    },
    theme ? 2 : 1,
  );
  await until(async () => calls.some(({ body }) => body.includes('action=update')));
  await page.waitForTimeout(800);
  if (theme) {
    const said = await page.locator('#facebox .oc-comment-editor__talk').innerText();
    rule(said.includes('Field is too long'), `a refused Save says "${said}"`);
    rule((await box.inputValue()) === WRITTEN, 'a refused Save loses the text');
    rule(await box.isEditable(), 'a refused Save leaves the text locked');
  }
  return calls.filter(({ body }) => body.includes('action=update')).map(({ body }) => steady(body));
}

/** The keys of a person in the edit of a comment: paste, undo, Tab, and Esc with the drafts list of the site over it. */
async function editKeys(context: BrowserContext): Promise<void> {
  const { page } = await openDesk(context, BLOG, 'overclock-dark');
  const box = await openPopup(page, EDIT);
  await write(page, box, WRITTEN);
  await page.keyboard.press('ControlOrMeta+Z');
  rule((await box.inputValue()) === POSTED, `after undo the edit holds "${await box.inputValue()}"`);
  await box.evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'x');
    return field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  rule(await box.isEditable(), 'a paste locks the edit');
  await page.keyboard.press('Escape');
  await until(isClosed(page));

  await write(page, await openPopup(page, EDIT), WRITTEN);
  // The site makes its button and its list some seconds after the form. "Show the list of Codeforces" presses it too.
  const list = page.locator('body > .drafts-popup');
  const button = page.locator('#facebox .drafts-show-drafts');
  rule(await until(async () => (await button.count()) === 1, 30_000), 'the edit has no Drafts button of the site');
  await button.evaluate((node: HTMLElement) => node.click());
  rule(await until(() => list.isVisible()), 'the drafts list of the site does not open');
  await box.focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  rule(!(await list.isVisible()), 'Esc leaves the drafts list open');
  rule(await box.isVisible(), 'one Esc closes the drafts list and the edit');
  rule((await box.inputValue()) === WRITTEN, 'Esc over the drafts list loses the text');
  await page.keyboard.press('Escape');
  rule(await until(isClosed(page)), 'the second Esc does not close the edit');
}

const FORM = '.comment:not(.comment-reply-prototype) > .comment-table form.commentReplyForm';
const INLINE: Readonly<Record<string, (page: Page) => Promise<void>>> = {
  'new comment': (page) => page.locator('a.new-root-comment').click(),
  reply: (page) => page.locator('.comment-table .reply a.comment-1410773:visible').last().click(),
};

/** Esc as soon as the text can be written, and again when our editor is drawn: it never loses a text (D274). */
async function escapes(context: BrowserContext): Promise<void> {
  for (const isLate of [false, true]) {
    const when = isLate ? 'after the editor is drawn' : 'at once';
    const { page } = await openDesk(context, BLOG, 'overclock-dark');
    await page.waitForTimeout(700);
    const field = page.locator(EDIT.field);
    const openEdit = async (): Promise<void> => {
      await pressEdit(page);
      await field.waitFor();
      await until(async () => (await field.inputValue()) !== '' && (await field.isEditable()));
      if (isLate) await until(isDrawn(page));
    };
    await openEdit();
    await field.focus();
    await page.keyboard.press('Escape');
    rule(await until(isClosed(page)), `Esc ${when} does not close an edit without a change`);
    await openEdit();
    const words = `${WRITTEN} (${when})`;
    await write(page, field, words);
    await page.keyboard.press('Escape');
    rule(await until(isClosed(page)), `Esc ${when} does not close an edit with a text`);
    await openEdit();
    rule(await until(async () => (await field.inputValue()) === words), `Esc ${when} loses the text of an edit`);

    for (const [name, press] of Object.entries(INLINE)) {
      const { page: tab } = await openDesk(context, BLOG, 'overclock-dark');
      await tab.waitForTimeout(700);
      await press(tab);
      const box = tab.locator(`${FORM} textarea`);
      await box.waitFor();
      if (isLate) await tab.locator(`${FORM} .oc-comment-editor__foot`).waitFor();
      await write(tab, box, words);
      await tab.keyboard.press('Escape');
      await tab.keyboard.press('Escape');
      await tab.waitForTimeout(800);
      rule(await box.isVisible(), `Esc ${when} closes the form of a ${name}`);
      rule((await box.inputValue()) === words, `Esc ${when} loses the text of a ${name}`);
      await tab.close();
    }
  }
}

async function editWithoutChange(context: BrowserContext): Promise<void> {
  const { page } = await openDesk(context, BLOG, 'overclock-dark');
  await openPopup(page, EDIT);
  await page.keyboard.press('Escape');
  await until(isClosed(page));
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1000);
  rule((await page.locator('.oc-comment-waiting').count()) === 0, 'an edit without a change waits in the thread');
}

await ensureMirror();
const LAUNCH = { viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false, userSettings: false } as const;
const run = async (work: (context: BrowserContext) => Promise<void>): Promise<void> => {
  const lab = await launchLab({ build, ...LAUNCH });
  try {
    await work(lab.context);
  } catch (error) {
    faults.push(`step ${String(steps.indexOf(work) + 1)} did not finish: ${String(error).slice(0, 400)}`);
  } finally {
    await lab.close();
  }
};
const steps: ((context: BrowserContext) => Promise<void>)[] = [
  (context) => keepsText(context, QUESTION),
  (context) => keepsText(context, EDIT),
  (context) => dropsWhatArrived(context, QUESTION, ''),
  (context) => dropsWhatArrived(context, EDIT, POSTED),
  editWithoutChange,
  editKeys,
  escapes,
  async (context) => {
    const ours = await saves(context, 'overclock-dark');
    const site = await saves(context, null);
    rule(site.length === 1, `the bare site sent ${site.length} edits`);
    rule(JSON.stringify(ours) === JSON.stringify(site), `Save sends ${ours.join(' and ')}, the site ${site.join()}`);
  },
];
// A profile for each step, so that no kept text of one reaches another.
for (const step of steps) await run(step);
console.log(`${judged} rules, ${faults.length} broken`);
for (const fault of faults) console.log(`- ${fault}`);
process.exitCode = faults.length ? 1 : 0;
