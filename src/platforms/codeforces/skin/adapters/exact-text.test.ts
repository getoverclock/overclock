// @vitest-environment happy-dom
import { readPageSamples } from '@/platforms/codeforces/sample-tests';
import { translatePage } from '@@/tools/test-setup/page-translator';

import { exactText } from './exact-text';
import { SKIN_ADAPTERS } from './index';

const PAGE = `
<div class="ttypography"><div class="problem-statement"><p id="words">Read the word</p><pre id="figure">a drawing</pre>
  <div class="sample-test"><div class="input"><pre>three</pre></div><div class="output"><pre>YES</pre></div></div></div></div>
<div class="ttypography"><p id="post">A post</p><pre>int main()</pre></div>
<pre class="prettyprint program-source">return 0;</pre>
<pre class="input">abc</pre><pre class="checker">wrong answer</pre>
<a class="rated-user user-red" href="/profile/tourist">tourist</a>
<a class="rated-user" id="own" translate="no" href="/profile/me">me</a>`;
const EXACT = ['three', 'YES', 'int main()', 'return 0;', 'abc', 'tourist', 'me'];

const found = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(exactText.selector)];
const marked = (): (string | null)[] =>
  [...document.querySelectorAll('[translate="no"]')].map((element) => element.textContent);
const adaptPage = (): void => {
  for (const element of found()) exactText.adapt(element);
};

describe('exact texts of Codeforces', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE;
  });

  it('stay as they are when the browser translates the page, and the words around them do not', () => {
    adaptPage();
    translatePage(document.body);
    expect(marked()).toEqual(EXACT);
    expect(readPageSamples()).toMatchObject([{ input: 'three\n', output: 'YES\n' }]);
    for (const words of ['#words', '#figure', '#post', '.checker']) {
      expect(document.querySelector(words)?.textContent).toMatch(/^translated /);
    }
  });

  it('are given back without a mark for Classic, and a mark of another stays', () => {
    const before = document.body.innerHTML;
    adaptPage();
    adaptPage();
    expect(document.body.innerHTML).not.toBe(before);
    for (const element of found()) exactText.revert?.(element);
    expect(document.body.innerHTML).toBe(before);
  });

  it('are marked in every look except Classic', () => {
    expect(SKIN_ADAPTERS).toContain(exactText);
    expect(exactText.looks).toBe('restyled');
  });
});
