import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { finishedTree } from './finished-tree';

/** True inside a code block or inline code, where text means itself. */
export function isInsideCode(state: EditorState, pos: number): boolean {
  for (let node: SyntaxNode | null = finishedTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'FencedCode' || node.name === 'InlineCode') return true;
  }
  return false;
}
