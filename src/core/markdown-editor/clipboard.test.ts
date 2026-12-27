import { describe, expect, it } from 'vitest';

import { markdownToHtml, pastedCodeLanguage } from './clipboard';

const clipboard = (entries: Record<string, string>) => ({ getData: (type: string) => entries[type] ?? '' });

describe('pastedCodeLanguage', () => {
  it('reads the language VS Code puts on the clipboard', () => {
    expect(pastedCodeLanguage(clipboard({ 'vscode-editor-data': '{"mode":"cpp"}' }))).toBe('cpp');
    expect(pastedCodeLanguage(clipboard({ 'vscode-editor-data': '{"mode":"go"}' }))).toBe('go');
    expect(pastedCodeLanguage(clipboard({ 'vscode-editor-data': '{"mode":"zig"}' }))).toBe('');
    expect(pastedCodeLanguage(clipboard({ 'vscode-editor-data': '{"mode":"plaintext"}' }))).toBeNull();
  });

  it('treats a lone <pre> or a monospace pre-wrapped block as code', () => {
    expect(
      pastedCodeLanguage(clipboard({ 'text/html': '<pre><code class="language-rust">fn main</code></pre>' })),
    ).toBe('rust');
    const ide = '<div style="font-family: Menlo, monospace; white-space: pre;"><div>int x;</div></div>';
    expect(pastedCodeLanguage(clipboard({ 'text/html': ide }))).toBe('');
  });

  it('leaves prose and plain text alone', () => {
    expect(pastedCodeLanguage(clipboard({ 'text/html': '<p>hello</p><pre>x</pre>' }))).toBeNull();
    expect(pastedCodeLanguage(clipboard({ 'text/plain': 'int x;' }))).toBeNull();
  });
});

describe('markdownToHtml', () => {
  it('keeps inline formatting, links and colour', () => {
    expect(markdownToHtml('**a** *b* ~~c~~ ==d== `e`')).toBe(
      '<p><strong>a</strong> <em>b</em> <del>c</del> <mark>d</mark> <code>e</code></p>',
    );
    expect(markdownToHtml('[cf](https://codeforces.com) [x](javascript:alert(1))')).toBe(
      '<p><a href="https://codeforces.com/">cf</a> x</p>',
    );
    expect(markdownToHtml('<span style="color: blue">k</span>')).toBe('<p><span style="color: blue">k</span></p>');
  });

  it('keeps headings, lists, tasks and code blocks with their language', () => {
    expect(markdownToHtml('# T\n\n- a\n- [x] b')).toBe('<h1>T</h1>\n\n<ul><li>a</li>\n<li>☑ b</li></ul>');
    expect(markdownToHtml('```go\nx <- 1\n```')).toBe('<pre><code class="language-go">x &lt;- 1</code></pre>');
  });
});

describe('markdownToHtml with note syntax', () => {
  it('writes colour spans, keeps maths as TeX and keeps array brackets', () => {
    expect(markdownToHtml('a [b **c**]{.purple} d')).toBe(
      '<p>a <span style="color: blueviolet">b <strong>c</strong></span> d</p>',
    );
    expect(markdownToHtml('cost $a_i \\le b_i$ and a[i]')).toBe('<p>cost $a_i \\le b_i$ and a[i]</p>');
  });
});
