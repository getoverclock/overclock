import { describe, expect, it } from 'vitest';

import { asQuote, commentSource } from './quote';

/** HTML that the preview of Codeforces sent back. */
const ANSWERS = {
  everyFeature: `<div class="ttypography"><p>First line second line, one Enter before it.</p><p><strong>bold</strong> <em>italic</em> <em>star italic</em> strike <code>a &lt; b &amp;&amp; c &gt; d</code></p><h1>H1</h1><h3>H3</h3><h5>H5</h5> <ul>   <li>one</li>   <li>two   <ul>     <li>inner</li>   </ul></li> </ul> <ol>   <li>first</li>   <li>second</li> </ol> <blockquote><p>quote</p> </blockquote><p><a href="https://example.com">link</a> <a href="https://example.com/a_b_c">https://example.com/a_b_c</a></p><p><img alt=" " src="https://example.com/none.png" style="max-width: 100.0%;max-height: 100.0%;" /></p><p><a class="rated-user user-black" href="/profile/lab_member" title="Unrated, lab_member">lab_member</a> @lab_member <a href="/contest/4/problem/A" title="Codeforces Beta Round 4 (Div. 2 Only)">4A - Watermelon</a> <a href="/contest/4" title="Codeforces Beta Round 4 (Div. 2 Only)">Codeforces Beta Round 4 (Div. 2 Only)</a> <a href="/contest/4/standings" title="Standings - Codeforces Beta Round 4 (Div. 2 Only)">standings</a> <a href="/contest/140/submission/1010182" title="Submission 1010182 by Shik">1010182</a> <a class="contest-time" contestid="4" href="https://www.timeanddate.com/worldclock/fixedtime.html?day=12&amp;month=3&amp;year=2010&amp;hour=15&amp;min=0&amp;sec=0&amp;p1=166"><span class="format-time-with-dow">Mar/12/2010 15:00 (Moscow time)</span></a></p><p>Inline $$$a_i \\lt b_i$$$, </p> <center><p>Unable to parse markup [type=CF_MATHJAX]</p></center><p>$, $$$x = 10$$$, $$$10$$$ and $$$5.<br /><br />$$$$$$$$$$\\sum_{i=1}^{n} a_i^2$$$</p> <center><p>Unable to parse markup [type=CF_MATHJAX]</p></center> <pre><code>#include &lt;bits/stdc++.h&gt;
int main() { return 0; } // **not bold** $x$
</code></pre> <table>   <thead>     <tr>       <th>n </th>       <th>time </th>     </tr>   </thead>   <tbody>     <tr>       <td>5 </td>       <td>1 ms </td>     </tr>   </tbody> </table> <div class="spoiler"><b class="spoiler-title">Hint &amp; more</b><div class="spoiler-content" style="display: none;"><p>Inside <strong>bold</strong> and $$$n^2$$$</p> <pre><code>int x;
</code></pre></div></div></div>`,
  listsWithCode: `<div class="ttypography"><ol>   <li><p>Step one</p>   <pre><code>for (int i = 0; i &lt; n; i++)
</code></pre></li>   <li><p>Step two</p>   <ul>     <li><code>x</code>     <ul>       <li>deeper</li>     </ul></li>   </ul></li> </ol> <pre><code>vector&lt;int&gt; a;
</code></pre> <pre><code>print(&quot;hi&quot;)
</code></pre> <pre>four spaces</pre><p>End without a new line at the end of a block: ~~~~~ int y;</p></div>`,
  html: `<div class="ttypography"><p><b>b</b> <i>i</i> <u>u</u> <s>s</s> <sub>sub</sub> <sup>sup</sup> </p><center>center</center> <br /> <hr /> <font color="red">red</font> <span style="color: red;">span</span> sd <table><tbody><tr><td>cell</td></tr></tbody></table> <div class="spoiler"><b class="spoiler-title">a</b><div class="spoiler-content" style="display: none;"><div class="spoiler"><b class="spoiler-title">b</b><div class="spoiler-content" style="display: none;"><p>nested</p></div></div></div></div> <div class="spoiler"><b class="spoiler-title">Spoiler</b><div class="spoiler-content" style="display: none;"><p>no summary</p></div></div><p></p><div class="spoiler"><b class="spoiler-title">open</b><div class="spoiler-content" style="display: none;">never closed</div></div><p></p></div>`,
};

function source(html: string): string {
  const box = document.createElement('div');
  box.innerHTML = html;
  return commentSource(box);
}

const drawnFormula = (tex: string, type = 'math/tex'): string =>
  `<span class="MathJax_Preview">p</span><span class="MathJax" id="MathJax-Element-1-Frame"><nobr>drawn</nobr><span class="MJX_Assistive_MathML"><math><mi>x</mi></math></span></span><script type="${type}">${tex}</script>`;

