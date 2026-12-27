import mathjax from '@/entrypoints/codeforces-mathjax.content';
import ratingGraph from '@/entrypoints/codeforces-rating-graph.content';

// The page's own world has no extension API, so there `isExtensionGone()` would always answer that it is gone.
vi.mock('@/core/features/extension-context', () => {
  throw new Error('A script of the page world must not load extension-context.ts');
});

const root = document.documentElement;

describe("scripts in the page's own world", () => {
  afterEach(() => {
    delete root.dataset.ocMode;
    vi.restoreAllMocks();
  });

  // Neither shows on the page by itself, so no picture of a paused page can catch them.
  it.each([
    ['mathjax', mathjax],
    ['rating graph', ratingGraph],
  ])('do nothing on a paused page: %s', (_, script) => {
    const work = [
      vi.spyOn(window, 'addEventListener'),
      vi.spyOn(document, 'addEventListener'),
      vi.spyOn(document, 'querySelector'),
    ];
    const done = (): number => work.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
    void script.main({} as never);
    expect(done()).toBe(0);
    root.dataset.ocMode = 'light';
    void script.main({} as never);
    expect(done()).toBeGreaterThan(0);
  });

  it('never ask whether the extension is there', async () => {
    const others = await Promise.all([import('@/entrypoints/comment-answers'), import('@/entrypoints/renew-check')]);
    expect(others).toHaveLength(2);
  });
});
