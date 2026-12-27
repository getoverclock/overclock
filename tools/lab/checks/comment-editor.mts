/**
 * Checks the comment editor (D262) on a saved blog page with Codeforces' own scripts. Every POST is answered here and
 * counted, so nothing is ever posted.
 *
 * Work (once, in Overclock Dark): the body of `preview` and `new-comment-reply` is byte for byte the one of the bare
 * site for every text of TEXTS, any number of presses sends one Post, each kind of failed answer says what is known and
 * sends nothing again, a text that was not posted waits after Cancel, Reply elsewhere and a reload, tabs that close at
 * once and two tabs with one reply lose no text, the site is asked for drafts as often as without Overclock, keys, Undo,
 * Quote and the handles after @ work, no key acts while an input method composes, an error in the face gives the native
 * form back, and so do the setting and the remote flag. No box around the form confines a sticky or
 * fixed child, and a key press in 200 lines is on the screen in time.
 * Looks (every theme of `--themes`): each state of the editor at 390 to 1920 px stays inside the page, its text reaches
 * 4.5:1, its buttons have names, and on a phone they are 40 px high.
 *
 * pnpm exec tsx tools/lab/checks/comment-editor.mts <lab build> [--themes a,b | --themes none] [--no-work] [--out <dir>]
 */
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';

const PATH = '/blog/entry/159570';
const THEME = 'overclock-dark';
const TABS = 5;
const FORM = 'form[data-oc-editor-place]';
const NATIVE = '.comment:not(.comment-reply-prototype) > .comment-table form.commentReplyForm';
/** One key press may take this much script and layout, in ms: half a frame of a 60 Hz screen. */
const KEY_BUDGET_MS = 8;
const SLOW_KEY_BUDGET_MS = 16;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string' }, 'no-work': { type: 'boolean' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const themes = options.themes === 'none' ? [] : (options.themes?.split(',') ?? PALETTE_THEMES.map((theme) => theme.id));

/** Everything a comment can hold, and what an editor could spoil: signs of many scripts, spaces, long texts. */
const TEXTS: Readonly<Record<string, string>> = {
  'every mark':
    'First line\nsecond line, one Enter before it.\n\n**bold** _italic_ *star* ~~strike~~ `a < b && c > d`\n\n# H1\n### H3\n\n- one\n- two\n    - inner\n\n1. first\n2. second\n\n> quote\n\n[link](https://example.com) https://example.com/a_b_c\n\n![ ](https://example.com/none.png)\n\n[user:lab_member] @lab_member [problem:4A] [contest:4] [standings:4] [submission:1010182] [contest_time:4]\n\nInline $a_i < b_i$, $$$a_i < b_i$$$, $x = 10$ and $5.\n\n$$$$$$\\sum_{i=1}^{n} a_i^2$$$$$$\n\n~~~~~\n#include <bits/stdc++.h>\nint main() { return 0; } // **not bold** $x$\n~~~~~\n\n| n | time |\n|---|------|\n| 5 | 1 ms |\n\n<spoiler summary="Hint &amp; more">\nInside **bold** and $n^2$\n</spoiler>',
  'lists with code':
    '1. Step one\n\n    ~~~~~\n    for (int i = 0; i < n; i++)\n    ~~~~~\n\n2. Step two\n    - `x`\n        - deeper\n\n```cpp\nvector<int> a;\n```\n\n    four spaces\n\nAn open block:\n~~~~~\nint y;',
  HTML: '<b>b</b> <u>u</u> <sub>sub</sub> <center>center</center> <br> <hr>\n<font color="red">red</font> <details><summary>s</summary>d</details>\n<table><tr><td>cell</td></tr></table>\n<spoiler summary="a"><spoiler summary="b">nested</spoiler></spoiler>\n<spoiler summary="open">never closed',
  Cyrillic: 'Привет, это **проверка** и ещё одна строка.',
  Chinese: '你好，`代码`。 这是一条评论。',
  'right to left': 'مرحبا **بالعالم** 123 abc. שלום $$$x$$$.',
  emoji: '😀 👩‍💻 🇮🇳 é (one sign) é (two signs) ＡＢＣ',
  long: 'word $$$x_i$$$ '.repeat(334).slice(0, 5000),
  spaces: 'two spaces at the end  \nnext\n\n\n\nfour empty lines\n\ttab\n   ',
  'percent and plus': 'a+b & c=d %20 %u0041 \\ "quotes" \'single\' ; ? #',
};
/** Comments of the saved page that get replies. Named, because the bare site shows more links than Overclock. */
const REPLY_TO = ['comment-1410773', 'comment-1410781', 'comment-1410784'];
/** A comment whose first line has formulas. */
const WITH_FORMULAS = '1410800';
/** Every kind of saved page that has the editor. */
const FIELDS = ['/blog/entry/159436', PATH, '/edu/course/2'].flatMap((path) =>
  (['new', 'reply'] as const).map((place) => ({ path, place })),
);
const CODE =
  '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n;\n    cin >> n;\n    for (int i = 0; i < n; i++) {\n        cout << i;\n    }\n}';
const DRAWN =
  '<div class="ttypography"><p>The condition is about <strong>turning back</strong>.</p><pre><code>int x = 1;\n</code></pre><p><a href="/contest/4">Contest 4</a></p></div>';

type Answer =
  | { readonly body: unknown; readonly status?: number; readonly after?: number }
  | { readonly page: string; readonly status?: number }
  | 'none';
interface Call {
  readonly path: string;
  readonly body: string;
}
interface Desk {
  readonly page: Page;
  readonly calls: Call[];
  readonly answers: Record<string, Answer>;
  readonly dialogs: string[];
}

const LAUNCH = {
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
} as const;

const faults: string[] = [];
let judged = 0;
function rule(holds: boolean, words: string): void {
  judged += 1;
  if (!holds) faults.push(words);
}

const GOOD_ANSWERS: Readonly<Record<string, Answer>> = {
  '/data/comment-data': { body: { success: 'true', response: DRAWN } },
  '/data/checkMarkupTextDataPage': { body: { hasSourceCodeWithoutMarkup: 'false', isRussianComment: 'false' } },
  '/data/new-comment-reply': { body: { error__content: 'You are writing too often' } },
};

/** The three calls of the site's drafts script: a key once, a text when it changed, and the list. */
function draftAnswer(body: string | null): Answer {
  const action = new URLSearchParams(body ?? '').get('action');
  return { body: action === 'put' ? 'OK' : action === 'getKey' ? { publicKey: 'lab', key: 'lab' } : [] };
}

/**
 * The timers of the site's own scripts wait while `ocHoldSite` is true and run after it. The extension has its own
 * window, so its timers never wait. As text, because tsx adds a helper to a named function that the page does not have.
 */
const HOLDABLE_SITE_TIMERS = `(() => {
  if (!location.protocol.startsWith('http')) return;
  const late = [];
  const wrap = (start, once) => (work, wait, ...rest) => {
    if (typeof work !== 'function') return start(work, wait, ...rest);
    return start((...given) => {
      if (!window.ocHoldSite) work(...given);
      else if (once) late.push(() => work(...given));
    }, wait, ...rest);
  };
  window.setTimeout = wrap(window.setTimeout.bind(window), true);
  window.setInterval = wrap(window.setInterval.bind(window), false);
  window.ocReleaseSite = () => {
    window.ocHoldSite = false;
    for (const work of late.splice(0)) work();
  };
})()`;

async function openDesk(
  context: BrowserContext,
  theme: string | null,
  width = 1440,
  path = PATH,
  hasHoldableSite = false,
): Promise<Desk> {
  const calls: Call[] = [];
  const answers: Record<string, Answer> = { ...GOOD_ANSWERS };
  const dialogs: string[] = [];
  const prepare = async (tab: Page): Promise<void> => {
    await tab.setViewportSize({ width, height: width < 760 ? 844 : 900 });
    if (hasHoldableSite) await tab.addInitScript(HOLDABLE_SITE_TIMERS);
    tab.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(/\/data\//, async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      calls.push({ path: pathname, body: request.postData() ?? '' });
      const answer = answers[pathname] ?? (pathname === '/data/draft' ? draftAnswer(request.postData()) : { body: {} });
      if (answer === 'none') return route.abort('failed');
      if ('page' in answer)
        return route.fulfill({ status: answer.status ?? 200, contentType: 'text/html', body: answer.page });
      if (answer.after) await new Promise((resolve) => setTimeout(resolve, answer.after));
      return route
        .fulfill({
          status: answer.status ?? 200,
          contentType: 'application/json',
          body: JSON.stringify(answer.body),
        })
        .catch(() => undefined);
    });
  };
  if (theme) {
    const { page } = await openLabPage(context, path, theme, prepare);
    return { page, calls, answers, dialogs };
  }
  const page = await context.newPage();
  await prepare(page);
  await page.goto(`http://127.0.0.1:8787${path}`, { waitUntil: 'load' });
  return { page, calls, answers, dialogs };
}

