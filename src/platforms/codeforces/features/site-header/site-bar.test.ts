import { SiteBar } from './site-bar';

const MENU = `
  <ul class="main-menu-list">
    <li><a href="/">Home</a></li>
    <li><a href="/contests">Contests</a></li>
    <li><a href="/gyms">Gym</a></li>
    <li class="current"><a href="/problemset">Problemset</a></li>
    <li><a href="/ratings">Rating</a></li>
    <li><a href="/edu/courses">Edu</a></li>
    <li><a href="/help">Help</a></li>
  </ul>`;
const SITE_ORDER = ['/', '/contests', '/gyms', '/problemset', '/ratings', '/edu/courses', '/help'];

let measured: (() => void) | null = null;
const observed = new Set<Element>();

/** A layout for the parts of the bar: happy-dom has none. Tabs are 60 px wide, More 70, the tools start at `toolsAt`. */
function layOut(bar: SiteBar, options: { toolsAt: number; tokens?: Record<string, string>; narrowed?: string }): void {
  const box = (width: number, left = 0): DOMRect => new DOMRect(left, 0, width, 32);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === bar.tools) return box(200, options.toolsAt);
    if (this.matches('.oc-nav__more')) return box(70);
    if (this.matches('a.oc-nav__item')) return box((this as HTMLElement).dataset.key === options.narrowed ? 0 : 60);
    return box(0);
  });
  const tokens: Record<string, string> = { '--oc-nav-fit': 'measure', '--oc-nav-place': 'start', ...options.tokens };
  vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
    () =>
      ({
        flexDirection: 'row',
        columnGap: '0px',
        getPropertyValue: (name: string) => tokens[name] ?? '',
      }) as unknown as CSSStyleDeclaration,
  );
  measured?.();
}

const shown = (bar: SiteBar): (string | undefined)[] =>
  [...bar.nav.querySelectorAll<HTMLElement>('a.oc-nav__item:not([data-overflow], [data-in-more])')].map(
    (tab) => tab.dataset.key,
  );
const more = (bar: SiteBar): HTMLElement => {
  const button = bar.nav.querySelector<HTMLElement>('.oc-nav__more');
  if (!button) throw new Error('no More button');
  return button;
};

