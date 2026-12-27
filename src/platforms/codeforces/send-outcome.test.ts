import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { notSentWords, unknownWords, wordsAfterSend } from './send-outcome';
import { printOf } from './sent-print';

const FEATURES = ['comment-editor', 'talk-window'].map((name) => join(import.meta.dirname, 'features', name));

/** Every text in a file that says that something did not reach Codeforces. */
function claims(path: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) &&
      /\b(?:not|never) (?:\w+ ){0,2}(?:posted|sent|saved on codeforces)\b/i.test(node.text)
    )
      found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true));
  return found;
}

describe('what is said about a text that was sent (D300)', () => {
  it('has its words in one place, so no feature says "not posted" on its own', () => {
    const files = FEATURES.flatMap((folder) =>
      readdirSync(folder)
        .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
        .map((name) => join(folder, name)),
    );
    expect(files.length).toBeGreaterThan(20);
    expect(files.flatMap(claims)).toEqual([]);
  });

  it('never calls an unknown end "not sent"', () => {
    for (const what of ['comment', 'edit', 'message'] as const) {
      expect(notSentWords(what)).toMatch(/^Not /);
      expect(unknownWords(what)).not.toMatch(/\bnot (?:posted|sent|saved)/i);
    }
  });
});

describe('wordsAfterSend', () => {
  it('finds only the words that did not go with the press', () => {
    expect(wordsAfterSend('comment', printOf('One.'), 'One.')).toBe('');
    expect(wordsAfterSend('comment', printOf('One.'), 'One.\n\nTwo.')).toBe('Two.');
    expect(wordsAfterSend('comment', printOf('One.'), 'Another text')).toBe('Another text');
  });

  it('keeps an edit whole, because it replaces the comment', () => {
    expect(wordsAfterSend('edit', printOf('One.'), 'One. Two.')).toBe('One. Two.');
  });
});