const sent = ({ calls }: Desk, path: string): Call[] => calls.filter((call) => call.path === path);
const posts = (desk: Desk): number => sent(desk, '/data/new-comment-reply').length;
const text = (page: Page): Promise<string> => page.locator(`${NATIVE} textarea`).inputValue();
const button = (page: Page, name: string | RegExp) =>
  page
    .locator(`${FORM}, .oc-comment-waiting`)
    .getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
const postButton = (page: Page) => page.locator('.oc-comment-editor__go > button').first();
const previewButton = (page: Page) => page.locator('.oc-comment-editor__go > button').nth(1);

async function openForm(page: Page, place: 'new' | 'reply', at = 2): Promise<void> {
  const link =
    place === 'new'
      ? page.locator('a.new-root-comment')
      : page.locator(`.comment-table .reply a.${REPLY_TO[at] ?? ''}:visible`).last();
  await page.waitForFunction(() => {
    const { jQuery } = window as unknown as { jQuery?: { fn: { drafts?: unknown } } };
    return !!jQuery?.fn.drafts;
  });
  await link.click();
  await page.locator(`${NATIVE} textarea`).waitFor();
}
async function openEditor(page: Page, place: 'new' | 'reply', at = 2): Promise<void> {
  await page.waitForTimeout(700);
  await openForm(page, place, at);
  await page.locator(`${FORM} .oc-comment-editor__foot`).waitFor({ timeout: 15_000 });
}

/** Writes as a person does, in one step. */
async function write(page: Page, words: string): Promise<void> {
  await page.locator(`${NATIVE} textarea`).focus();
  await page.evaluate((inserted) => document.execCommand('insertText', false, inserted), words);
}
async function rewrite(page: Page, words: string): Promise<void> {
  await page.locator(`${NATIVE} textarea`).evaluate((box: HTMLTextAreaElement) => {
    box.select();
  });
  await write(page, words);
}

/** Presses Post, and "Post anyway" when the editor asks first. */
async function pressPost(page: Page): Promise<void> {
  await postButton(page).click();
  const anyway = button(page, 'Post anyway');
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
}

/** Fields whose value belongs to the browser and not to the comment. They must be there, whatever they hold. */
const steady = (body: string): string => body.replace(/\b(ftaa|bfaa|_tta|csrf_token)=[^&]*/g, '$1=*');

async function until(check: () => boolean | Promise<boolean>, limitMs = 8000): Promise<boolean> {
  const end = Date.now() + limitMs;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

async function requestsOf(desk: Desk, place: 'new' | 'reply', isOurs: boolean): Promise<Record<string, string>> {
  const { page } = desk;
  const bodies: Record<string, string> = {};
  if (isOurs) await openEditor(page, place);
  else await openForm(page, place);
  for (const locale of place === 'new' ? ['en', 'ru'] : ['en']) {
    if (place === 'new') {
      if (isOurs) await page.locator(`.oc-comment-editor__language[data-locale=${locale}]`).click();
      else await page.locator(`${NATIVE} input[name=locale][value=${locale}]`).check();
    }
    // The site asks whether the language is right; this answer agrees with every choice.
    desk.answers['/data/checkMarkupTextDataPage'] = {
      body: { hasSourceCodeWithoutMarkup: 'false', isRussianComment: String(locale === 'ru') },
    };
    for (const [name, words] of Object.entries(TEXTS)) {
      const seen = { previews: sent(desk, '/data/comment-data').length, posts: posts(desk) };
      await rewrite(page, words);
      await (isOurs ? previewButton(page) : page.locator(`${NATIVE} input.preview`)).click();
      await until(() => sent(desk, '/data/comment-data').length > seen.previews);
      if (isOurs) await pressPost(page);
      else {
        await page.waitForFunction(
          (form) => !document.querySelector<HTMLInputElement>(`${form} input[type=submit]`)?.disabled,
          NATIVE,
        );
        await page.locator(`${NATIVE} input[type=submit]`).click();
      }
      await until(() => posts(desk) > seen.posts);
      await page.waitForTimeout(isOurs ? 150 : 50);
      const key = `${place}, ${locale}, ${name}`;
      bodies[`${key}, preview`] = steady(
        sent(desk, '/data/comment-data')
          .slice(seen.previews)
          .map(({ body }) => body)
          .join('\n'),
      );
      bodies[`${key}, post`] = steady(
        sent(desk, '/data/new-comment-reply')
          .slice(seen.posts)
          .map(({ body }) => body)
          .join('\n'),
      );
    }
  }
  return bodies;
}

const bodiesOf = async (context: BrowserContext, isOurs: boolean): Promise<Record<string, string>> => {
  const places = ['new', 'reply'] as const;
  const bodies = await Promise.all(
    places.map(async (place) => requestsOf(await openDesk(context, isOurs ? THEME : null), place, isOurs)),
  );
  return Object.assign({}, ...bodies) as Record<string, string>;
};

function compareRequests(ours: Readonly<Record<string, string>>, site: Readonly<Record<string, string>>): void {
  for (const [name, body] of Object.entries(site)) {
    rule(body.includes('content='), `${name}: the bare site sent nothing`);
    const mine = ours[name] ?? '';
    const at = [...body].findIndex((sign, index) => mine[index] !== sign);
    rule(
      mine === body,
      `${name}: the request differs at sign ${at}: ours "${mine.slice(at, at + 60)}", the site "${body.slice(at, at + 60)}"`,
    );
  }
}

interface FailedAnswer {
  readonly name: string;
  readonly path?: string;
  readonly answer: Answer;
  readonly says: RegExp;
  readonly posts: number;
}
const FAILED: readonly FailedAnswer[] = [
  { name: 'refused', answer: { body: { error__content: 'Too often' } }, says: /Not posted\..*Too often/, posts: 1 },
  {
    name: 'error 500',
    answer: { body: {}, status: 500 },
    says: /We do not know whether your comment was posted/,
    posts: 1,
  },
  { name: 'no answer', answer: 'none', says: /No answer from Codeforces.*We do not know/, posts: 1 },
  { name: 'a page', answer: { page: '<html><form id="enterForm"></form></html>' }, says: /sent a page/, posts: 1 },
  {
    name: 'check has no answer',
    path: '/data/checkMarkupTextDataPage',
    answer: 'none',
    says: /Not posted\..*did not answer/,
    posts: 0,
  },
  {
    name: 'check sends a page',
    path: '/data/checkMarkupTextDataPage',
    answer: { page: '<html></html>' },
    says: /Not posted\..*signed out/,
    posts: 0,
  },
  {
    name: 'code without a block',
    path: '/data/checkMarkupTextDataPage',
    answer: { body: { hasSourceCodeWithoutMarkup: 'true', isRussianComment: 'false' } },
    says: /Not posted yet\..*outside a code block/,
    posts: 0,
  },
];

async function failedAnswer(context: BrowserContext, { name, path, answer, says, posts: wanted }: FailedAnswer) {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  desk.answers[path ?? '/data/new-comment-reply'] = answer;
  await openEditor(page, 'reply', 1);
  await rewrite(page, 'The words of this comment stay.');
  await postButton(page).click();
  const talk = page.locator('.oc-comment-editor__talk');
  const isSaid = await until(async () => says.test(await talk.innerText()));
  rule(isSaid, `${name}: the editor says "${await talk.innerText()}"`);
  rule((await text(page)) === 'The words of this comment stay.', `${name}: the text is gone`);
  rule(
    !(await page.locator(`${NATIVE} textarea`).evaluate((box: HTMLTextAreaElement) => box.readOnly)),
    `${name}: the text stays locked`,
  );
  await page.waitForTimeout(4000);
  rule(posts(desk) === wanted, `${name}: ${posts(desk)} posts and not ${wanted}`);
  await page.close();
}

/**
 * An answer that comes after 30 s (D300). `check`: the site has not sent the comment yet and does it with the late
 * answer. `post`: the comment itself is slow. `again`: the person looks and sends again while the check is still open.
 */
async function lateAnswer(context: BrowserContext, slow: 'check' | 'post' | 'again'): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  const after = 34_000;
  const id = await page.locator('.comment-table[commentId]').nth(3).getAttribute('commentId');
  const arrives = { newCommentWithId: `comment-${id ?? ''}` };
  const fine = { hasSourceCodeWithoutMarkup: 'false', isRussianComment: 'false' };
  desk.answers['/data/new-comment-reply'] = { body: arrives, ...(slow === 'post' && { after }) };
  if (slow !== 'post') desk.answers['/data/checkMarkupTextDataPage'] = { body: fine, after };
  await openEditor(page, 'reply', 1);
  await rewrite(page, `First words, ${slow}.`);
  await postButton(page).click();
  const talk = page.locator('.oc-comment-editor__talk');
  const isSaid = await until(async () => /We do not know/.test(await talk.innerText()), 32_000);
  rule(isSaid && !/Not posted/i.test(await talk.innerText()), `late ${slow}: it says "${await talk.innerText()}"`);
  if (slow === 'again') {
    desk.answers['/data/checkMarkupTextDataPage'] = { body: fine };
    await postButton(page).click();
    rule(await until(() => button(page, 'Post again').isVisible()), 'late again: Post does not look first');
    rule(posts(desk) === 0, 'late again: the look sends a post');
    await Promise.all([page.waitForEvent('load'), button(page, 'Post again').click()]);
    await page.waitForTimeout(6000);
  } else {
    const reload = page.waitForEvent('load', { timeout: 20_000 });
    await write(page, ` Later words, ${slow}.`);
    await reload;
    const waits = page.locator('.oc-comment-waiting', { hasText: `Later words, ${slow}.` });
    rule(await until(() => waits.isVisible()), `late ${slow}: the words after the press are gone`);
    rule(!(await waits.innerText()).includes('First words'), `late ${slow}: posted words wait too`);
  }
  rule(posts(desk) === 1, `late ${slow}: ${posts(desk)} posts and not 1`);
  await page.close();
}

