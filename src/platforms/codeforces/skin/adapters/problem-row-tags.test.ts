import { problemRowTags } from './problem-row-tags';

const nextFrame = (): Promise<unknown> => new Promise((done) => requestAnimationFrame(done));

describe('the tags of a row that is hidden', () => {
  let callDrawn: (target: Element) => void = () => undefined;
  const observed = new Set<Element>();

  beforeEach(() => {
    observed.clear();
    // The test page has no font loading, and the adapter waits for it.
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise(() => undefined) } });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          callDrawn = (target) => {
            callback([{ target } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
          };
        }
        observe = (target: Element): void => void observed.add(target);
        unobserve = (target: Element): void => void observed.delete(target);
      },
    );
  });

  it('are fitted when the row is drawn, not to the width of nothing', async () => {
    document.body.innerHTML = `<table class="problems"><tr><td><div style="float: right">
      <a href="/a">a</a><a href="/b">b</a><a href="/c">c</a></div></td></tr></table>`;
    const list = document.querySelector<HTMLElement>('td > div');
    if (!list) throw new Error('no tag list');
    let isDrawn = false;
    vi.spyOn(list, 'getClientRects').mockImplementation(
      () => (isDrawn ? [new DOMRect()] : []) as unknown as DOMRectList,
    );

    problemRowTags.adapt(list);
    await nextFrame();
    expect(list.querySelector('.oc-more-tags')).toBeNull();
    expect(observed.has(list)).toBe(true);

    isDrawn = true;
    callDrawn(list);
    expect(list.querySelector('.oc-more-tags')).not.toBeNull();
    expect(observed.has(list)).toBe(false);
  });
});
