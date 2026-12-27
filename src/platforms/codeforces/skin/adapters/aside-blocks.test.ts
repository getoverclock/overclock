import { asideFold, asidePersonalBox, asideRead, asideShape, isAsideBlockShown } from './aside-blocks';

describe('asideFold', () => {
  const box = (title: string): string =>
    `<div class="roundbox sidebox top-contributed"><div class="caption titled">${title}</div><table class="rtable"></table></div>`;
  const draw = (): HTMLElement[] => {
    document.body.innerHTML = `<div id="sidebar">${box('Top rated')}${box('Top contributors')}</div>`;
    const captions = [...document.querySelectorAll<HTMLElement>(asideFold.selector)];
    for (const caption of captions) asideFold.adapt(caption);
    return captions;
  };

  beforeEach(() => {
    localStorage.clear();
  });

  it('closes the top contributors of home until a click, and remembers it', () => {
    const [caption, ...others] = draw();
    expect([caption?.textContent, others.length]).toEqual(['Top contributors', 0]);
    expect(caption?.getAttribute('aria-expanded')).toBe('false');
    caption?.click();
    expect(caption?.parentElement?.hasAttribute('data-oc-open')).toBe(true);
    expect(draw()[0]?.getAttribute('aria-expanded')).toBe('true');
  });

  it('leaves the caption as it came', () => {
    const [caption] = draw();
    if (!caption) throw new Error('no caption');
    asideFold.revert?.(caption);
    expect(caption.outerHTML).toBe('<div class="caption titled">Top contributors</div>');
  });
});

describe('asidePersonalBox', () => {
  const adapt = (chooser: string) => {
    document.body.innerHTML = `<div id="header"><div class="lang-chooser">${chooser}</div></div>
      <div id="sidebar"><div class="sidebox"><div class="personal-sidebar"></div></div></div>`;
    const box = document.querySelector<HTMLElement>(asidePersonalBox.selector);
    if (!box) throw new Error('no personal box');
    asidePersonalBox.adapt(box);
    return document.documentElement.classList.contains('oc-account-menu');
  };

  afterEach(() => {
    document.documentElement.classList.remove('oc-account-menu');
  });

  it('takes the box out only for a user the account menu serves', () => {
    expect(adapt('<a href="/enter">Enter</a>')).toBe(false);
    expect(adapt('<a href="/profile/tourist">tourist</a>')).toBe(true);
  });
});

describe('the mark of a read aside', () => {
  const page = (html: string) => {
    document.body.innerHTML = html;
    const [aside, content] = ['#sidebar', '#pageContent'].map((id) => document.querySelector<HTMLElement>(id));
    if (!aside || !content) throw new Error('no page');
    return { aside, content };
  };

  it('comes when the content starts, so a box that never gets a name is seen', () => {
    const { aside, content } = page('<div id="sidebar"><div class="sidebox"></div></div><div id="pageContent"></div>');
    expect(aside.hasAttribute('data-oc-aside-read')).toBe(false);
    asideShape.adapt(content);
    expect(aside.hasAttribute('data-oc-aside-read')).toBe(true);
  });

  it('comes at the latest with the parsed page', () => {
    const { aside } = page('<div id="pageContent"></div><div id="sidebar"><div class="sidebox"></div></div>');
    expect(asideRead.when).toBe('parsed');
    asideRead.adapt(aside);
    expect(aside.hasAttribute('data-oc-aside-read')).toBe(true);
  });
});

describe('isAsideBlockShown', () => {
  it.each([
    ['pay-attention', '/', true],
    ['pay-attention', '/contests', true],
    ['pay-attention', '/contests/2291,2299', true],
    ['pay-attention', '/problemset', false],
    ['pay-attention', '/profile/tourist', false],
    ['personal', '/', true],
    ['personal', '/blog/entry/159436', false],
    ['top-rated', '/', true],
    ['top-rated', '/ratings', false],
    ['top-rated', '/ratings/friends/true', false],
    ['top-rated', '/top', false],
    ['recent-actions', '/', true],
    ['recent-actions', '/blog/entry/159436', true],
    ['recent-actions', '/blog/tourist', true],
    ['recent-actions', '/recent-actions', false],
    ['recent-actions', '/settings/general', false],
  ] as const)('%s on %s is %s', (block, path, shown) => {
    expect(isAsideBlockShown(block, path)).toBe(shown);
  });
});