async function onePost(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  desk.answers['/data/new-comment-reply'] = { body: { error__content: 'Late' }, after: 8000 };
  await openEditor(page, 'reply', 1);
  await rewrite(page, 'One comment.');
  await page.evaluate(() => {
    const post = document.querySelector<HTMLElement>('.oc-comment-editor__go > button');
    for (let press = 0; press < 5; press += 1) post?.click();
  });
  await page.locator(`${NATIVE} textarea`).focus();
  for (let press = 0; press < 4; press += 1) {
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForTimeout(500);
  }
  await page.locator('.comment-table .reply a[class^="comment-"]:visible').nth(4).click();
  rule((await page.locator(FORM).count()) === 1, 'Reply elsewhere closes a comment that is being sent');
  await page.waitForTimeout(1500);
  rule(
    /on its way, once|being sent/.test(await page.locator('.oc-comment-editor__talk').innerText()),
    'a slow Post says nothing',
  );
  await until(async () => /Late/.test(await page.locator('.oc-comment-editor__talk').innerText()));
  await page.waitForTimeout(1500);
  rule(posts(desk) === 1, `9 presses and a slow answer send ${posts(desk)} posts`);
  await page.close();
}

async function posted(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  const id = await page.locator('.comment-table[commentId]').nth(3).getAttribute('commentId');
  desk.answers['/data/new-comment-reply'] = { body: { newCommentWithId: `comment-${id ?? ''}` } };
  await openEditor(page, 'new');
  await rewrite(page, 'This one arrives.');
  await page.waitForTimeout(800);
  await Promise.all([page.waitForEvent('load'), postButton(page).click()]);
  const isMarked = await until(async () => (await page.locator('[data-oc-comment-posted]').count()) === 1);
  rule(isMarked, 'the new comment is not marked after the page loads again');
  await page.waitForTimeout(800);
  rule((await page.locator('.oc-comment-waiting').count()) === 0, 'a posted text still waits in the thread');
  rule(posts(desk) === 1, `a Post that succeeds sends ${posts(desk)} posts`);
  rule(desk.dialogs.length === 0, `leaving after a Post asks: ${desk.dialogs.join(' / ')}`);
  await page.close();
}

async function lookedFor(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  desk.answers['/data/new-comment-reply'] = 'none';
  await openEditor(page, 'reply', 1);
  await rewrite(page, 'Did this one arrive?');
  await postButton(page).click();
  await button(page, 'Look for it in the thread').click();
  const talk = page.locator('.oc-comment-editor__talk');
  rule(
    await until(async () => /It is not in the thread/.test(await talk.innerText())),
    `Look for it says "${await talk.innerText()}"`,
  );
  rule(posts(desk) === 1, `Look for it in the thread sends ${posts(desk)} posts`);
  await page.close();
}

/** A thread that does not load must not hold a text for ever, and a later text is never taken for the one that was sent. */
async function postedAnyway(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  const talk = page.locator('.oc-comment-editor__talk');
  const says = async (words: RegExp, name: string): Promise<void> => {
    rule(
      await until(async () => words.test(await talk.innerText())),
      `${name}: the editor says "${await talk.innerText()}"`,
    );
  };
  desk.answers['/data/new-comment-reply'] = 'none';
  await openEditor(page, 'reply', 1);
  await rewrite(page, 'This one was sent.');
  await postButton(page).click();
  await says(/We do not know/, 'a post without an answer');
  await rewrite(page, 'Something else for this place.');
  await page.reload({ waitUntil: 'load' });
  await page.locator('.oc-comment-waiting').getByRole('button', { name: 'Continue' }).click();
  await says(/You sent another text here before/, 'another text after a reload');
  rule((await text(page)) === 'Something else for this place.', `after a reload the box holds "${await text(page)}"`);
  await page.route(
    ({ pathname }) => pathname === PATH,
    (route) => (route.request().resourceType() === 'document' ? route.fallback() : route.abort('failed')),
  );
  await postButton(page).click();
  await says(/The thread did not load/, 'a thread that does not load');
  rule(posts(desk) === 1, `a look that fails sends ${posts(desk)} posts`);
  rule(/can stand there twice/.test(await talk.innerText()), 'Post anyway does not say that it can stand there twice');
  const names = await talk.getByRole('button').allInnerTexts();
  rule(names.join() === 'Look again,Post anyway', `after a look that fails the buttons are ${names.join()}`);
  await button(page, 'Post anyway').click();
  rule(await until(() => posts(desk) === 2), `Post anyway: ${posts(desk)} posts`);
  await page.close();
}

/** What a look finds: the sent text among the drawn comments, or a new comment with other words. */
async function foundInThread(context: BrowserContext): Promise<void> {
  const sent = 'Use **two pointers**, see `a < b`:\n\n1. sort\n1. walk\n\nand $$$n^2$$$ is too slow.';
  const drawn =
    '<p>Use <strong>two pointers</strong>, see <code>a &lt; b</code>:</p><ol><li>sort</li><li>walk</li></ol><p>and $$$n^2$$$ is too slow.</p>';
  for (const [words, says, moves] of [
    [drawn, /It is there\. Your comment arrived/, true],
    ['<p>Written in another tab.</p>', /We cannot tell whether it is the text you sent/, false],
  ] as const) {
    await forgetTexts(context);
    const desk = await openDesk(context, THEME);
    const { page } = desk;
    desk.answers['/data/new-comment-reply'] = 'none';
    await openEditor(page, 'reply', 1);
    await rewrite(page, sent);
    const place = (await page.locator(`${FORM} [name="commentId"]`).inputValue()).replace('comment-', '');
    await pressPost(page);
    const talk = page.locator('.oc-comment-editor__talk');
    await until(async () => /We do not know/.test(await talk.innerText()));
    await page.route(
      ({ pathname }) => pathname === PATH,
      async (route) => {
        if (route.request().resourceType() === 'document') return route.fallback();
        const response = await route.fetch();
        const body = await page.evaluate(
          ([html = '', parent = '', content = '']) => {
            const loaded = new DOMParser().parseFromString(html, 'text/html');
            const handle = document.querySelector('.lang-chooser a[href^="/profile/"]')?.textContent.trim() ?? '';
            const answered = loaded.querySelector(`.comment-table[commentId="${parent}"]`)?.closest('.comment');
            const model = [...loaded.querySelectorAll('.comment')].find((one) => !one.querySelector('ul .comment'));
            const added = model?.cloneNode(true) as HTMLElement;
            for (const table of added.querySelectorAll('.comment-table')) table.setAttribute('commentId', '999999999');
            for (const link of added.querySelectorAll('a.rated-user')) link.textContent = handle;
            const text =
              added.querySelector('.comment-content .ttypography') ?? added.querySelector('.comment-content');
            if (text) text.innerHTML = content;
            const box = loaded.createElement('ul');
            box.className = `comment-${parent}`;
            const item = loaded.createElement('li');
            item.append(added);
            box.append(item);
            answered?.append(box);
            return loaded.documentElement.outerHTML;
          },
          [await response.text(), place, words],
        );
        return route.fulfill({ response, body });
      },
    );
    await button(page, 'Look for it in the thread').click();
    rule(await until(async () => says.test(await talk.innerText())), `a look says "${await talk.innerText()}"`);
    rule(posts(desk) === 1, `a look sends ${posts(desk)} posts`);
    if (options.out) await page.screenshot({ path: join(options.out, `look-${moves ? 'found' : 'uncertain'}.png`) });
    rule((await text(page)) === sent, `after the look the box holds "${await text(page)}"`);
    await page.close();
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const keys = await worker.evaluate<string[]>('chrome.storage.local.get(null).then(Object.keys)');
    rule(
      keys.some((key) => key.startsWith('olderComment:')) === moves,
      `a look that ${moves ? 'finds' : 'cannot tell'}: ${keys.filter((key) => /Comment:/.test(key)).join(', ')}`,
    );
  }
}