describe('commentSource on answers of Codeforces', () => {
  it('gives back the lists with code', () => {
    expect(source(ANSWERS.listsWithCode)).toBe(
      [
        '1. Step one',
        '',
        '    ~~~~~',
        '    for (int i = 0; i < n; i++)',
        '    ~~~~~',
        '',
        '2. Step two',
        '',
        '    - `x`',
        '        - deeper',
        '',
        '~~~~~',
        'vector<int> a;',
        '~~~~~',
        '',
        '~~~~~',
        'print("hi")',
        '~~~~~',
        '',
        '~~~~~',
        'four spaces',
        '~~~~~',
        '',
        'End without a new line at the end of a block: ~~~~~ int y;',
      ].join('\n'),
    );
  });

  it('gives back every feature', () => {
    const text = source(ANSWERS.everyFeature);
    for (const part of [
      'First line second line, one Enter before it.\n\n**bold** _italic_ _star italic_ strike `a < b && c > d`',
      '# H1\n\n### H3\n\n##### H5\n\n- one\n- two\n    - inner\n\n1. first\n2. second\n\n> quote\n\n',
      '[link](https://example.com) https://example.com/a_b_c\n\n![ ](https://example.com/none.png)\n\n',
      '[user:lab_member] @lab_member [4A - Watermelon](https://codeforces.com/contest/4/problem/A)',
      '[standings](https://codeforces.com/contest/4/standings)',
      '[contest_time:4]',
      '~~~~~\n#include <bits/stdc++.h>\nint main() { return 0; } // **not bold** $x$\n~~~~~',
      '| n | time |\n|---|---|\n| 5 | 1 ms |',
      '<spoiler summary="Hint &amp; more">\nInside **bold** and $$$n^2$$$\n\n~~~~~\nint x;\n~~~~~\n</spoiler>',
    ])
      expect(text).toContain(part);
  });

  it('gives back HTML and spoilers in spoilers', () => {
    const text = source(ANSWERS.html);
    expect(text).toContain('**b** _i_ <u>u</u> <s>s</s> <sub>sub</sub> <sup>sup</sup>\n\ncenter\n\n---\n\nred span');
    expect(text).toContain(
      '<spoiler summary="a">\n<spoiler summary="b">\nnested\n</spoiler>\n</spoiler>\n\n<spoiler summary="Spoiler">\nno summary\n</spoiler>',
    );
  });
});

describe('commentSource', () => {
  it('reads the source of drawn formulas once', () => {
    expect(source(`<p>Let ${drawnFormula('a_i \\lt b')} be</p>`)).toBe('Let $$$a_i \\lt b$$$ be');
    const own = `<div class="MathJax_Display"><span class="MathJax">drawn</span></div><script type="math/tex; mode=display">x^2</script>`;
    expect(source(`<p>So</p><center>${own}</center><p>end</p>`)).toBe('So\n\n$$$$$$x^2$$$$$$\n\nend');
    expect(source(`<center><p>${drawnFormula('x')}</p></center>`)).toBe('$$$$$$x$$$$$$');
  });

  it('keeps formulas that are not drawn yet', () => {
    expect(source('<p>Let $$$a&lt;b$$$ be</p>')).toBe('Let $$$a<b$$$ be');
  });

  it('does not repeat the number that Overclock writes for a formula', () => {
    expect(source(`<p>${drawnFormula('500')}<span class="oc-math-number">500</span></p>`)).toBe('$$$500$$$');
  });

  it('keeps line breaks and drops spaces of the HTML', () => {
    expect(source('<p>a<br />b</p> \n <p>c<br><br>d</p>')).toBe('a  \nb\n\nc\n\nd');
  });

  it('keeps words that look like HTML', () => {
    expect(source('<p>use vector&lt;int&gt; when a &lt; b</p>')).toBe('use vector&lt;int> when a < b');
  });

  it('keeps the spaces of code and closes it safely', () => {
    expect(source('<pre class="prettyprint"><code><span class="kwd">if</span> a:\n    ~~~~~\n</code></pre>')).toBe(
      '~~~~~~\nif a:\n    ~~~~~\n~~~~~~',
    );
  });

  it('reads a piece of a list, a lone text and no harmful address', () => {
    const list = document.createElement('div');
    list.innerHTML = '<ul><li>a</li><li>b</li><li>c</li></ul>';
    const range = document.createRange();
    const items = list.querySelectorAll('li');
    range.setStartBefore(items[0]!);
    range.setEndAfter(items[1]!);
    expect(commentSource(range.cloneContents())).toBe('- a\n- b');
    expect(commentSource(document.createTextNode(' a  b '))).toBe('a b');
    expect(source('<a href="javascript:alert(1)">x</a>')).toBe('x');
  });
});

it('quotes each line', () => {
  expect(asQuote('a  \nb\n\nc')).toBe('> a  \n> b\n>\n> c');
});
