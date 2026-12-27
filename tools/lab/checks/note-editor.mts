/**
 * Checks the note editor as a person uses it: what loads and what is requested without a note, with a video in the
 * short preview, in the full note and after a click on play; that a pasted address and a pasted sheet range show no
 * Markdown and survive a reload; that the link key makes a link only where there is one to make; and that Tab keeps the
 * writing in the note, away from the shortcuts of the page and from the solution. Prints one line for each check and
 * exits with an error when one fails.
 *
 * pnpm exec tsx tools/lab/checks/note-editor.mts <lab build> [theme] [folder for pictures]
 */
import { join } from 'node:path';

import type { Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { labOrigin } from '../paths';

const NOTED_PAGE = '/problemset/problem/4/A';
const EMPTY_PAGE = '/contest/2294/problem/A';
const VIDEO_ID = 'dQw4w9WgXcQ';
const VIDEO_NOTE = `First line\n\nhttps://www.youtube.com/watch?v=${VIDEO_ID}&t=90\n\nhttps://a.example/guide.html\n\nLast line`;
const ADDRESS = 'https://a.example/graph/dijkstra.html';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const [build, theme = 'overclock-dark', pictures] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

function report(check: string, passed: boolean, seen: unknown): void {
  if (!passed) process.exitCode = 1;
  console.log(`${passed ? 'pass' : 'FAIL'}  ${check}${passed ? '' : `: ${JSON.stringify(seen)}`}`);
}

/** Runs one part; a control that is missing fails that part and the next ones still run. */
async function part(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    report(name, false, String(error).split('\n')[0]);
  }
}

/** Every address the page asks for from now on, outside the mirror, Codeforces and the extension. */
function outsideRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    const { protocol, hostname, origin } = new URL(request.url());
    if (/^https?:$/.test(protocol) && origin !== labOrigin() && !/(^|\.)codeforces\.(com|org)$/.test(hostname))
      seen.push(request.url());
  });
  return seen;
}

