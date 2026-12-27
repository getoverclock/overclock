import { headingSlug, proseHeadingIds, proseLongCode } from './prose-heading-ids';

describe('proseHeadingIds', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('gives headings unique slug ids and removes only the ids it added', () => {
    document.body.innerHTML =
      '<div class="ttypography"><h3>Return objects</h3><h3>Return objects</h3><h3 id="contest.hacks">contest.hacks</h3></div>';
    const [first, second, named] = [...document.querySelectorAll<HTMLElement>('h3')];
    if (!first || !second || !named) throw new Error('missing headings');
    for (const heading of [first, second, named]) {
      expect(heading.matches(proseHeadingIds.selector)).toBe(true);
      proseHeadingIds.adapt(heading);
    }
    expect([first.id, second.id, named.id]).toEqual(['return-objects', 'return-objects-2', 'contest.hacks']);

    for (const heading of [first, second, named]) proseHeadingIds.revert?.(heading);
    expect([first.id, second.id, named.id]).toEqual(['', '', 'contest.hacks']);
  });

  it('gives the same ids again after a revert', () => {
    document.body.innerHTML = '<div class="ttypography"><h2>a</h2><h2>a</h2></div>';
    const headings = [...document.querySelectorAll<HTMLElement>('h2')];
    for (let round = 0; round < 2; round++) {
      for (const heading of headings) proseHeadingIds.adapt(heading);
      expect(headings.map((heading) => heading.id)).toEqual(['a', 'a-2']);
      for (const heading of headings) proseHeadingIds.revert?.(heading);
    }
  });

  it('looks up at most two ids per heading in a post of 2,000 equal ones', () => {
    document.body.innerHTML = `<div class="ttypography">${'<h2>a</h2>'.repeat(2000)}</div>`;
    const headings = [...document.querySelectorAll<HTMLElement>('h2')];
    const lookups = vi.spyOn(document, 'getElementById');
    for (const heading of headings) proseHeadingIds.adapt(heading);
    expect(headings.at(-1)?.id).toBe('a-2000');
    expect(lookups.mock.calls.length).toBeLessThanOrEqual(4000);
    vi.restoreAllMocks();
  });

  it('runs only on help, API help, edu lesson and blog post pages', () => {
    const matches = (path: string) => proseHeadingIds.matches?.(new URL(`https://codeforces.com${path}`));
    expect(matches('/help')).toBe(true);
    expect(matches('/apiHelp/methods')).toBe(true);
    expect(matches('/edu/course/2/lesson/9')).toBe(true);
    expect(matches('/blog/entry/159570')).toBe(true);
    expect(matches('/blog/tourist')).toBe(false);
    expect(matches('/helpers')).toBe(false);
  });

  it('builds a slug from any heading text', () => {
    expect(headingSlug('  Questions and answers: ')).toBe('questions-and-answers');
    expect(headingSlug('???')).toBe('section');
  });
});

describe('proseLongCode', () => {
  it('marks only long inline code, not short chips or code blocks', () => {
    document.body.innerHTML = `<div class="ttypography"><p><code>apiKey</code><code>${'x'.repeat(60)}</code></p><pre><code>${'y'.repeat(60)}</code></pre></div>`;
    const [short, long, block] = [...document.querySelectorAll<HTMLElement>('code')];
    if (!short || !long || !block) throw new Error('missing code');
    for (const code of [short, long, block]) proseLongCode.adapt(code);
    expect([short, long, block].map((code) => code.hasAttribute('data-oc-code-long'))).toEqual([false, true, false]);

    proseLongCode.revert?.(long);
    expect(long.hasAttribute('data-oc-code-long')).toBe(false);
  });
});
