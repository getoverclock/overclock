import type { SkinAdapter } from './adapter';
import { SKIN_ADAPTERS } from './index';
import { getSkinAdapterStats, startSkinAdapters } from './scheduler';

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

function marker(name: string, overrides: Partial<SkinAdapter> = {}) {
  const adapt = vi.fn((element: HTMLElement) => {
    element.dataset[name] = 'on';
  });
  const adapter: SkinAdapter = { name, selector: `.${name}`, reason: 'test', looks: 'all', adapt, ...overrides };
  return { adapter, adapt };
}

function add(className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  document.body.append(element);
  return element;
}

let stop: () => void = () => undefined;

beforeEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-oc-ds');
  document.documentElement.className = '';
});

afterEach(() => {
  stop();
});

describe('startSkinAdapters', () => {
  it('adapts existing elements and elements added later, each once', async () => {
    const { adapter, adapt } = marker('a');
    const early = add('a');
    stop = startSkinAdapters([adapter]);
    expect(early.dataset.a).toBe('on');

    const wrapper = document.createElement('section');
    wrapper.innerHTML = '<div class="a"></div><p><span class="a"></span></p>';
    document.body.append(wrapper);
    early.remove();
    document.body.append(early);
    await flush();

    expect(wrapper.querySelectorAll('[data-a="on"]')).toHaveLength(2);
    expect(adapt).toHaveBeenCalledTimes(3);
    expect(getSkinAdapterStats().adapters.a?.elements).toBe(3);
    expect(getSkinAdapterStats().unionHits).toBeGreaterThan(0);
  });

  it('adapts children inserted one by one and a built subtree inserted under them in the same batch', async () => {
    const { adapter, adapt } = marker('a');
    stop = startSkinAdapters([adapter]);
    const parent = document.createElement('div');
    document.body.append(parent);
    const child = document.createElement('p');
    child.className = 'a';
    parent.append(child);
    const built = document.createElement('section');
    built.innerHTML = '<div><span class="a"></span></div>';
    child.append(built);
    await flush();

    expect(child.dataset.a).toBe('on');
    expect(built.querySelector('span')?.dataset.a).toBe('on');
    expect(adapt).toHaveBeenCalledTimes(2);
  });

  it('skips dropdown items that are added one by one, as the parser adds them', async () => {
    const { adapter } = marker('a');
    stop = startSkinAdapters([adapter]);
    const select = document.createElement('select');
    document.body.append(select);
    await flush();
    const seenBefore = getSkinAdapterStats().nodesSeen;
    for (let index = 0; index < 3; index++) select.append(document.createElement('option'));
    select.append(document.createElement('optgroup'));
    await flush();

    expect(getSkinAdapterStats().nodesSeen - seenBefore).toBe(0);
  });

  it('has no registered adapter that targets a dropdown item, which the scheduler skips', () => {
    const targetsDropdownItem = /(^|[\s,>+~(])(option|optgroup)(?![\w-])/u;
    expect(SKIN_ADAPTERS.filter((adapter) => targetsDropdownItem.test(adapter.selector)).map((a) => a.name)).toEqual(
      [],
    );
  });

  it('keeps running other adapters when one throws', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { adapter: broken } = marker('b', {
      adapt: vi.fn(() => {
        throw new Error('boom');
      }),
    });
    const { adapter: healthy } = marker('c', { selector: '.b' });
    stop = startSkinAdapters([broken, healthy]);
    const element = add('b');
    await flush();

    expect(element.dataset.c).toBe('on');
    expect(error).toHaveBeenCalledWith('[Overclock] adapter b failed', expect.any(Error));
    error.mockRestore();
  });

  it('runs skinned adapters only while a design system is active', async () => {
    const { adapter, adapt } = marker('s', { looks: 'skinned' });
    const plain = add('s');
    stop = startSkinAdapters([adapter]);
    expect(plain.dataset.s).toBeUndefined();
    stop();

    document.documentElement.removeAttribute('data-oc-ds');
    stop = startSkinAdapters([adapter]);
    add('s');
    await flush();
    expect(adapt).not.toHaveBeenCalled();
  });

  it('runs restyled adapters in every look that carries the oc-skin class', async () => {
    document.documentElement.className = 'oc-skin';
    const revert = vi.fn();
    const { adapter, adapt } = marker('l', { looks: 'restyled', revert });
    add('l');
    stop = startSkinAdapters([adapter]);
    expect(adapt).toHaveBeenCalledOnce();

    document.documentElement.className = '';
    await flush();
    expect(revert).toHaveBeenCalledOnce();
  });

  it('reverts when the look stops being skinned and adapts again when it comes back', async () => {
    document.documentElement.dataset.ocDs = 'overclock';
    const revert = vi.fn((element: HTMLElement) => {
      delete element.dataset.r;
    });
    const { adapter, adapt } = marker('r', { looks: 'skinned', revert });
    const element = add('r');
    stop = startSkinAdapters([adapter]);
    expect(element.dataset.r).toBe('on');

    document.documentElement.removeAttribute('data-oc-ds');
    await flush();
    expect(revert).toHaveBeenCalledOnce();
    expect(element.dataset.r).toBeUndefined();

    document.documentElement.dataset.ocDs = 'overclock';
    await flush();
    expect(element.dataset.r).toBe('on');
    expect(adapt).toHaveBeenCalledTimes(2);
  });

  it('skips adapters whose page filter does not match', () => {
    const { adapter } = marker('m', { matches: () => false });
    const element = add('m');
    stop = startSkinAdapters([adapter]);
    expect(element.dataset.m).toBeUndefined();
  });

  it('defers parsed adapters until the DOM is parsed', async () => {
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const { adapter, adapt } = marker('p', { when: 'parsed' });
    const element = add('p');
    stop = startSkinAdapters([adapter]);
    add('p');
    await flush();
    expect(adapt).not.toHaveBeenCalled();

    readyState.mockReturnValue('interactive');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(element.dataset.p).toBe('on');
    expect(adapt).toHaveBeenCalledTimes(2);

    add('p');
    await flush();
    expect(adapt).toHaveBeenCalledTimes(3);
    readyState.mockRestore();
  });

  it.each([
    [
      'a gym row',
      '<div class="contests-table"><table><tbody><tr data-contestid="1"><td class="p"><a href="/gym/1"></a></td></tr> </tbody></table></div>',
      1,
    ],
    [
      'a past contest row',
      '<div class="contests-table"><table><tbody><tr data-contestid="1"><td class="p"><a href="/contest/1"></a></td></tr> </tbody></table></div>',
      0,
    ],
    [
      'a date of a table',
      '<div id="pageContent"><div class="datatable"><table><tbody><tr><td><span class="p format-time"></span> </td></tr></tbody></table></div></div>',
      1,
    ],
    [
      "a row of a person's contests",
      '<table class="user-contests-table"><tbody><tr><td><a class="p" href="/contest/1"></a></td></tr> </tbody></table>',
      1,
    ],
    [
      'a row of a rating list',
      '<div class="ratingsDatatable"><table><tbody><tr><td class="p"></td></tr> </tbody></table></div>',
      1,
    ],
    ['the settings form', '<form id="settings-form"><i class="p"></i></form> ', 1],
    [
      'the year list of an activity that still arrives',
      '<div class="_UserActivityFrame_frame"><select class="p" name="yearSelect"></select> </div>',
      1,
    ],
  ])('adapts %s before DOMContentLoaded only when it is an early part', async (_part, html, times) => {
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const { adapter, adapt } = marker('p', { when: 'parsed' });
    stop = startSkinAdapters([adapter]);
    add('page').innerHTML = html;
    await flush();
    expect(adapt).toHaveBeenCalledTimes(times);
    readyState.mockRestore();
  });

  it("does not take Overclock's own node after a part for the end of that part", async () => {
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const { adapter, adapt } = marker('p', { when: 'parsed' });
    stop = startSkinAdapters([adapter]);
    const list = add('contestList');
    list.innerHTML = '<div class="datatable"><b class="p"></b></div><div class="oc oc-post-search"></div>';
    await flush();
    expect(adapt).not.toHaveBeenCalled();
    list.append('\n');
    await flush();
    expect(adapt).toHaveBeenCalledTimes(1);
    readyState.mockRestore();
  });

  it('adapts the upcoming contests as soon as their list is parsed, before DOMContentLoaded', async () => {
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const { adapter, adapt } = marker('p', { when: 'parsed' });
    stop = startSkinAdapters([adapter]);
    const list = add('contestList');
    list.innerHTML = '<div class="datatable"><b class="p"></b></div>';
    await flush();
    expect(adapt).not.toHaveBeenCalled();
    list.append('\n');
    await flush();
    expect(adapt).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(adapt).toHaveBeenCalledTimes(1);
    readyState.mockRestore();
  });
});