async function keptTexts(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  const waiting = page.locator('.oc-comment-waiting');
  await openEditor(page, 'new');
  await rewrite(page, 'The first text waits.');
  await openForm(page, 'reply', 1);
  await waiting
    .first()
    .waitFor({ timeout: 5000 })
    .catch(() => undefined);
  rule((await waiting.count()) === 1, 'Reply elsewhere loses the text of the first form');
  await page.locator(`${FORM} .oc-comment-editor__foot`).waitFor();
  await rewrite(page, 'The second text waits too.');
  await button(page, 'Cancel').click();
  await until(async () => (await waiting.count()) === 2);
  rule((await waiting.count()) === 2, 'Cancel loses the text');
  await button(page, 'Undo').click();
  await page.locator(`${FORM} .oc-comment-editor__foot`).waitFor();
  rule((await text(page)) === 'The second text waits too.', `Undo after Cancel opens "${await text(page)}"`);
  await rewrite(page, 'The second text, longer.');
  // At once, so the pause that saves has not passed.
  await page.reload({ waitUntil: 'load' });
  await until(async () => (await waiting.count()) === 2);
  const words = (await waiting.allInnerTexts()).join(' ');
  rule(
    words.includes('The first text waits') && words.includes('The second text, longer'),
    `after a reload this waits: ${words}`,
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const place = await page.evaluate(() => {
      const row = document.querySelector('a.new-root-comment')?.parentElement?.parentElement;
      const box = row?.parentElement?.querySelector(':scope > .oc-comment-waiting, :scope > div > .oc-comment-waiting');
      if (!row || !box) return null;
      const [head, own] = [row.getBoundingClientRect(), box.getBoundingClientRect()];
      return { gap: own.top - head.bottom, left: own.left - head.left, right: head.right - own.right };
    });
    rule(
      !!place && place.gap >= 4 && Math.abs(place.left) <= 1 && Math.abs(place.right) <= 1,
      `at ${width} px a new comment that waits is not under the title in the full width: ${JSON.stringify(place)}`,
    );
  }
  rule(posts(desk) === 0, 'texts that wait were posted');
  await page.close();
}

/** Tabs that close in the same moment, right after the last letter. */
async function tabsThatClose(context: BrowserContext): Promise<void> {
  const places = [...REPLY_TO.map((_, at) => ['reply', at] as const), ['new', 0] as const];
  const desks = await Promise.all(
    places.map(async ([place, at]) => {
      const { page } = await openDesk(context, THEME);
      await openEditor(page, place, at);
      return page;
    }),
  );
  await Promise.all(desks.map((page, at) => write(page, `Text of tab ${at}.`)));
  await Promise.all(desks.map((page) => page.close({ runBeforeUnload: true })));
  await until(() => desks.every((page) => page.isClosed()));
  const { page } = await openDesk(context, THEME);
  const waiting = page.locator('.oc-comment-waiting');
  await until(async () => (await waiting.count()) === desks.length);
  const words = (await waiting.allInnerTexts()).join(' ');
  for (const at of desks.keys())
    rule(words.includes(`Text of tab ${at}.`), `tab ${at} of 4 that close at once loses its text`);
  await page.close();
}

/** One reply written in two tabs: each keeps its own words, and a Post in one leaves the text of the other. */
async function twoTabs(context: BrowserContext): Promise<void> {
  const one = await openDesk(context, THEME);
  const two = await openDesk(context, THEME);
  await Promise.all([openEditor(one.page, 'reply', 1), openEditor(two.page, 'reply', 1)]);
  for (const part of ['Words ', 'that go ', 'on.']) {
    await write(one.page, part);
    await write(two.page, part.toUpperCase());
    await one.page.waitForTimeout(700);
  }
  await button(one.page, 'Cancel').click();
  await one.page.locator('.oc-comment-waiting').first().waitFor();
  await button(one.page, 'Undo').click();
  await one.page.locator(`${FORM} .oc-comment-editor__foot`).waitFor();
  rule((await text(one.page)) === 'Words that go on.', `Undo in the first of two tabs opens "${await text(one.page)}"`);
  await button(one.page, 'Drafts').click();
  const drafts = one.page.locator('.oc-comment-editor__drafts');
  await drafts.waitFor({ timeout: 5000 }).catch(() => undefined);
  const listed = await drafts.innerText().catch(() => '');
  rule(listed.includes('WORDS THAT GO ON.'), `Drafts of the first tab do not show the text of the second: ${listed}`);
  const id = await one.page.locator('.comment-table[commentId]').nth(3).getAttribute('commentId');
  one.answers['/data/new-comment-reply'] = { body: { newCommentWithId: `comment-${id ?? ''}` } };
  await Promise.all([one.page.waitForEvent('load'), postButton(one.page).click()]);
  const waiting = one.page.locator('.oc-comment-waiting');
  await until(async () => (await waiting.count()) === 1);
  const words = (await waiting.allInnerTexts()).join(' ');
  rule(words.includes('WORDS THAT GO ON.'), `after a Post in one tab, this waits of the other: "${words}"`);
  rule(!words.includes('Words that go on.'), 'the posted text of two tabs still waits');
  rule((await text(two.page)) === 'WORDS THAT GO ON.', 'the second tab lost the words on its screen');
  rule(posts(one) === 1 && posts(two) === 0, `two tabs send ${posts(one)} and ${posts(two)} posts`);
  await Promise.all([one.page.close(), two.page.close()]);
}

/** What the site's own drafts script sends over the same steps: open, write, wait, write, wait. */
async function draftCalls(context: BrowserContext, isOurs: boolean): Promise<string[]> {
  const desk = await openDesk(context, isOurs ? THEME : null);
  const { page } = desk;
  await (isOurs ? openEditor(page, 'reply', 1) : openForm(page, 'reply', 1));
  const puts = (): number => sent(desk, '/data/draft').filter(({ body }) => body.includes('action=put')).length;
  for (const words of ['The first words.', 'Other words, **later**.']) {
    const seen = puts();
    await rewrite(page, words);
    await until(() => puts() > seen, 12_000);
  }
  await page.waitForTimeout(11_000);
  const calls = sent(desk, '/data/draft').map(({ body }) => steady(body));
  await page.close();
  return calls;
}

function compareDrafts(ours: readonly string[], site: readonly string[]): void {
  console.log(`requests of the drafts script: ${ours.length} with the editor, ${site.length} without`);
  rule(
    site.some((body) => body.includes('action=put')),
    'the bare site saved no draft',
  );
  rule(ours.length <= site.length, `${ours.length} draft requests with the editor, ${site.length} without`);
  const saved = (calls: readonly string[]): string => calls.filter((body) => body.includes('action=put')).join('\n');
  rule(saved(ours) === saved(site), `the saved drafts differ: ${saved(ours)} and not ${saved(site)}`);
}

