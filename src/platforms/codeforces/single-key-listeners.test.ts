import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import ts from 'typescript';

const CODEFORCES = import.meta.dirname;

/** Page-wide key listeners that hold no single-key shortcut, each with its reason. */
const NO_SHORTCUT: Readonly<Record<string, string>> = {
  'ui/side-sheet.ts': 'Esc closes the open sheet',
  'skin/adapters/field-focus-at-load.ts': 'any key marks the first input, none is read',
  'features/hover-cards/index.ts': 'Esc closes the card',
  'features/command-palette/palette-layer.ts': 'Esc closes the palette when the focus is not in its field',
  'features/problem-desk/index.ts': 'Esc in the code box goes back to the statement',
  'features/problem-desk/sidebar-sheet.ts': 'Esc closes the open sheet',
  'features/problem-page/submit-panel.ts': 'Ctrl or Cmd Z on the closed strip of Zen brings replaced code back',
  'features/profile-card/actions.ts': 'the keys of its open menu',
  'features/site-header/nav-tabs.ts': 'the keys of its open menu or editor',
  'features/comment-editor/comment-face.ts': 'Alt F10 goes to the tools of the open editor',
  'skin/adapters/popup-texts.ts': 'notes that Esc closed the popup, the key itself is left to the site',
  'rich-editor/rich-form.ts': 'Ctrl or Cmd K opens the link fields, Esc closes them',
  'features/talk-window/talk-face.ts': 'Ctrl or Cmd Enter sends, Esc asks before a message is dropped',
  'features/rank-up/moment.ts': 'Esc and the scroll keys, only while the scene covers the page',
  'features/practice-timer/index.ts': 'any key ends an idle pause, none is read',
  'features/usage-notice/card-keys.ts': 'Tab goes to the open card, Esc closes a question',
  'person-idle.ts': 'any key counts as activity, none is read',
  'skin/adapters/ratings/place-aside.ts': 'any key stops keeping the own row in view, none is read',
  'features/zen-mode/zen-bar.ts': 'any key lets the bar hide after a load, none is read',
};

const files = readdirSync(CODEFORCES, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  .map((name) => join(CODEFORCES, name));

/** True when the source adds a key listener to the whole page: on `document`, `window`, the root or the body. */
function listensToPageKeys(source: ts.SourceFile): boolean {
  const pageTarget = /^(document|window|globalThis|document\.(documentElement|body))$/;
  const namesKeyEvent = (node: ts.Node): boolean =>
    (ts.isStringLiteralLike(node) && /^key(down|up|press)$/.test(node.text)) ||
    // The type in a variable: a loop over a list of event names in this file.
    (ts.isIdentifier(node) && /['"]key(down|up|press)['"]/.test(source.text));
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'addEventListener' &&
      pageTarget.test(node.expression.expression.getText(source)) &&
      node.arguments[0] &&
      namesKeyEvent(node.arguments[0])
    )
      found = true;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const parse = (text: string): ts.SourceFile => ts.createSourceFile('file.ts', text, ts.ScriptTarget.Latest, true);

describe('page key listeners', () => {
  const listening = files.flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    return text.includes('key') && listensToPageKeys(parse(text)) ? [{ name: relative(CODEFORCES, file), text }] : [];
  });

  it('finds the listeners it guards', () => {
    expect(listensToPageKeys(parse("document.addEventListener('keydown', (e) => e.key === 'x');"))).toBe(true);
    expect(listensToPageKeys(parse("field.addEventListener('keydown', () => {});"))).toBe(false);
    expect(listening.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        'features/command-palette/index.ts',
        'features/full-screen/index.ts',
        'features/problem-peek/index.ts',
        'features/zen-mode/index.ts',
      ]),
    );
  });

  it.each(listening)('$name asks isSingleKeyPress, or is named here with its reason', ({ name, text }) => {
    const checks = text.includes('isSingleKeyPress(') && text.includes('followSingleKeySetting(');
    expect(
      checks || name in NO_SHORTCUT,
      `${name} listens to the keys of the whole page. Pass a key without Ctrl or Cmd through isSingleKeyPress.`,
    ).toBe(true);
  });

  it('keeps every pair after "g" in the shared key map; the others only stand aside for one', () => {
    const followsG = files
      .map((file) => relative(CODEFORCES, file))
      .filter((name) => /\bG_SHORTCUT_MS\b/.test(readFileSync(join(CODEFORCES, name), 'utf8')));
    expect(followsG.toSorted((a, b) => a.localeCompare(b))).toEqual([
      'features/command-palette/index.ts',
      'features/full-screen/index.ts',
      'features/practice-view/keys.ts',
      'features/zen-mode/index.ts',
      'shortcut-keys.ts',
    ]);
  });

  it('names no file that has no such listener any more', () => {
    const names = listening.map(({ name }) => name);
    expect(Object.keys(NO_SHORTCUT).filter((name) => !names.includes(name))).toEqual([]);
  });
});
