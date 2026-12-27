import '@@/tools/test-setup/popover-methods';

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { commandPalette } from './command-palette';
import { fullScreen } from './full-screen';
import { problemPeek } from './problem-peek';
import { zenMode } from './zen-mode';

const SRC = join(import.meta.dirname, '../../..');

/** Compares `event.key` with a letter, a sign or a constant such as READING_WIDTH_KEY. A brace is typed into code. */
const READS_LETTER =
  /\b(?:event|e)\.key(\.toLowerCase\(\))? [!=]== (?:(['"])[^\s'"}]\2|"'"|[A-Z_]+_KEY\b)|\{ key \} = event\b/;

/** Files that match and read no letter of a shortcut from the event, each with its reason. */
const NO_SHORTCUT: Readonly<Record<string, string>> = {
  'platforms/codeforces/signed-in-account.ts': 'the key of a storage event',
  'platforms/codeforces/virtual-contest.ts': 'the key of a storage event',
  'platforms/codeforces/features/comment-editor/comment-face.ts': 'named keys only; its letters come from shortcutKey',
};

describe('the letters of shortcuts', () => {
  it('are read with shortcutKey everywhere, so they work on a layout of another script', () => {
    for (const line of [
      "event.key === 'z'",
      "e.key.toLowerCase() === 'k'",
      'event.key === "\'"',
      'event.key !== A_KEY',
    ])
      expect(line).toMatch(READS_LETTER);
    expect("event.key === 'Enter' || event.key === ' '").not.toMatch(READS_LETTER);
    const readers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) => READS_LETTER.test(readFileSync(join(SRC, name), 'utf8')))
      .map((name) => relative(SRC, join(SRC, name)));
    expect(readers.toSorted()).toEqual(Object.keys(NO_SHORTCUT).toSorted());
  });
});

describe('the shortcuts of a problem page and a list', () => {
  /** Presses a key on `target` and tells whether a shortcut took it. */
  function taken(
    key: string,
    code: string,
    modifiers: KeyboardEventInit = {},
    target: Element = document.body,
  ): boolean {
    const event = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...modifiers });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }

  const fetched = vi.fn<typeof fetch>();
  const answerNothing = (): void => {
    const nothing = { status: 'OK', result: { problems: [], problemStatistics: [] } };
    vi.stubGlobal(
      'fetch',
      fetched.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(nothing)))),
    );
  };
  beforeEach(answerNothing);
  beforeAll(async () => {
    answerNothing();
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(() => Promise.resolve(undefined));
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    const row = (index: string): string =>
      `<tr><td class="id"><a>${index}</a></td><td><a href="/contest/1/problem/${index}">x</a></td></tr>`;
    document.body.innerHTML = `<textarea></textarea><table class="problems">${row('A')}${row('B')}</table>`;
    const problem = new URL('https://codeforces.com/contest/1/problem/A');
    await Promise.all([commandPalette.start(problem), zenMode.start(problem), fullScreen.start(problem)]);
    await problemPeek.start(new URL('https://codeforces.com/contest/1'));
    // The list asks for the problems now, and not in the gap between two tests, where no answer stands ready.
    await vi.waitFor(() => {
      expect(fetched).toHaveBeenCalled();
    });
  });

  it.each([
    ['Russian', { j: 'о', z: 'я', f: 'а' }],
    ['Greek', { j: 'ξ', z: 'ζ', f: 'φ' }],
    ['Hebrew', { j: 'ח', z: 'ז', f: 'כ' }],
    ['Arabic', { j: 'ت', z: 'ئ', f: 'ب' }],
  ])('work with a %s layout', (_layout, { j, z, f }) => {
    expect(taken(j, 'KeyJ'), 'J, the next row').toBe(true);
    expect(taken(z, 'KeyZ'), 'Z, Zen mode').toBe(true);
    expect(taken(f, 'KeyF'), 'F, full screen').toBe(true);
  });

  it('follow the letter and not the place of the key on a Latin layout', () => {
    // German: Z stands on the key KeyY, and Y on KeyZ. Dvorak: J on KeyC, and H on KeyJ.
    expect(taken('z', 'KeyY')).toBe(true);
    expect(taken('y', 'KeyZ')).toBe(false);
    expect(taken('j', 'KeyC')).toBe(true);
    expect(taken('h', 'KeyJ')).toBe(false);
  });

  it('never start while a person types in a field', () => {
    const field = document.querySelector('textarea');
    field?.focus();
    for (const [key, code] of [
      ['о', 'KeyJ'],
      ['я', 'KeyZ'],
      ['а', 'KeyF'],
      ['ы', 'KeyS'],
      ['ъ', 'BracketRight'],
    ] as const)
      expect(taken(key, code, {}, field ?? undefined), key).toBe(false);
    field?.blur();
  });

  it('open the palette with Ctrl and the key K of a Russian layout', async () => {
    expect(taken('л', 'KeyK', { ctrlKey: true })).toBe(true);
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-palette')).not.toBeNull();
    });
  });
});