describe('SiteBar', () => {
  beforeEach(() => {
    observed.clear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          measured = callback;
        }

        observe(part: Element): void {
          observed.add(part);
        }

        disconnect(): void {
          observed.clear();
        }
      },
    );
    document.body.innerHTML = MENU;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const draw = (layout = { order: SITE_ORDER, hidden: ['/help'] }, withPractice = false): SiteBar => {
    const bar = new SiteBar();
    bar.renderNav(layout, withPractice);
    return bar;
  };

  it('has a Practice tab after Problemset for a person with the My practice page, and it gives way after Gym and Edu', () => {
    const bar = draw({ order: [], hidden: [] }, true);
    const link = bar.nav.querySelector<HTMLAnchorElement>('a[data-key="#oc-practice"]');
    expect(link?.getAttribute('href')).toBe('#oc-practice');
    layOut(bar, { toolsAt: 1000 });
    expect(shown(bar)).toEqual(['/', '/contests', '/problemset', '#oc-practice', '/ratings', '/gyms', '/edu/courses']);
    layOut(bar, { toolsAt: 380 });
    expect(shown(bar)).toEqual(['/', '/contests', '/problemset', '#oc-practice', '/ratings']);
    expect(draw({ order: [], hidden: [] }).nav.querySelector('[data-key="#oc-practice"]')).toBeNull();
  });

  it('has no Jump to field while the command palette is off, and has it again once the palette is on', () => {
    const bar = draw();
    const jump = bar.tools.querySelector<HTMLElement>('.oc-jump');
    expect(jump?.hidden).toBe(false);
    bar.setPalette(false);
    expect(jump?.hidden).toBe(true);
    bar.setPalette(true);
    expect(jump?.hidden).toBe(false);
  });

  it('marks Practice as the current tab while its view is open, and the tab of the page again after it closes', async () => {
    const bar = draw({ order: [], hidden: [] }, true);
    const current = (): (string | undefined)[] =>
      [...bar.nav.querySelectorAll<HTMLElement>('[aria-current="page"]')].map((tab) => tab.dataset.key);
    expect(current()).toEqual(['/problemset']);
    location.hash = '#oc-practice';
    document.documentElement.classList.add('oc-view-open');
    await vi.waitFor(() => {
      expect(current()).toEqual(['#oc-practice']);
    });
    document.documentElement.classList.remove('oc-view-open');
    await vi.waitFor(() => {
      expect(current()).toEqual(['/problemset']);
    });
    location.hash = '';
  });

  it('has one link home with one name, whatever the style shows of it', () => {
    const home = draw().root.querySelector('.oc-home');
    expect(home?.getAttribute('aria-label')).toBe('Codeforces home');
    expect(home?.textContent).toBe('');
  });

  it('keeps the name of every tab in the page, with its icon hidden from screen readers', () => {
    for (const tab of draw().nav.querySelectorAll('a.oc-nav__item')) {
      expect(tab.querySelector('.oc-nav__label')?.textContent).toBe(tab.getAttribute('data-label'));
      expect(tab.querySelector('.oc-nav__icon')?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('measures the wrap, the name, the tools, More and every tab, but not the bar, which its own change could resize', () => {
    const bar = draw();
    expect(observed).toContain(bar.root);
    expect(observed).toContain(bar.root.querySelector('.oc-home'));
    expect(observed).toContain(bar.tools);
    expect(observed.size).toBeGreaterThanOrEqual(4 + bar.nav.querySelectorAll('a.oc-nav__item').length);
    expect(observed).not.toContain(bar.root.querySelector('header.oc-bar'));
  });

  it('moves tabs into More by priority and brings each one back when there is room again', () => {
    const bar = draw();
    const all = ['/', '/contests', '/gyms', '/problemset', '/ratings', '/edu/courses'];
    layOut(bar, { toolsAt: 1000 });
    expect(shown(bar)).toEqual(all);
    layOut(bar, { toolsAt: 330 });
    expect(shown(bar)).toEqual(['/', '/contests', '/problemset', '/ratings']);
    layOut(bar, { toolsAt: 1000 });
    expect(shown(bar)).toEqual(all);
    expect(more(bar).querySelector('.oc-nav__label')?.textContent).toBe('More');
  });

  it("gives More the name and the icon of the current tab while that tab is inside it, and keeps the button's parts", () => {
    const bar = draw({ order: SITE_ORDER, hidden: ['/problemset'] });
    layOut(bar, { toolsAt: 1000 });
    expect(more(bar).querySelector('.oc-nav__label')?.textContent).toBe('Problemset');
    expect(more(bar).dataset.key).toBe('/problemset');
    expect(more(bar).hasAttribute('data-current')).toBe(true);
    expect(more(bar).querySelector('.oc-nav__chev')).not.toBeNull();
  });

  it('puts every tab into More for a style whose tabs are a menu', () => {
    const bar = draw();
    layOut(bar, { toolsAt: 1000, tokens: { '--oc-nav-fit': 'menu' } });
    expect(shown(bar)).toEqual([]);
    expect(more(bar).dataset.label).toBe('Problemset');
  });

  it('skips a tab without a box, such as Home while the house stands before the row', () => {
    const bar = draw();
    layOut(bar, { toolsAt: 1000, narrowed: '/' });
    expect(bar.nav.style.getPropertyValue('--oc-nav-x')).toBe('120px');
    expect(bar.nav.querySelector('a[data-key="/"]')?.hasAttribute('data-overflow')).toBe(false);
  });

  it('starts the mark after the padding of the row', () => {
    const bar = draw();
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
      () =>
        ({
          flexDirection: 'row',
          columnGap: '2px',
          paddingLeft: '3px',
          getPropertyValue: () => '',
        }) as unknown as CSSStyleDeclaration,
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(this === bar.tools ? 1000 : 0, 0, 60, 32);
    });
    measured?.();
    expect(bar.nav.style.getPropertyValue('--oc-nav-x')).toBe(`${String(3 + 3 * 62)}px`);
  });
});