async function quotes(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  await openEditor(page, 'reply', 1);
  // A text of another part of this check may wait in the same place.
  await rewrite(page, '');
  const quoteAll = page.locator('.oc-comment-editor__who').getByRole('button', { name: 'Quote', exact: true });
  await quoteAll.click();
  rule(
    (await text(page)) === '> Thanks for the Fast Editorial !!\n\n',
    `Quote gives ${JSON.stringify(await text(page))}`,
  );
  await page.keyboard.type('Yes.');
  rule((await text(page)).endsWith('!!\n\nYes.'), 'after Quote the caret is not under the quote');
  await page.waitForFunction(
    (id) => !!document.querySelector(`.comment-table[commentId="${id}"] .MathJax`),
    WITH_FORMULAS,
  );
  const handle = await page.evaluate((id) => {
    const tables = [...document.querySelectorAll(`.comment-table[commentId="${id}"]`)];
    const words = tables.map((table) => table.querySelector('.comment-content p')).find((part) => part);
    if (!words) return '';
    words.setAttribute('data-lab-quoted', '');
    words.scrollIntoView({ block: 'center' });
    return tables.map((table) => table.querySelector('a.rated-user')?.textContent.trim()).find(Boolean) ?? '';
  }, WITH_FORMULAS);
  // With the mouse, as a person does: the text box loses the focus and must keep its caret.
  await page.locator('[data-lab-quoted]').click({ clickCount: 3, position: { x: 12, y: 8 } });
  const quotePart = page.locator('.oc-comment-quote');
  await quotePart.waitFor();
  rule(
    (await quotePart.innerText()) === 'Quote in your reply',
    `the Quote button says "${await quotePart.innerText()}"`,
  );
  await quotePart.click();
  const written = await text(page);
  rule(
    written.includes(`> [user:${handle}]: D can be solved in $$$`),
    `Quote of a part gives ${JSON.stringify(written)}`,
  );
  rule(
    written.includes('\\cdot') && !/[\u{1d400}-\u{1d7ff}]/u.test(written),
    `Quote spoils a formula: ${JSON.stringify(written)}`,
  );
  rule(
    written.startsWith('> Thanks for the Fast Editorial !!\n\nYes.\n\n> [user:'),
    `Quote of a part loses words: ${JSON.stringify(written)}`,
  );
  rule(await quotePart.isHidden(), 'the Quote button stays after a press');
  await page.evaluate(() =>
    getSelection()?.selectAllChildren(document.querySelector('.comment-table .info') ?? document.body),
  );
  await page.waitForTimeout(300);
  rule(await quotePart.isHidden(), 'words outside of a comment bring the Quote button');
  rule(posts(desk) === 0, 'Quote posts');
  await page.close();
}

async function handles(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  const { keyboard } = page;
  await openEditor(page, 'new');
  const box = page.locator(`${NATIVE} textarea`);
  const list = page.locator('.oc-comment-people');
  const options = list.getByRole('option');
  const before = desk.calls.length;
  await rewrite(page, '');
  await keyboard.type('Same as @');
  rule(await until(() => list.isVisible()), '@ opens no list');
  rule((await options.count()) === 6, `@ shows ${await options.count()} people of the thread`);
  await keyboard.press('Enter');
  rule((await text(page)) === 'Same as @\n', 'Enter under @ without a letter makes no new line');
  await keyboard.press('Backspace');
  await keyboard.type('pomme');
  const first = (await options.first().innerText()).trim();
  rule(first.toLowerCase().startsWith('pomme'), `@pomme shows ${first} first`);
  rule(
    (await box.getAttribute('aria-activedescendant')) === (await options.first().getAttribute('id')),
    'a screen reader does not hear the chosen handle',
  );
  await keyboard.press('Enter');
  rule((await text(page)) === `Same as [user:${first}]`, `Enter in the list gives ${JSON.stringify(await text(page))}`);
  rule(!(await list.isVisible()), 'the list stays after a choice');
  await keyboard.press('ControlOrMeta+z');
  rule((await text(page)) === 'Same as @pomme', `Undo of a handle gives ${JSON.stringify(await text(page))}`);
  await keyboard.press('Escape');
  await keyboard.type('T');
  rule(!(await list.isVisible()), 'the list opens again after Escape');
  await rewrite(page, '');
  await keyboard.type('Hi @');
  await keyboard.press('ArrowDown');
  await keyboard.press('ArrowDown');
  const second = (await options.nth(1).innerText()).trim();
  await keyboard.press('Tab');
  rule((await text(page)) === `Hi [user:${second}]`, `two arrows and Tab give ${JSON.stringify(await text(page))}`);
  await rewrite(page, '~~~~~\n@');
  rule(!(await list.isVisible()), '@ in code opens the list');
  const asked = [...new Set(desk.calls.slice(before).map(({ path }) => path))].filter(
    // The site asks for the second one by itself every few seconds, and counts the page view 5 seconds after its load.
    (path) => !['/data/draft', '/data/update-online', '/data/apv'].includes(path),
  );
  rule(asked.length === 0, `the list of handles asks the site for ${asked.join(', ')}`);
  rule(posts(desk) === 0, 'the list of handles posts');
  await page.close();
}

/** Keys during a composition belong to the input method. A Russian layout has the same shortcuts as a Latin one. */
async function inputMethods(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  await openEditor(page, 'new');
  const session = await context.newCDPSession(page);
  const press = async (key: string, code: string, keyCode: number, modifiers = 0): Promise<void> => {
    const common = { key, code, modifiers, windowsVirtualKeyCode: keyCode };
    await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...common });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', ...common });
  };
  const compose = (words: string) =>
    session.send('Input.imeSetComposition', { text: words, selectionStart: words.length, selectionEnd: words.length });
  const [ctrl, meta, shift] = [2, 4, 8];
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { ocStopped: seen });
    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented) seen.push(event.key);
    });
  });
  await rewrite(page, '- 第一 @');
  await compose('ni hao');
  for (const modifiers of [0, shift, ctrl, meta]) {
    for (const [key, code] of [
      ['Enter', 'Enter'],
      ['Tab', 'Tab'],
      ['Escape', 'Escape'],
      ['b', 'KeyB'],
      ['ArrowDown', 'ArrowDown'],
    ] as const)
      await press(key, code, 229, modifiers);
  }
  const during = await text(page);
  rule(during === '- 第一 @ni hao', `keys during a composition give ${JSON.stringify(during)}`);
  const stopped = await page.evaluate(() => (window as unknown as { ocStopped: string[] }).ocStopped);
  rule(stopped.length === 0, `keys during a composition are taken: ${stopped.join(', ')}`);
  rule(!(await page.locator('.oc-comment-people').isVisible()), 'the list of handles opens during a composition');
  await compose('');
  await rewrite(page, '- 第一');
  await compose('nihao');
  await session.send('Input.insertText', { text: '你好' });
  rule((await text(page)) === '- 第一你好', `a composition gives ${JSON.stringify(await text(page))}`);
  await page.keyboard.press('Enter');
  rule((await text(page)) === '- 第一你好\n- ', 'Enter after a composition does not go on with the list');
  rule(sent(desk, '/data/comment-data').length === 0, 'keys during a composition ask for a preview');
  const isMac = await page.evaluate(() => /mac/i.test(navigator.platform));
  const main = isMac ? meta : ctrl;
  for (const [key, code, keyCode, modifiers, wanted] of [
    ['и', 'KeyB', 66, main, '**слово**'],
    ['ш', 'KeyI', 73, main, '_слово_'],
    ['у', 'KeyE', 69, main, '`слово`'],
    ['и', 'KeyB', 66, ctrl, '**слово**'],
    ['У', 'KeyE', 69, main | shift, '~~~~~\nслово\n~~~~~\n'],
  ] as const) {
    await rewrite(page, 'слово');
    await page.locator(`${NATIVE} textarea`).selectText();
    await press(key, code, keyCode, modifiers);
    rule((await text(page)) === wanted, `${code} on a Russian layout gives ${JSON.stringify(await text(page))}`);
  }
  rule(posts(desk) === 0, 'an input method posts');
  await page.close();
}

async function flaggedOff(name: string): Promise<void> {
  const lab = await launchLab({ ...LAUNCH, extension: true, flags: { off: [name], theme: THEME } });
  try {
    const desk = await openDesk(lab.context, THEME);
    const { page } = desk;
    await page.waitForTimeout(700);
    await openForm(page, 'reply', 1);
    await page.waitForTimeout(1200);
    rule((await page.locator(`${FORM}, .oc-comment-editor__foot`).count()) === 0, `${name} off: the editor is there`);
    rule(
      (await page.evaluate(() =>
        performance.getEntriesByType('resource').some(({ name: address }) => address.includes('comment-editor')),
      )) === false,
      `${name} off: the editor script is loaded`,
    );
    await page.locator(`${NATIVE} textarea`).fill('Words in the form of the site.');
    await page.locator(`${NATIVE} input.preview`).click();
    rule(await until(() => sent(desk, '/data/comment-data').length === 1), `${name} off: the native Preview is dead`);
    await page.locator(`${NATIVE} input[type=submit]`).click();
    rule(await until(() => posts(desk) === 1), `${name} off: the native Post sends ${posts(desk)}`);
    await page.close();
  } finally {
    await lab.close();
  }
}

