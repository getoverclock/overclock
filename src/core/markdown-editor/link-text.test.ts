// @vitest-environment happy-dom
import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';

import { linkInsertion, linkMarkdown, linkWords, pastedAddress, typedAddress } from './link-text';

const SITE = 'https://cp-algorithms.com/graph/dijkstra.html';

/** The text after a paste over `from` to `to`, with `|` at the caret. */
function insert(doc: string, from: number, to = from, text = ''): string {
  const state = EditorState.create({ doc, selection: EditorSelection.range(from, to) });
  const next = state.update(linkInsertion(state, from, to, SITE, text)).state;
  const { head } = next.selection.main;
  return `${next.sliceDoc(0, head)}|${next.sliceDoc(head)}`;
}

describe('addresses', () => {
  it('takes a pasted web address and nothing else', () => {
    expect(pastedAddress(` ${SITE}\n`)).toBe(SITE);
    expect(pastedAddress('www.usaco.guide/gold')).toBe('https://www.usaco.guide/gold');
    for (const text of ['see https://a.example', 'javascript:alert(1)', 'data:text/html,x', 'a.b', 'https://', 'a@b.c'])
      expect(pastedAddress(text)).toBeNull();
  });

  it('completes a typed address and refuses other schemes', () => {
    expect(typedAddress('usaco.guide/gold')).toBe('https://usaco.guide/gold');
    for (const text of ['', 'hello', 'javascript:alert(1)', 'mailto:a@b.c', 'two words.com'])
      expect(typedAddress(text)).toBeNull();
  });

  it('takes a typed address only when its host has a dot, so never one of this machine by name', () => {
    for (const text of ['localhost', 'localhost:3000/a', 'http://localhost', 'https://localhost:8080/a.html'])
      expect(typedAddress(text)).toBeNull();
    expect(typedAddress('http://example.com:8080/a')).toBe('http://example.com:8080/a');
    expect(typedAddress('localhost.example.com')).toBe('https://localhost.example.com');
  });
});

describe('linkMarkdown', () => {
  it('writes the address alone, or in angle brackets when it would be cut', () => {
    expect(linkMarkdown(SITE)).toBe(SITE);
    expect(linkMarkdown('https://a.example/x?q=1&b=(2)')).toBe('<https://a.example/x?q=1&b=(2)>');
    expect(linkMarkdown('https://a.example/end.')).toBe('<https://a.example/end.>');
  });

  it('keeps any words and any address inside the syntax', () => {
    expect(linkMarkdown(SITE, 'the  guide\n')).toBe(`[the guide](${SITE})`);
    expect(linkMarkdown('https://a.example/a_(b)', 'dp[i]')).toBe('[dp[i]](https://a.example/a_%28b%29)');
    expect(linkMarkdown(SITE, 'a] b')).toBe(`[a\\] b](${SITE})`);
    expect(linkWords('a\\] b')).toBe('a] b');
  });
});

describe('linkInsertion', () => {
  it('leaves the caret outside the link, so its address is drawn at once', () => {
    expect(insert('', 0)).toBe(`${SITE}\n|`);
    expect(insert('a\n\nb', 2)).toBe(`a\n${SITE}\n|\nb`);
    expect(insert('see ', 4)).toBe(`see ${SITE} |`);
    expect(insert('see', 3)).toBe(`see ${SITE} |`);
  });

  it('puts the address on the selected words', () => {
    expect(insert('see the guide now', 4, 13, 'the guide')).toBe(`see [the guide](${SITE})| now`);
  });
});
