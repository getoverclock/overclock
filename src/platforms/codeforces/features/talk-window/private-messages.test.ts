import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import ts from 'typescript';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { talkRows } from '@/platforms/codeforces/skin/adapters/talk-rows';

import { startTalkWindow } from './window-host';

const SRC = join(import.meta.dirname, '../../../..');
const OWN = 'zebra-of-the-writer';
const RECEIVED = 'walnut-of-the-other';
const OTHER = 'lab_friend';
const TIME = '12.06.2026 18:01';
const TALK_ID = '7654321';

/** The files that touch a private message, and everything they import. */
const STARTS = ['entrypoints/talk-window.ts', 'platforms/codeforces/skin/adapters/talk-rows.ts'];

/** Every way out of the page: storage, requests, the extension's own messages and the console. */
const WAYS_OUT =
  /^(?:localStorage|sessionStorage|indexedDB|caches|cookie|cookieStore|clipboard|fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|BroadcastChannel|postMessage|sendMessage|browser|chrome|console|updateStoredValue|setItem|pushState|replaceState|requestSubmit|submit)$/;

/** Files that hold a way out and get no text of a message. `logError` gets only the error. */
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  'core/features/error-log.ts': ['console'],
  // The address of a font in the package.
  'platforms/codeforces/skin/early-fonts.ts': ['browser'],
};

function importsOf(source: ts.SourceFile, file: string): string[] {
  return source.statements.flatMap((statement) => {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return [];
    if (ts.isImportDeclaration(statement) && statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword)
      return [];
    if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) return [];
    const from = statement.moduleSpecifier.text;
    if (!from.startsWith('@/') && !from.startsWith('.')) return [];
    const path = from.startsWith('@/') ? join(SRC, from.slice(2)) : join(dirname(file), from);
    return [`${path}.ts`, join(path, 'index.ts')].filter((one) => existsSync(one)).slice(0, 1);
  });
}

function waysOut(source: ts.SourceFile): string[] {
  const found = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && WAYS_OUT.test(node.text)) found.add(node.text);
    if (ts.isStringLiteralLike(node) && /^(?:localStorage|sessionStorage|indexedDB|cookie)$/.test(node.text))
      found.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...found];
}

describe('the text of a private message', () => {
  it('meets no code that could store or send it', () => {
    const folder = import.meta.dirname;
    const own = readdirSync(folder).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
    // `index.ts` only loads the script of the window, through the extension.
    const waiting = [
      ...STARTS.map((name) => join(SRC, name)),
      ...own.filter((name) => name !== 'index.ts').map((name) => join(folder, name)),
    ];
    const seen = new Set<string>();
    const faults: string[] = [];
    for (let file = waiting.pop(); file; file = waiting.pop()) {
      if (seen.has(file)) continue;
      seen.add(file);
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const name = relative(SRC, file);
      for (const way of waysOut(source)) if (!ALLOWED[name]?.includes(way)) faults.push(`${name}: ${way}`);
      waiting.push(...importsOf(source, file));
    }
    expect([...seen].map((file) => relative(SRC, file))).toContain('platforms/codeforces/rich-editor/rich-actions.ts');
    expect(faults).toEqual([]);
  });

  it('is in no storage, request, extension message or log after it was read, written and sent', async () => {
    const { local, session, sync } = fakeBrowser.storage;
    const out: unknown[] = [];
    const note =
      (way: string) =>
      (...what: unknown[]): undefined => {
        out.push([way, ...what.map((one) => (one instanceof Error ? `${one.message} ${one.stack ?? ''}` : one))]);
        return undefined;
      };
    for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const)
      vi.spyOn(console, name).mockImplementation(note(name));
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(note('sendMessage'));
    vi.stubGlobal('fetch', note('fetch'));
    // At each write, so a text that is deleted again counts too.
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(note('page storage'));
    for (const area of [local, session, sync]) vi.spyOn(area, 'set').mockImplementation(note('extension storage'));
    vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(note('XMLHttpRequest'));

    history.replaceState(null, '', `/usertalk?talk=${TALK_ID}`);
    document.body.innerHTML = `
<div class="lang-chooser"><a href="/profile/lab_member">lab_member</a></div>
<div class="usertalks"><table><tbody><tr>
<td><div class="avatar"><div><a href="/profile/${OTHER}">${OTHER}</a></div></div></td>
<td><div class="avatar"><div><a href="/profile/lab_member">lab_member</a></div></div></td>
<td class="talk-text">${RECEIVED}<br>more</td>
<td><div>Has been sent <span class="format-humantime" title="${TIME}">then</span></div></td></tr></tbody></table></div>
<div id="facebox"><div class="popup"><a class="close"></a><div class="content"><div><div class="send-talk-form"><form>
<table><tbody><tr><td>History</td><td>
<div class="history-full-content" id="history-full-content-${TALK_ID}" style="display: none">${RECEIVED}</div>
<div class="talk-content"><div data-talkid="${TALK_ID}"><a href="/profile/${OTHER}">${OTHER}</a>
<span class="format-humantime" title="${TIME}">then</span></div>
<div id="history-text-content-${TALK_ID}">${RECEIVED}</div></div></td></tr>
<tr><td><a href="/profile/${OTHER}">${OTHER}</a></td><td><textarea name="content"></textarea>
<div class="wysiwyg"><ul class="toolbar"><li class="html"></li></ul><iframe></iframe></div></td></tr>
<tr><td></td><td><input type="submit" value="Send"></td></tr></tbody></table></form></div></div></div></div></div>`;
    const frame = document.querySelector('iframe')!;
    const page = document.implementation.createHTMLDocument();
    page.body.className = 'wysiwyg';
    // The document of the test has no rich text editing.
    Object.assign(page, { queryCommandValue: () => '', queryCommandState: () => false });
    Object.defineProperty(frame, 'contentDocument', { value: page });
    const form = document.querySelector('form')!;
    const send = form.querySelector<HTMLInputElement>('input[type=submit]')!;
    send.addEventListener('click', (event) => {
      event.preventDefault();
      send.disabled = true;
    });

    const row = document.querySelector<HTMLElement>('.usertalks tr')!;
    talkRows.adapt(row);
    const stop = startTalkWindow(() => false);
    expect(form.hasAttribute('data-oc-talk-window'), JSON.stringify(out)).toBe(true);
    page.body.innerHTML = `<p>${OWN}</p>`;
    page.body.dispatchEvent(new Event('input', { bubbles: true }));
    expect(form.hasAttribute('data-oc-talk-written')).toBe(true);
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    send.click();
    await vi.waitFor(() => {
      expect(form.hasAttribute('data-oc-talk-sending')).toBe(true);
    });
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(form.querySelector('.talk-content')?.textContent).toContain(OWN);
    // An error in the window goes to the log and into the error report.
    vi.spyOn(page.body, 'querySelector').mockImplementation(() => {
      throw new TypeError('A part is missing');
    });
    page.body.innerHTML = '';
    page.body.dispatchEvent(new Event('input', { bubbles: true }));
    expect(JSON.stringify(out)).toContain('A part is missing');
    stop();

    const kept = JSON.stringify([
      out,
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.cookie,
      history.state,
    ]);
    for (const secret of [OWN, RECEIVED, OTHER, TIME, TALK_ID]) expect(kept).not.toContain(secret);
  });
});