async function keysAndUndo(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  await openEditor(page, 'new');
  const box = page.locator(`${NATIVE} textarea`);
  const { keyboard } = page;
  const is = async (wanted: string, name: string): Promise<void> => {
    const seen = await text(page);
    rule(seen === wanted, `${name} gives ${JSON.stringify(seen)}`);
  };
  await rewrite(page, 'word');
  await box.selectText();
  await keyboard.press('ControlOrMeta+b');
  await is('**word**', 'bold');
  await keyboard.press('ControlOrMeta+z');
  await is('word', 'Undo of bold');
  await box.selectText();
  await keyboard.press('ControlOrMeta+i');
  await is('_word_', 'italic');
  await keyboard.press('ControlOrMeta+z');
  await box.selectText();
  await keyboard.type('$$$');
  await is('$$$word$$$', 'three $ over a selection');
  await rewrite(page, '- one');
  await keyboard.press('Enter');
  await is('- one\n- ', 'Enter in a list');
  await keyboard.press('Enter');
  await is('- one\n', 'Enter in an empty item');
  await rewrite(page, '~~~~~\nint x;');
  await keyboard.press('Tab');
  rule(
    (await text(page)).startsWith('~~~~~\n    int x;') || (await text(page)) === '~~~~~\nint x;    ',
    `Tab in code gives ${JSON.stringify(await text(page))}`,
  );
  await keyboard.press('Escape');
  await keyboard.press('Tab');
  rule(!(await box.evaluate((node) => node === document.activeElement)), 'Escape and Tab do not leave the text');
  await rewrite(page, '');
  await page.evaluate((code) => {
    const data = new DataTransfer();
    data.setData('text/plain', code);
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
    document.execCommand('insertText', false, code);
  }, CODE);
  rule(
    await until(async () => /looks like code/.test(await page.locator('.oc-comment-editor__talk').innerText())),
    'pasted code brings no offer',
  );
  await is(CODE, 'a paste of code');
  await keyboard.press('Tab');
  await is(`~~~~~\n${CODE}\n~~~~~\n`, 'the offer for pasted code');
  await keyboard.press('ControlOrMeta+z');
  await is(CODE, 'Undo of the code block');
  await rewrite(page, 'one line');
  await box.focus();
  await keyboard.press('Alt+F10');
  rule(
    await page.evaluate(() => !!document.activeElement?.closest('.oc-comment-editor__tools')),
    'Alt F10 does not reach the tools',
  );
  await keyboard.press('ArrowRight');
  rule(
    (await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.tool)) === 'italic',
    'an arrow does not go to the next tool',
  );
  await box.focus();
  await keyboard.press('Alt+Enter');
  rule(await until(() => sent(desk, '/data/comment-data').length === 1), 'Alt Enter asks for no preview');
  rule(await until(() => page.locator(`${NATIVE} .previewBody strong`).isVisible()), 'the preview is not shown');
  // At most one preview in three seconds, however often it is asked for.
  for (let press = 0; press < 5; press += 1) {
    await write(page, 'x');
    await keyboard.press('Alt+Enter');
  }
  await page.waitForTimeout(3600);
  rule(
    sent(desk, '/data/comment-data').length <= 3,
    `6 presses ask for ${sent(desk, '/data/comment-data').length} previews in 4 s`,
  );
  rule(
    (await page.locator(`${FORM} svg`).count()) === 0,
    'an svg stands in the form, on which a script of the site stops',
  );
  rule(posts(desk) === 0, 'keys that write also post');
  await page.close();
}

/** Two errors on purpose: names of fields hide methods of the form, for the extension too. */
async function broken(context: BrowserContext, when: 'at the start' | 'later'): Promise<void> {
  const desk = await openDesk(context, THEME);
  const { page } = desk;
  const breakForm = (method: string): Promise<void> =>
    page.evaluate(
      ([selector, name]) => {
        for (const form of document.querySelectorAll(selector)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.className = 'on-purpose';
          input.name = name;
          form.insertAdjacentElement('beforeend', input);
        }
      },
      [when === 'later' ? NATIVE : 'form.commentReplyForm', method] as const,
    );
  if (when === 'later') {
    await openEditor(page, 'reply', 1);
    await rewrite(page, 'Words before the error.');
    await page.waitForTimeout(700);
    await breakForm('querySelector');
    await button(page, 'Drafts').click();
    await button(page, 'Open its list').click();
  } else {
    await breakForm('append');
    await page.waitForTimeout(700);
    await openForm(page, 'reply', 1);
    await page.waitForTimeout(700);
    await page.locator(`${NATIVE} textarea`).fill('Words before the error.');
  }
  rule(await until(async () => (await page.locator(FORM).count()) === 0), `an error ${when}: the face stays`);
  rule(
    (await page.locator(`${NATIVE} [class^="oc-"], [data-oc-editor-part]`).count()) === 0,
    `an error ${when}: parts of the face stay`,
  );
  rule((await text(page)) === 'Words before the error.', `an error ${when}: the text is gone`);
  await page.evaluate(() => {
    for (const input of document.querySelectorAll('.on-purpose')) input.remove();
  });
  rule(
    await until(() => page.locator(`${NATIVE} .drafts-show-drafts`).isVisible()),
    `an error ${when}: the native Drafts stays hidden`,
  );
  await page.locator(`${NATIVE} input.preview`).click();
  rule(
    await until(() => sent(desk, '/data/comment-data').length === 1),
    `an error ${when}: the native Preview is dead`,
  );
  await page.locator(`${NATIVE} input[type=submit]`).click();
  rule(await until(() => posts(desk) === 1), `an error ${when}: the native Post is dead`);
  await page.close();
}

async function setEditor(context: BrowserContext, isOn: boolean): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    `chrome.storage.sync.get('settings').then((stored) => chrome.storage.sync.set({ settings: { ...stored.settings, commentEditor: ${String(isOn)} } }))`,
  );
}

async function forgetTexts(context: BrowserContext): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    `chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((key) => /^(kept|older)Comment:/.test(key))))`,
  );
}

async function switchedOff(context: BrowserContext): Promise<void> {
  const { page } = await openDesk(context, THEME);
  await openEditor(page, 'reply', 1);
  await rewrite(page, 'Switched off while writing.');
  await setEditor(context, false);
  rule(
    await until(async () => (await page.locator(FORM).count()) === 0),
    'the setting does not give the native form back',
  );
  rule(
    await page.locator(`${NATIVE} input[type=submit]`).isVisible(),
    'the native Post is not seen with the setting off',
  );
  rule((await text(page)) === 'Switched off while writing.', 'the setting loses the text');
  await setEditor(context, true);
  rule(await until(async () => (await page.locator(FORM).count()) === 1), 'the setting does not bring the editor back');
  await page.close();
}

async function boxesAndSpeed(context: BrowserContext): Promise<void> {
  const { page } = await openDesk(context, THEME);
  await openEditor(page, 'reply', 2);
  const confining = await page.locator(FORM).evaluate((form) => {
    const found: string[] = [];
    for (let box = form.parentElement; box; box = box.parentElement) {
      const style = getComputedStyle(box);
      const plain: Record<string, readonly string[]> = {
        transform: ['none'],
        translate: ['none'],
        rotate: ['none'],
        scale: ['none'],
        perspective: ['none'],
        filter: ['none'],
        'backdrop-filter': ['none'],
        contain: ['none', 'style'],
        'content-visibility': ['visible'],
        'will-change': ['auto', 'opacity', 'scroll-position'],
      };
      for (const [name, allowed] of Object.entries(plain)) {
        const value = style.getPropertyValue(name);
        if (!allowed.includes(value)) found.push(`${box.tagName}.${box.className} ${name}: ${value}`);
      }
    }
    return found;
  });
  rule(confining.length === 0, `boxes around the form confine a fixed child: ${confining.join(' / ')}`);
  await rewrite(
    page,
    Array.from({ length: 200 }, (_, line) => `Line ${line} with some words and $$$x_${line}$$$`).join('\n'),
  );
  await page.waitForTimeout(900);
  const session = await context.newCDPSession(page);
  await session.send('Performance.enable');
  const work = async (): Promise<number> => {
    const { metrics } = await session.send('Performance.getMetrics');
    const of = (name: string): number => metrics.find((metric) => metric.name === name)?.value ?? 0;
    return (of('ScriptDuration') + of('LayoutDuration') + of('RecalcStyleDuration')) * 1000;
  };
  const before = await work();
  const keys = 40;
  await page.keyboard.type('a'.repeat(keys), { delay: 30 });
  const perKey = ((await work()) - before) / keys;
  rule(perKey <= KEY_BUDGET_MS, `a key in 200 lines takes ${perKey.toFixed(1)} ms of script and layout`);
  console.log(`a key in 200 lines: ${perKey.toFixed(1)} ms of script, style and layout`);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    const times: number[] = [];
    Object.assign(window, { ocKeyTimes: times });
    document.addEventListener(
      'keydown',
      ({ timeStamp }) => {
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => times.push(performance.now() - timeStamp);
          port2.postMessage(null);
        });
      },
      true,
    );
  });
  const beforeSlow = await work();
  await page.keyboard.type('a'.repeat(keys), { delay: 60 });
  const perSlowKey = ((await work()) - beforeSlow) / keys;
  const times = await page.evaluate(() => (window as unknown as { ocKeyTimes: number[] }).ocKeyTimes);
  const middle = times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0;
  await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(
    `with a processor 4 times slower: ${perSlowKey.toFixed(1)} ms of work, ${middle.toFixed(1)} ms from key to picture`,
  );
  rule(perSlowKey <= SLOW_KEY_BUDGET_MS, `a key on a processor 4 times slower takes ${perSlowKey.toFixed(1)} ms`);
  for (const width of [390, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator(`${NATIVE} textarea`).evaluate((box) => {
      scrollTo(0, box.getBoundingClientRect().top + scrollY + 1500);
    });
    await page.waitForTimeout(400);
    const seen = await page.evaluate(() =>
      ['[data-tool=bold]', '.oc-comment-editor__go > button'].every((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        const at = box && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return !!at?.closest(selector);
      }),
    );
    rule(seen, `in the middle of 200 lines at ${width} px the tools or Post are off the screen`);
  }
  await page.close();
}

