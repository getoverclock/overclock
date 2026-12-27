import { EditorSelection, EditorState } from '@codemirror/state';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isInsideCode } from './code-place';
import { continueOrEndMarkup } from './formatting';
import { linkAt } from './link-popover';
import { noteMarkdown } from './markdown-editor';

/** From its `at`th reading on, the clock is 200 ms later, as when something else held the computer that long. */
function holdTheComputer(at: number): void {
  let readings = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => ((readings += 1) >= at ? 200 : 0));
}

/** A note whose last letters were typed just now, with the caret after them. */
function justTyped(before: string, letters: string): EditorState {
  return EditorState.create({ doc: before, extensions: [noteMarkdown('cpp')] }).update({
    changes: { from: before.length, insert: letters },
    selection: EditorSelection.cursor(before.length + letters.length),
  }).state;
}

const HOLDS = Array.from({ length: 30 }, (_, at) => at + 1);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a computer that is held for 200 ms at any moment', () => {
  it.each([
    ['- a', '\n- b', '- a\n- b\n- '],
    ['- a\n  - b', '\n  - ', '- a\n  - b\n- '],
    ['1. a\n2. b', '\n3. c', '1. a\n2. b\n3. c\n4. '],
    ['words\n\n> a', '\n> b', 'words\n\n> a\n> b\n> '],
  ])('Enter after %j and %j goes on as always', (before, letters, wanted) => {
    for (const at of HOLDS) {
      holdTheComputer(at);
      let state = justTyped(before, letters);
      const isTaken = continueOrEndMarkup({ state, dispatch: (transaction) => (state = transaction.state) });
      vi.restoreAllMocks();
      expect([at, isTaken, state.doc.toString()]).toEqual([at, true, wanted]);
    }
  });

  it('knows code and links that were just written', () => {
    for (const at of HOLDS) {
      holdTheComputer(at);
      const code = justTyped('words\n\nmore\n', '\n```cpp\nint x;');
      const isCode = isInsideCode(code, code.doc.length);
      const link = justTyped('words\n\nmore\n', '\n[one](https://example.com)');
      const href = linkAt(link, link.doc.length - 3)?.href;
      vi.restoreAllMocks();
      expect([at, isCode, href]).toEqual([at, true, 'https://example.com/']);
    }
  });
});
