import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { Tree } from '@lezer/common';

/**
 * The tree of the whole text. CodeMirror stops its parser 20 ms after each change and goes on up to half a second
 * later, so on a busy computer `syntaxTree` can miss the line that was just written. The parser keeps what it has
 * read, so this does only the rest, and it has no limit of time: a key must not do something else on a slow computer.
 */
export function finishedTree(state: EditorState): Tree {
  return ensureSyntaxTree(state, state.doc.length, Infinity) ?? syntaxTree(state);
}