/**
 * One Undo takes back a run of letters, whatever the editor shows meanwhile. Chrome ends a run when a node leaves the
 * page. The site's own clock and push script do that too, with Overclock off as well. On a busy machine they cut every
 * run, so the site's timers wait while the letters go in, and a run that something else of the site cuts is typed
 * again; the editor itself may never take a node out.
 */
async function undoRuns(context: BrowserContext): Promise<void> {
  const desk = await openDesk(context, THEME, 1440, PATH, true);
  const { page } = desk;
  const { keyboard } = page;
  await openEditor(page, 'new');
  await page.evaluate((form) => {
    const gone = { ours: [] as string[], site: 0 };
    Object.assign(window, { ocGone: gone });
    new MutationObserver((records) => {
      for (const { target, removedNodes } of records) {
        if (!removedNodes.length) continue;
        const node = target instanceof Element ? target : target.parentElement;
        const names = [node, ...removedNodes].map((one) => (one instanceof Element ? one.className : ''));
        if (node?.closest(form) || names.some((name) => String(name).includes('oc-')))
          gone.ours.push(names.join(' < ') || 'a node of the form');
        else gone.site += 1;
      }
    }).observe(document, { childList: true, subtree: true });
  }, FORM);
  const goneNodes = () =>
    page.evaluate(() => {
      const { ocGone } = window as unknown as { ocGone: { ours: string[]; site: number } };
      const seen = { ...ocGone };
      Object.assign(ocGone, { ours: [], site: 0 });
      return seen;
    });
  const run = 'hello world again';
  const undoes = async (name: string, before: string, words = run): Promise<void> => {
    const box = page.locator(`${NATIVE} textarea`);
    for (let round = 0; round < 12; round += 1) {
      // Otherwise Chrome joins the typing to the edit before it, in a bare text box too.
      await box.blur();
      await box.focus();
      await page.evaluate('window.ocHoldSite = true');
      await goneNodes();
      await keyboard.type(words, { delay: 25 });
      const typed = await text(page);
      const { ours, site } = await goneNodes();
      rule(typed === before + words, `${name}: typing gives ${JSON.stringify(typed)}`);
      rule(ours.length === 0, `${name}: the editor takes out ${[...new Set(ours)].join(', ')}`);
      await keyboard.press('ControlOrMeta+z');
      const left = await text(page);
      await page.evaluate('window.ocReleaseSite()');
      if (site === 0) {
        rule(left === before, `${name}: one Undo leaves ${JSON.stringify(left)}`);
        return;
      }
      rule(typed.startsWith(left) && left.startsWith(before), `${name}: a cut run leaves ${JSON.stringify(left)}`);
      for (let step = 0; step < 6 && (await text(page)) !== before; step += 1) await keyboard.press('ControlOrMeta+z');
      rule((await text(page)) === before, `${name}: Undo of a cut run ends at ${JSON.stringify(await text(page))}`);
    }
    rule(false, `${name}: the site cut every run, so nothing is proved`);
  };
  await rewrite(page, '');
  await undoes('an empty box', '');
  await rewrite(page, 'Words. ');
  await page.waitForTimeout(700);
  await undoes('after a save', 'Words. ');
  await previewButton(page).click();
  await until(() => page.locator(`${NATIVE} .previewBody strong`).isVisible());
  await page.locator(`${NATIVE} textarea`).focus();
  await undoes('with a preview', 'Words. ');
  await rewrite(page, `${CODE}\n\n`);
  await until(async () => /look like code/.test(await page.locator('.oc-comment-editor__talk').innerText()));
  await undoes('with a warning', `${CODE}\n\n`);
  await rewrite(page, 'Same as ');
  await undoes('with the list of handles', 'Same as ', '@pommet');
  await rewrite(page, '~~~~~\nint main() {\n    ');
  await keyboard.type('}');
  rule((await text(page)).endsWith('{\n}'), `a closing brace gives ${JSON.stringify(await text(page))}`);
  await keyboard.press('ControlOrMeta+z');
  rule((await text(page)).endsWith('{\n    '), `Undo of a closing brace gives ${JSON.stringify(await text(page))}`);
  await rewrite(page, '');
  await keyboard.press('ControlOrMeta+b');
  await keyboard.type('bold');
  await keyboard.press('ControlOrMeta+b');
  await keyboard.type(' plain');
  rule((await text(page)) === '**bold** plain', `bold, words, bold gives ${JSON.stringify(await text(page))}`);
  rule(posts(desk) === 0, 'Undo posts');
  await page.close();
}

/**
 * Codeforces' drafts script puts its own "Drafts" over the text 2.5 to 3.5 s after the form opens and shows it again
 * five times a second, so nothing here looks before it is there. The editor has the same list behind its own button.
 */
async function draftsLabel(page: Page): Promise<void> {
  await page.locator(`${NATIVE} .drafts-show-drafts`).waitFor({ state: 'attached', timeout: 15_000 });
  await page.waitForTimeout(450);
}
async function nothingOverTheText(context: BrowserContext, path: string, place: 'new' | 'reply'): Promise<void> {
  const { page } = await openDesk(context, THEME, 1440, path);
  await page.waitForTimeout(700);
  await page.waitForFunction(() => 'drafts' in (window as unknown as { jQuery: { fn: object } }).jQuery.fn);
  const link = place === 'new' ? 'a.new-root-comment' : '.comment-table .reply a[class^="comment-"]:visible';
  await page.locator(link).first().click();
  await page.locator(`${FORM} .oc-comment-editor__foot`).waitFor({ timeout: 15_000 });
  await draftsLabel(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(450);
    const seen = await page.evaluate<{ faults: string[]; judged: number }>(LOOK);
    judged += seen.judged;
    for (const fault of seen.faults) faults.push(`${path}, ${place}, ${width} px: ${fault}`);
  }
  await button(page, 'Drafts').click();
  await button(page, 'Open its list').click();
  rule(
    await until(() => page.locator('.drafts-popup').isVisible()),
    `${path}, ${place}: the list of the account does not open`,
  );
  await page.close();
}

async function noForm(context: BrowserContext): Promise<void> {
  const { page } = await openDesk(context, THEME, 1440, '/contests');
  await page.waitForTimeout(500);
  rule(
    (await page.evaluate(() => 'ocStartCommentEditors' in window)) === false,
    'a page without comments has the editor script',
  );
  await page.close();
}

