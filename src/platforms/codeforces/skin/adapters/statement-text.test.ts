// @vitest-environment happy-dom
import { problemHead } from '@/platforms/codeforces/features/problem-page/head';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { SKIN_ADAPTERS } from './index';
import { problemHeadPlacement } from './problem-head-placement';

/**
 * The text Codeforces saves and compares on a problem page: its own `nodeToText` from the page's inline script,
 * without the spacing pass that follows it. An element with the class `text-hidden` or `input-output-copier` is left
 * out, and so is `script` and `math`.
 */
function comparedText(node: Node, pre = false): string {
  if (node instanceof Element) {
    if (node.tagName === 'SCRIPT' || node.tagName === 'math') return '';
    if (node.classList.contains('text-hidden') || node.classList.contains('input-output-copier')) return '';
  }
  let text = '';
  if (node instanceof Text) text += pre ? node.data : node.data.replace(/\s+/g, ' ');
  const tag = node instanceof Element ? node.tagName : '';
  if (pre && tag === 'BR') text += '\n';
  for (const child of node.childNodes) text += comparedText(child, tag === 'PRE');
  return ['DIV', 'P', 'PRE', 'UL', 'LI'].includes(tag) ? `${text}\n` : text;
}

const STATEMENT = `
<div class="problemindexholder" problemindex="A"><div class="ttypography"><div class="problem-statement">
  <div class="header"><div class="title">A. Watermelon</div>
    <div class="time-limit"><div class="property-title">time limit per test</div>1 second</div>
    <div class="input-file input-standard"><div class="property-title">input</div>stdin</div>
    <div class="output-file output-standard"><div class="property-title">output</div>stdout</div></div>
  <div><p>Thanks to <a class="rated-user user-red" href="/profile/tourist">tourist</a> for <a href="/a">this »</a>
    <font color="#ff0000">red</font> <span style="color: #000">ink</span> <code>averyveryverylongidentifierofcode</code>
    <img src="/images/icons/user.png"> <img src="/predownloaded/figure.png"></p>
    <h2>Limits</h2><ul><li>one</li></ul>
    <div class="spoiler"><b class="spoiler-title">Hint</b><div class="spoiler-content">x</div></div>
    <div class="datatable"><table><tr><th>n:</th></tr><tr><td class="field-name">Weight:</td><td><a href="/b">next »</a></td></tr></table></div>
    <form class="test-form"><label>Your answer:</label><input></form>
    <span class="format-time">Dec/19/2026 19:25</span></div>
  <div class="sample-test">
    <div class="input"><div class="title">Input</div><pre><div class="test-example-line test-example-line-0">2</div><div class="test-example-line test-example-line-1">3 1</div></pre></div>
    <div class="output"><div class="title">Output</div><pre><div class="test-example-line test-example-line-1">YES</div></pre></div>
  </div>
</div></div></div>`;

function problemPage(): { statement: HTMLElement; head: ReturnType<typeof problemHead> } {
  document.body.innerHTML = `<div id="body"><div id="sidebar"><span class="tag-box" title="math">math</span>
    <span class="tag-box" title="Difficulty">*800</span></div><div id="pageContent">${STATEMENT}</div></div>`;
  const statement = document.querySelector<HTMLElement>('.ttypography');
  if (!statement) throw new Error('no statement');
  const head = problemHead({
    problem: parseProblemRoute('/problemset/problem/4/A')!,
    settings: { ...DEFAULT_SETTINGS, notes: true, quickLinks: true },
  });
  document.querySelector('.problemindexholder')?.before(head.root);
  return { statement, head };
}

function adaptAll(): void {
  const url = new URL('https://codeforces.com/problemset/problem/4/A');
  for (const adapter of SKIN_ADAPTERS.filter((entry) => entry.matches?.(url) ?? true))
    for (const element of document.querySelectorAll<HTMLElement>(adapter.selector)) {
      try {
        adapter.adapt(element);
      } catch {
        // An adapter that needs a real layout or browser API is not under test here.
      }
    }
}

describe('the statement text that Codeforces compares between visits (D144)', () => {
  beforeEach(() => {
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
  });

  it('stays the same after every skin adapter ran, and after the state line filled in', () => {
    const { statement, head } = problemPage();
    const native = comparedText(statement);
    adaptAll();
    expect(statement.querySelectorAll('[data-oc-head-slot]').length).toBeGreaterThan(2);
    expect(comparedText(statement)).toBe(native);
    head.showState({ progress: null, solved: false, ability: null });
    expect(statement.querySelector('.oc-facts')?.textContent).toContain('Not tried yet');
    expect(comparedText(statement)).toBe(native);
  });

  it('still changes when a word of the statement changes', () => {
    const { statement } = problemPage();
    adaptAll();
    const before = comparedText(statement);
    statement.querySelector('.title')!.lastChild!.textContent = 'A. Pumpkin';
    expect(comparedText(statement)).not.toBe(before);
  });

  it('gives a part its own classes back when it leaves the statement', () => {
    const { head } = problemPage();
    const parts = [...head.root.querySelectorAll<HTMLElement>('[data-oc-head-slot]')];
    const classes = parts.map((part) => part.className);
    for (const part of parts) problemHeadPlacement.adapt(part);
    for (const part of parts) problemHeadPlacement.revert?.(part);
    expect(parts.map((part) => part.className)).toEqual(classes);
  });
});
