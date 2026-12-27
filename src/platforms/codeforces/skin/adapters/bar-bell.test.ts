import { barBell, drawOwnBell, moveBellIntoBar, scrollTopButton } from './bar-bell';

const PAGE = `
  <div class="oc-bar"><span data-oc-bell-slot></span></div>
  <div id="header"><div class="lang-chooser"><div>
    <div class="header-bell">
      <div class="header-bell__img"></div>
      <div class="header-bell__count">3</div>
      <div class="bell-details" style="display: none"><a href="/notifications">History</a></div>
    </div>
  </div></div></div>`;

/** The page with a bell that opens and closes its panel on a click, as Codeforces' script does, and popovers. */
function openPage(): { bell: HTMLElement; panel: HTMLElement } {
  document.documentElement.setAttribute('data-oc-ds', 'overclock');
  document.body.innerHTML = PAGE;
  const bell = document.querySelector<HTMLElement>('.header-bell');
  const panel = document.querySelector<HTMLElement>('.bell-details');
  if (!bell || !panel) throw new Error('no bell');
  bell.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
  });
  return { bell, panel };
}

/** What the browser tells a popover when it opens or closes. */
function toggle(panel: HTMLElement, newState: 'open' | 'closed'): void {
  for (const type of ['beforetoggle', 'toggle']) {
    panel.dispatchEvent(Object.assign(new Event(type), { newState }));
  }
}

describe('barBell', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-oc-ds');
    document.body.replaceChildren();
  });

  it('leaves the bell in the header while Classic is on', () => {
    document.body.innerHTML = PAGE;
    moveBellIntoBar();
    expect(document.querySelector('#header .header-bell')).not.toBeNull();
  });

  it('puts a real button with the count into the bar and the bell back into the header on revert', () => {
    const { bell, panel } = openPage();
    const attributes = (node: Element): string[] => node.getAttributeNames().filter((name) => name !== 'style');
    expect(bell.matches(barBell.selector)).toBe(true);

    barBell.adapt(bell);
    const slot = document.querySelector('[data-oc-bell-slot]');
    const button = slot?.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Notifications');
    expect(document.querySelector(`#${button?.getAttribute('aria-describedby') ?? ''}`)?.textContent).toBe('3');
    expect(bell.parentElement).toBe(slot);
    expect(panel.getAttribute('popover')).toBe('auto');

    barBell.revert?.(bell);
    expect(document.querySelector('#header .lang-chooser .header-bell')).toBe(bell);
    expect(slot?.childElementCount).toBe(0);
    expect([bell, panel].map(attributes)).toEqual([['class'], ['class']]);
    expect(panel.className).toBe('bell-details');
    expect(panel.parentElement).toBe(bell);
    expect(bell.querySelector('.header-bell__count')?.id).toBe('');
  });

  it('opens and closes the panel of Codeforces with the layer, so a closed layer never leaves it open', () => {
    const { bell, panel } = openPage();
    barBell.adapt(bell);
    const button = document.querySelector('[data-oc-bell-slot] > button');
    toggle(panel, 'open');
    expect([panel.style.display, button?.getAttribute('aria-expanded')]).toEqual(['block', 'true']);
    toggle(panel, 'closed');
    expect([panel.style.display, button?.getAttribute('aria-expanded')]).toEqual(['none', 'false']);
    barBell.revert?.(bell);
  });
});

describe('drawOwnBell', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-oc-ds');
    document.body.replaceChildren();
  });

  it('draws a link to the notifications page on a page without Codeforces bell, as on contest pages', () => {
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
    document.body.innerHTML = '<div class="oc-bar"><span data-oc-bell-slot></span></div><div id="header"></div>';
    const slot = document.querySelector<HTMLElement>('[data-oc-bell-slot]');
    if (!slot) throw new Error('no slot');
    drawOwnBell(slot, true);
    moveBellIntoBar();
    expect(slot.querySelector('a')?.getAttribute('href')).toBe('/notifications');
  });

  it('leaves the slot empty for a signed-out visitor', () => {
    document.body.innerHTML = '<span data-oc-bell-slot></span>';
    const slot = document.querySelector<HTMLElement>('[data-oc-bell-slot]');
    if (!slot) throw new Error('no slot');
    drawOwnBell(slot, false);
    expect(slot.childElementCount).toBe(0);
  });

  it('gives way to Codeforces bell when the page has one', () => {
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
    document.body.innerHTML = PAGE;
    const slot = document.querySelector<HTMLElement>('[data-oc-bell-slot]');
    if (!slot) throw new Error('no slot');
    drawOwnBell(slot, true);
    moveBellIntoBar();
    expect(slot.querySelector('a.oc-tools__bell-link')).toBeNull();
    expect(slot.querySelectorAll('.oc-tools__bell-link')).toHaveLength(1);
    expect(slot.querySelector('.header-bell')).not.toBeNull();
  });
});

describe('the count of the bell on the back to top button', () => {
  it('follows the bell, also in the name, and goes with it', async () => {
    const { bell } = openPage();
    const strip = document.createElement('div');
    strip.className = 'button-up';
    document.body.append(strip);
    barBell.adapt(bell);
    scrollTopButton.adapt(strip);
    expect(strip.getAttribute('data-oc-unread')).toBe('3');
    expect(strip.getAttribute('aria-label')).toBe('Back to top, 3 unread notifications');

    const count = bell.querySelector('.header-bell__count');
    if (count) count.textContent = '';
    await vi.waitFor(() => {
      expect(strip.hasAttribute('data-oc-unread')).toBe(false);
    });
    expect(strip.getAttribute('aria-label')).toBe('Back to top');
    if (count) count.textContent = '1';
    await vi.waitFor(() => {
      expect(strip.getAttribute('data-oc-unread')).toBe('1');
    });
    barBell.revert?.(bell);
    expect(strip.hasAttribute('data-oc-unread')).toBe(false);
  });
});

describe('scrollTopButton', () => {
  it('presses the strip with Enter', () => {
    const strip = document.createElement('div');
    strip.className = 'button-up';
    let clicks = 0;
    strip.addEventListener('click', () => clicks++);
    scrollTopButton.adapt(strip);
    strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(strip.getAttribute('role')).toBe('button');
    expect(clicks).toBe(1);
  });
});