/* ---------- looks ---------- */

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = `(() => {
  const faults = []; let judged = 0;
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (colors) => { for (const color of ['white', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = (rgb) => rgb.map((p) => p / 255).map((p) => (p <= 0.04045 ? p / 12.92 : ((p + 0.055) / 1.055) ** 2.4)).reduce((sum, p, i) => sum + p * [0.2126, 0.7152, 0.0722][i], 0);
  const groundOf = (el) => { const list = []; for (let part = el; part; part = part.parentElement) list.unshift(getComputedStyle(part).backgroundColor); return list; };
  const rule = (holds, words) => { judged += 1; if (!holds) faults.push(words); };
  const roots = [...document.querySelectorAll('.oc-comment-editor__top, .oc-comment-editor__preview, .oc-comment-editor__foot, .oc-comment-waiting, .oc-comment-waits, .oc-comment-people, form[data-oc-editor-place] textarea')];
  rule(roots.length > 0, 'no part of the editor');
  for (const root of roots) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (!el.checkVisibility() || el.closest('.oc-comment-editor__live, [aria-disabled=true], .oc-comment-editor__above') || getComputedStyle(el).opacity === '0') continue;
    const name = (typeof el.className === 'string' ? el.className.split(' ')[0] : '') + ' "' + (el.textContent || el.value || '').trim().slice(0, 30) + '"';
    const box = el.getBoundingClientRect();
    if (el.matches('button, input, textarea, [tabindex="0"]')) {
      rule(box.left >= 0 && box.right <= innerWidth + 0.5, name + ' leaves the page');
      rule(!!(el.getAttribute('aria-label') || el.textContent.trim() || el.closest('label')), name + ' has no name');
      if (innerWidth < 760 && el.matches('.oc-comment-editor__foot button, .oc-comment-editor__tools button, .oc-comment-waiting button')) rule(box.height >= 39.5, name + ' is ' + box.height + ' px high');
    }
    const hasText = el === root && el.matches('textarea') || [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
    if (!hasText) continue;
    const ground = groundOf(el), a = light(paint(ground)), b = light(paint([...ground, getComputedStyle(el).color]));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    rule(ratio >= 4.5, name + ' has ' + ratio.toFixed(2) + ':1');
  }
  for (const field of document.querySelectorAll('form[data-oc-editor-place] textarea')) {
    const at = field.getBoundingClientRect();
    const over = [...document.body.querySelectorAll('*')].filter((el) => {
      if (el.contains(field) || field.contains(el) || !el.checkVisibility({ visibilityProperty: true })) return false;
      if (el.closest('[class*="oc-comment-"]:not(html, body)')) return false;
      if (!el.matches('button, input, select, a, img') && ![...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) return false;
      const box = el.getBoundingClientRect();
      if (Math.min(box.right, at.right) - Math.max(box.left, at.left) < 1 || Math.min(box.bottom, at.bottom) - Math.max(box.top, at.top) < 1) return false;
      for (let part = el; part; part = part.parentElement) if (getComputedStyle(part).position === 'fixed') return false;
      return true;
    });
    rule(over.length === 0, 'over the text field: ' + over.map((el) => (el.parentElement.className || el.parentElement.tagName) + ' "' + el.textContent.trim().slice(0, 20) + '"').join(', '));
  }
  rule(document.documentElement.scrollWidth <= innerWidth, 'the page scrolls sideways');
  return { faults: [...new Set(faults)], judged };
})()`;

/**
 * All themes answer the same comment, and an editor that opens there takes over a text without an answer from a closed
 * tab: its Post then looks first (D300). So each theme takes the sent texts away before it opens its editor, and no tab
 * closes meanwhile.
 */
let lastStep: Promise<unknown> = Promise.resolve();
function oneAtATime(step: () => Promise<void>): Promise<void> {
  const run = lastStep.then(step);
  lastStep = run.catch(() => undefined);
  return run;
}

async function looks(context: BrowserContext, theme: string): Promise<void> {
  const desk = await openDesk(context, theme);
  const { page } = desk;
  const look = async (state: string, widths: readonly number[]): Promise<void> => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 760 ? 844 : 900 });
      await page.waitForTimeout(260);
      const seen = await page.evaluate<{ faults: string[]; judged: number }>(LOOK);
      judged += seen.judged;
      for (const fault of seen.faults) faults.push(`${theme}, ${state}, ${width} px: ${fault}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await openEditor(page, 'new');
  await rewrite(page, `${CODE}\n\n😀 Mixed $x$ and $$$y$$$.\n\nEnd`);
  await page.waitForTimeout(700);
  await draftsLabel(page);
  await look('problems', [390, 1440]);
  await page.locator('[data-tool=picture]').click();
  await look('a panel', [390, 1440]);
  await page.locator('[data-tool=user]').click();
  await look('handles in the panel', [390, 1440]);
  await page.locator('[data-tool=keys]').click();
  await look('keys', [1440]);
  await rewrite(page, 'Same idea as ');
  await page.keyboard.type('@s');
  await page.locator('.oc-comment-people').waitFor();
  await look('handles', [390, 1440]);
  await oneAtATime(async () => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await worker.evaluate(
      `chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((key) => /^(kept|older)Comment:/.test(key) && all[key].sent)))`,
    );
    await openForm(page, 'reply', 1);
    await page.locator(`${FORM} .oc-comment-editor__foot`).waitFor();
  });
  const reply = `A reply in ${theme}.`;
  await rewrite(page, reply);
  await previewButton(page).click();
  await until(() => page.locator(`${NATIVE} .previewBody strong`).isVisible());
  await draftsLabel(page);
  await look('reply with preview, a text waits', [390, 768, 1024, 1440, 1920]);
  await button(page, 'Drafts').click();
  await look('drafts', [390, 1440]);
  desk.answers['/data/new-comment-reply'] = 'none';
  await postButton(page).click();
  rule(
    await until(async () => /We do not know/.test(await page.locator('.oc-comment-editor__talk').innerText())),
    `${theme}: a post without an answer does not say so`,
  );
  await look('no answer', [390, 1440]);
  rule(posts(desk) === 1, `${theme}: ${posts(desk)} posts`);
  await oneAtATime(async () => {
    await page.close();
    // The closing tab writes its text once more.
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
}

/* ---------- run ---------- */

async function inTurns(jobs: (() => Promise<void>)[], names: readonly string[] = []): Promise<void> {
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
const launch = (extension: boolean) => launchLab({ ...LAUNCH, extension });

await ensureMirror();
const start = Date.now();
// One browser at a time: a check that holds one and waits for the next can stop every other check on the machine.
if (!options['no-work']) {
  const bare = await launch(false);
  const [site, siteDrafts] = await Promise.all([
    bodiesOf(bare.context, false),
    draftCalls(bare.context, false),
  ]).finally(() => bare.close());
  const lab = await launch(true);
  const { context } = lab;
  try {
    const [ours, ourDrafts] = await Promise.all([bodiesOf(context, true), draftCalls(context, true)]);
    compareRequests(ours, site);
    compareDrafts(ourDrafts, siteDrafts);
    // These count the texts that wait, or send one: a text that was sent makes the next Post in its place look first. So
    // each starts with none and runs alone.
    for (const [name, run] of Object.entries({
      keptTexts,
      tabsThatClose,
      twoTabs,
      posted,
      lateCheck: (tab: BrowserContext) => lateAnswer(tab, 'check'),
      latePost: (tab: BrowserContext) => lateAnswer(tab, 'post'),
      lateAgain: (tab: BrowserContext) => lateAnswer(tab, 'again'),
      ...Object.fromEntries(FAILED.map((item) => [item.name, (tab: BrowserContext) => failedAnswer(tab, item)])),
      'one Post': onePost,
      'look for it': lookedFor,
      'post anyway': postedAnyway,
      'found in the thread': foundInThread,
      switchedOff,
      boxesAndSpeed,
    })) {
      await forgetTexts(context);
      await inTurns([() => run(context)], [name]);
    }
    await inTurns(
      [
        () => keysAndUndo(context),
        () => quotes(context),
        () => handles(context),
        () => undoRuns(context),
        () => inputMethods(context),
        () => broken(context, 'at the start'),
        () => broken(context, 'later'),
        () => noForm(context),
        ...FIELDS.map(
          ({ path, place }) =>
            () =>
              nothingOverTheText(context, path, place),
        ),
      ],
      [
        'keys',
        'Quote',
        'handles',
        'Undo',
        'input methods',
        'error at the start',
        'error later',
        'no form',
        ...FIELDS.map(({ path, place }) => `the text field of ${path}, ${place},`),
      ],
    );
  } finally {
    await lab.close();
  }
  for (const name of ['feature:comment-editor', 'setting:commentEditor']) await flaggedOff(name);
  console.log(`work: ${judged} rules judged, ${faults.length} faults, ${Math.round((Date.now() - start) / 1000)} s`);
}
if (themes.length) {
  const lab = await launch(true);
  try {
    await inTurns(
      themes.map((theme) => () => looks(lab.context, theme)),
      themes,
    );
  } finally {
    await lab.close();
  }
}
console.log(
  `${themes.length} themes, ${judged} rules judged, ${faults.length} faults, ${Math.round((Date.now() - start) / 1000)} s`,
);
for (const fault of faults) console.log(`  ${fault}`);
if (faults.length) process.exitCode = 1;
