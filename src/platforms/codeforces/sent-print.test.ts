import { describe, expect, it } from 'vitest';

import { commentSource } from './features/comment-editor/quote';
import { isSentSource, printOf, restAfter } from './sent-print';

/** Whether a comment drawn as `html` is recognised as the text `source`. */
function isDrawn(source: string, html: string): boolean {
  const box = document.createElement('div');
  box.innerHTML = html;
  return isSentSource(printOf(source), commentSource(box));
}

describe('the print of a sent text (D300)', () => {
  it.each([
    [
      'line ends and spaces',
      '  One line \r\nand  the next.\n\n\nNew part. \n',
      '<p>One line and the next.</p><p>New part.</p>',
    ],
    [
      'marks',
      '**bold** *star* __under__ ~~gone~~ `a < b`',
      '<p><strong>bold</strong> <em>star</em> <strong>under</strong> gone <code>a &lt; b</code></p>',
    ],
    [
      'a list with its own numbers',
      '1. one\n1. two\n\n* a\n+ b',
      '<ol><li>one</li><li>two</li></ol><ul><li>a</li><li>b</li></ul>',
    ],
    [
      'a code block',
      '```cpp\n#include <vector>\nvector<int> a; // **x**\n```',
      '<pre><code class="cpp">#include &lt;vector&gt;\nvector&lt;int&gt; a; // **x**\n</code></pre>',
    ],
    ['a formula', 'Take $$$a_i < b_i$$$ here', '<p>Take $$$a_i \\lt b_i$$$ here</p>'],
    [
      'a drawn formula',
      'Take $$$n^2$$$ here',
      '<p>Take <span class="MathJax">n2</span><script type="math/tex">n^2</script> here</p>',
    ],
    [
      'a mention',
      'Thanks [user:lab_member] and @other',
      '<p>Thanks <a class="rated-user user-red" href="/profile/lab_member">lab_member</a> and @other</p>',
    ],
    [
      'a link and a spoiler',
      '[here](https://example.com/a)\n\n<spoiler summary="Hint">\nInside\n</spoiler>',
      '<p><a href="https://example.com/a">here</a></p><div class="spoiler"><b class="spoiler-title">Hint</b><div class="spoiler-content"><p>Inside</p></div></div>',
    ],
    [
      'a table',
      '| n | t |\n| :-: | - |\n| 5 | 1 |',
      '<table><thead><tr><th>n </th><th>t </th></tr></thead><tbody><tr><td>5 </td><td>1 </td></tr></tbody></table>',
    ],
  ])('recognises the drawn comment: %s', (_name, source, html) => {
    expect(isDrawn(source, html)).toBe(true);
  });

  it.each([
    ['other words', 'First text.', '<p>Second text.</p>'],
    ['one more word', 'First text.', '<p>First text. More.</p>'],
    ['only the start of a long text', 'word '.repeat(500), `<p>${'word '.repeat(400)}</p>`],
    [
      'a tag that Codeforces draws as a title',
      '[problem:4A]',
      '<p><a href="/contest/4/problem/A">4A - Watermelon</a></p>',
    ],
    ['no words at all', '***', '<hr>'],
  ])('is not certain: %s', (_name, source, html) => {
    expect(isDrawn(source, html)).toBe(false);
  });

  it('knows the sent text at the start of a longer one', () => {
    const print = printOf('One.\n');
    expect(restAfter(print, 'One.')).toBe('');
    expect(restAfter(print, 'One.\n\nTwo.')).toBe('Two.');
    expect(restAfter(print, 'Another.')).toBeNull();
    expect(restAfter(printOf('  '), 'One.')).toBeNull();
  });

  it('holds none of the words and stays short', () => {
    expect(printOf('secret words '.repeat(10_000))).toMatch(/^\d+\.[a-z0-9]+\.[a-z0-9]+$/);
  });
});
