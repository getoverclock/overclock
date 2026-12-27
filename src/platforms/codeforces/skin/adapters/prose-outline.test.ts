import { MOST_GROWTH, timeByLength } from '@@/tools/test-setup/time-growth';

import { outlineSections, proseOutline, proseOutlinePlace } from './prose-outline';

class FakeIntersectionObserver {
  observed: Element[] = [];
  observe(element: Element): void {
    this.observed.push(element);
  }
  disconnect(): void {
    this.observed = [];
  }
}

function renderPage(prose: string, aside = ''): HTMLElement {
  document.body.innerHTML = `<div id="body" data-oc-aside-empty><div><div id="sidebar">${aside}</div><div id="pageContent"><div class="ttypography">${prose}</div></div></div></div>`;
  const content = document.querySelector<HTMLElement>('#pageContent');
  if (!content) throw new Error('missing content');
  return content;
}

describe('proseOutline', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('lists h2 and h3 as a two level list in the empty aside and removes it on revert', () => {
    const content = renderPage('<h2>Rules</h2><h3>Scoring</h3><h3>Hacks</h3><h2>Ratings:</h2>');
    proseOutline.adapt(content);

    const nav = document.querySelector('#sidebar > nav.oc-outline');
    expect(nav?.querySelector('.oc-outline__title')?.textContent).toBe('On this page');
    const topLabels = [...(nav?.querySelectorAll(':scope > ul > li > a') ?? [])].map((link) => link.textContent);
    expect(topLabels).toEqual(['Rules', 'Ratings']);
    const nested = [...(nav?.querySelectorAll('ul ul a') ?? [])].map((link) => link.getAttribute('href'));
    expect(nested).toEqual(['#scoring', '#hacks']);
    expect(nav?.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
    expect(document.querySelector('#body')?.hasAttribute('data-oc-aside-empty')).toBe(false);

    proseOutline.revert?.(content);
    expect(document.querySelector('.oc-outline')).toBeNull();
    expect(document.querySelector('#body')?.hasAttribute('data-oc-aside-empty')).toBe(true);
  });

  it('keeps its column on a help page while the text arrives, and gives it back when the page gets no outline', () => {
    const isEmpty = () => document.querySelector('#body')?.hasAttribute('data-oc-aside-empty');
    const enter = (prose: string): HTMLElement => {
      const loading = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
      const content = renderPage(prose);
      proseOutlinePlace.adapt(content);
      loading.mockRestore();
      expect(isEmpty()).toBe(false);
      proseOutline.adapt(content);
      return content;
    };
    const long = enter('<h2>A</h2><h2>B</h2><h2>C</h2>');
    expect(isEmpty()).toBe(false);
    proseOutline.revert?.(long);
    expect(isEmpty()).toBe(true);
    enter('<h2>A</h2>');
    expect(isEmpty()).toBe(true);
    expect(proseOutlinePlace.matches?.(new URL('https://codeforces.com/help'))).toBe(true);
    expect(proseOutlinePlace.matches?.(new URL('https://codeforces.com/blog/entry/1'))).toBe(false);
  });

  it('adds nothing when the aside shows a box or the prose has fewer than 3 sections', () => {
    proseOutline.adapt(renderPage('<h2>A</h2><h2>B</h2>'));
    expect(document.querySelector('.oc-outline')).toBeNull();

    const content = renderPage('<h2>A</h2><h2>B</h2><h2>C</h2>', '<div class="roundbox sidebox">menu</div>');
    content.closest('#body')?.removeAttribute('data-oc-aside-empty');
    proseOutline.adapt(content);
    expect(document.querySelector('.oc-outline')).toBeNull();
  });

  it.each([':', ' ', ': '])('reads a heading of 128,000 characters of %j in time that follows its length', (mark) => {
    const { growth, ms } = timeByLength(128_000, (length) => {
      const prose = document.createElement('div');
      prose.innerHTML = `<h2>a${mark.repeat(length / mark.length)}x</h2>`;
      expect(outlineSections(prose).map(({ label }) => label)).toEqual(['a']);
      return () => outlineSections(prose);
    });
    expect(growth).toBeLessThan(MOST_GROWTH);
    expect(ms).toBeLessThan(1000);
  });

  it('takes the help answers, named anchors around a bold title, as sections', () => {
    renderPage('<h2>Questions and answers:</h2><ol><li><a name="q1"><b>What is it?</b></a><div>text</div></li></ol>');
    const prose = document.querySelector('.ttypography');
    if (!prose) throw new Error('missing prose');
    expect(outlineSections(prose).map(({ level, label, href }) => [level, label, href])).toEqual([
      [2, 'Questions and answers', '#questions-and-answers'],
      [3, 'What is it?', '#q1'],
    ]);
  });
});