const paste = (page: Page, data: Record<string, string>): Promise<void> =>
  page.evaluate((entries) => {
    const clipboardData = new DataTransfer();
    for (const [type, text] of Object.entries(entries)) clipboardData.setData(type, text);
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, data);

/** True when the editor's script ran in any extension world of the page. */
async function editorIsLoaded(page: Page): Promise<boolean> {
  const session = await page.context().newCDPSession(page);
  const worlds: number[] = [];
  session.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin.startsWith('chrome-extension:')) worlds.push(context.id);
  });
  await session.send('Runtime.enable');
  const loaded = await Promise.all(
    worlds.map((contextId) =>
      session.send('Runtime.evaluate', { contextId, expression: "typeof window.ocCreateNoteEditor === 'function'" }),
    ),
  );
  await session.detach();
  if (!worlds.length) throw new Error('found no extension world in the page');
  return loaded.some(({ result }) => result.value === true);
}

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 1200 }, scale: 1, keepProfile: false });
lab.context.setDefaultTimeout(10_000);
const errors: string[] = [];
const watchErrors = (page: Page): void => {
  page.on('pageerror', (error) => {
    if (/chrome-extension:/.test(error.stack ?? '')) errors.push((error.stack ?? '').slice(0, 300));
  });
};
const openNote = async (page: Page): Promise<void> => {
  await page.locator('.oc-problem-head__toolbar .oc-button', { hasText: 'Note' }).click();
  await page.locator('.oc-note .cm-content').waitFor();
};
try {
  const worker = lab.context.serviceWorkers()[0];
  const storage = <T,>(action: 'get' | 'set', value: unknown): Promise<T> => {
    if (!worker) throw new Error('the extension has no service worker');
    return worker.evaluate(
      ([name, argument]) =>
        (
          globalThis as unknown as {
            chrome: { storage: { local: Record<string, (value: unknown) => Promise<never>> } };
          }
        ).chrome.storage.local[name as string]?.(argument),
      [action, value] as const,
    ) as Promise<T>;
  };
  const storedText = async (key: string): Promise<string> =>
    (await storage<Record<string, { text?: string } | undefined>>('get', `note:${key}`))[`note:${key}`]?.text ?? '';

  let own: string[] = [];
  await part('a page without a note', async () => {
    let seen: string[] = [];
    const { page } = await openLabPage(lab.context, NOTED_PAGE, theme, (tab) => {
      seen = outsideRequests(tab);
      return Promise.resolve();
    });
    report('without a note, no editor code runs', !(await editorIsLoaded(page)), 'the editor script ran');
    const google = seen.filter((url) => /google|youtube|ytimg|gstatic/.test(new URL(url).hostname));
    report('without a note, nothing is asked from YouTube', !google.some((url) => /yout|ytimg/.test(url)), google);
    // What the saved Codeforces page itself asks for, such as its own counters.
    own = seen.map((url) => new URL(url).hostname);
    await page.close();
  });

  await part('a note with a video', async () => {
    await storage('set', { 'note:4A': { text: VIDEO_NOTE, t: 1, name: 'A. Watermelon' } });
    let seen: string[] = [];
    const { page } = await openLabPage(lab.context, NOTED_PAGE, theme, (tab) => {
      watchErrors(tab);
      seen = outsideRequests(tab);
      return Promise.resolve();
    });
    const note = page.locator('.oc-note');
    await note.locator('.cm-content').waitFor();
    await page.waitForTimeout(500);
    const added = (): string[] => seen.filter((url) => !own.includes(new URL(url).hostname));
    report('the short preview asks no other host for anything', added().length === 0, added());
    const noteText = await note.locator('.cm-content').innerText();
    report('the short preview shows no address', !/https?:|\]\(/.test(noteText), noteText);
    await openNote(page);
    await page.waitForTimeout(500);
    report(
      'the open note asks for one picture and no more',
      added().join() === `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg` &&
        (await note.locator('iframe').count()) === 0,
      added(),
    );
    await note.locator('.cm-md-video button').click();
    await page.waitForTimeout(500);
    const frames = await note.locator('iframe').evaluateAll((all) => all.map((frame) => frame.getAttribute('src')));
    report(
      'a click plays the video from the no-cookie host',
      frames.join() === `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&start=90`,
      frames,
    );
    report(
      'playing asks no host but the player',
      added()
        .slice(1)
        .every((url) => url.startsWith('https://www.youtube-nocookie.com/')),
      added(),
    );
    await page.close();
  });

  await part('a table wider than the note', async () => {
    const cells = Array.from({ length: 9 }, (_, i) => `column number ${i.toString()}`).join(' | ');
    const rule = Array.from({ length: 9 }, () => '-').join(' | ');
    await storage('set', {
      'note:4A': {
        text: `${'Some words before the table. '.repeat(6)}\n\n| ${cells} |\n| ${rule} |\n| ${cells} |`,
        t: 1,
      },
    });
    const { page } = await openLabPage(lab.context, NOTED_PAGE, theme, (tab) =>
      tab.setViewportSize({ width: 500, height: 900 }),
    );
    await page.locator('.oc-note .cm-md-table').waitFor({ state: 'attached' });
    const widths = await page.evaluate(() => {
      const [note = NaN, text = NaN, table = NaN] = ['.cm-content', '.cm-scroller', '.cm-md-table-scroll'].map(
        (part) => {
          const box = document.querySelector('.oc-note ' + part);
          return box ? box.scrollWidth - box.clientWidth : NaN;
        },
      );
      return { note, text, table };
    });
    report('a wide table scrolls by itself', widths.note <= 0 && widths.text <= 0 && widths.table > 100, widths);
    await page.close();
  });

  await part('writing', async () => {
    const { page } = await openLabPage(lab.context, EMPTY_PAGE, theme, (tab) => {
      watchErrors(tab);
      return Promise.resolve();
    });
    const note = page.locator('.oc-note');
    const content = note.locator('.cm-content');
    const popover = note.locator('.cm-md-linkpop');
    const palette = page.locator('.oc-palette');
    await openNote(page);
    await paste(page, { 'text/plain': ADDRESS });
    await page.waitForTimeout(100);
    const card = await content.innerText();
    report(
      'a pasted address shows its name and no Markdown',
      /dijkstra\.html/.test(card) && !/https?:|[[\]()<>]/.test(card),
      card,
    );

    await page.keyboard.type('read the guide');
    await page.keyboard.press(`${MOD}+k`);
    await page.waitForTimeout(400);
    report('the link key with nothing selected opens the palette', await palette.isVisible(), 'no palette');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await content.locator('.cm-line', { hasText: 'read the guide' }).click();
    await page.keyboard.press('End');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press(`${MOD}+k`);
    await page.waitForTimeout(400);
    report(
      'the link key on selected words opens the link fields',
      (await popover.isVisible()) && !(await palette.isVisible()),
      { popover: await popover.isVisible(), palette: await palette.isVisible() },
    );
    await page.keyboard.press('Escape');
    await paste(page, { 'text/plain': ADDRESS });
    await page.waitForTimeout(100);
    const words = await content.locator('.cm-line', { hasText: 'read the' }).innerText();
    report('an address pasted on words becomes their link', words === 'read the guide', words);
    await page.keyboard.press(`${MOD}+k`);
    await page.waitForTimeout(400);
    report('the link key on a link opens its fields', await popover.isVisible(), 'no link fields');
    await page.keyboard.press('Escape');

    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await paste(page, { 'text/plain': 'n\tnote\r\n1\t"a|b"\r\n2\t"two\nlines"\r\n' });
    await page.waitForTimeout(200);
    const cells = (): Promise<string[]> =>
      note.locator('.cm-md-cell').evaluateAll((all) => all.map((cell) => (cell as HTMLElement).innerText.trimEnd()));
    const expected = ['n', 'note', '1', 'a|b', '2', 'two\nlines'];
    report('a pasted sheet range is a table', (await cells()).join('\t') === expected.join('\t'), await cells());
    await page.keyboard.press('Tab');
    await page.keyboard.type('3');
    await page.keyboard.press('Tab');
    await page.keyboard.type('x|y');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('z');
    expected.push('3', 'x|y\nz');
    report(
      'Tab in the last cell adds a row and the writing goes on',
      (await cells()).join('\t') === expected.join('\t') && !(await note.getAttribute('class'))?.includes('glance'),
      await cells(),
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    const text = await storedText('2294A');
    await page.close();

    const again = await openLabPage(lab.context, EMPTY_PAGE, theme);
    await again.page.locator('.oc-note .cm-md-table').waitFor();
    const shown = await again.page.locator('.oc-note .cm-md-cell').allInnerTexts();
    report('the table is the same after a reload', shown.join('\t') === expected.join('\t'), shown);
    report(
      'the stored text is a table any Markdown reader knows',
      /\| n +\| note +\|\n\| -+ \| -+ \|\n\| 1 +\| a\\\|b +\|\n\| 2 +\| two<br>lines +\|\n\| 3 +\| x\\\|y<br>z +\|/.test(
        text,
      ),
      text,
    );
    await again.page.close();
  });

  for (const [name, toolbar] of [
    ['with the tools', true],
    ['with the tools folded', false],
  ] as const) {
    await part(`Tab in a note, ${name}`, async () => {
      await storage('set', { 'note:4A': { text: 'old', t: 1 } });
      const { page } = await openLabPage(lab.context, NOTED_PAGE, theme, (tab) => {
        watchErrors(tab);
        return Promise.resolve();
      });
      const note = page.locator('.oc-note');
      const content = note.locator('.cm-content');
      const focused = (): Promise<string> =>
        page.evaluate(() => {
          const active = document.activeElement;
          return active?.closest('.cm-content')
            ? 'text'
            : (active?.getAttribute('aria-label') ?? active?.textContent ?? '');
        });
      const lines = (): Promise<string[]> => content.locator('.cm-line').allInnerTexts();
      const solution = (): Promise<string> => page.locator('.oc-submit .oc-editor__text').inputValue();
      await openNote(page);
      const toggle = note.locator('[aria-label="Formatting toolbar"]');
      await toggle.waitFor();
      if (((await toggle.getAttribute('aria-pressed')) === 'true') !== toolbar) await toggle.click();
      await content.click();
      await page.keyboard.press(`${MOD}+a`);
      await page.keyboard.type('idea');
      await page.keyboard.press('Tab');
      await page.keyboard.type('status');
      await page.waitForTimeout(200);
      const typed = { focus: await focused(), lines: await lines(), solution: await solution() };
      report(
        `${name}, words typed after Tab stay in the note`,
        typed.focus === 'text' && typed.lines.join('\n') === 'idea    status' && typed.solution === '',
        typed,
      );
      if (pictures) await page.screenshot({ path: join(pictures, `note-tab-${toolbar ? 'tools' : 'folded'}.png`) });

      await page.keyboard.press('Alt+F10');
      const tool = await focused();
      report(`${name}, Alt F10 goes to the tools`, tool === (toolbar ? 'Bold' : 'Formatting toolbar'), tool);
      await page.keyboard.type('sz');
      await page.waitForTimeout(200);
      const stray = {
        focus: await focused(),
        zen: await page.evaluate(() => document.documentElement.hasAttribute('data-oc-zen')),
        solution: await solution(),
      };
      report(
        `${name}, a letter on a tool starts no shortcut`,
        stray.focus === tool && !stray.zen && stray.solution === '',
        stray,
      );
      if (toolbar) {
        await page.keyboard.press('Escape');
        await page.keyboard.type('!');
        const back = await lines();
        report('Esc on a tool goes back to where the caret was', back.join('\n') === 'idea    status!', back);
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const left = { focus: await focused(), editing: !(await note.getAttribute('class'))?.includes('glance') };
      report(`${name}, Esc ends the writing`, !left.editing && /^Note/.test(left.focus), left);
      await page.keyboard.press('s');
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => document.activeElement?.className ?? '');
      report(`${name}, the shortcuts of the page work again`, after.includes('oc-editor__text'), after);
      await page.close();
    });
  }

  await part('the solution', async () => {
    const { page } = await openLabPage(lab.context, NOTED_PAGE, theme);
    const code = page.locator('.oc-submit .oc-editor__text');
    await code.fill('int main() {}');
    await page.locator('.oc-submit button', { hasText: 'Run samples' }).focus();
    await page.keyboard.type('sz');
    await page.waitForTimeout(200);
    const seen = {
      zen: await page.evaluate(() => document.documentElement.hasAttribute('data-oc-zen')),
      code: await code.inputValue(),
      inCode: await code.evaluate((field) => field === document.activeElement),
    };
    report(
      'a letter on a button of the submit card starts no shortcut',
      !seen.zen && !seen.inCode && seen.code === 'int main() {}',
      seen,
    );
    await page.close();
  });
  report('no error from the extension', errors.length === 0, errors);
} finally {
  await lab.close();
}
