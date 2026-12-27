import { BAR_STYLES, type BarStyle, DEFAULT_TOP_BAR, TAB_LIGHTS, type TopBarSettings } from '@/themes/bar-styles';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { topBarSection, type TopBarSectionOptions } from './top-bar-section';

const save = vi.fn<(next: TopBarSettings) => void>();
const editTabs = vi.fn();

function draw(options: Partial<TopBarSectionOptions> = {}): HTMLElement {
  const section = topBarSection({
    topBar: { ...DEFAULT_TOP_BAR },
    opened: { ...DEFAULT_TOP_BAR },
    drawn: true,
    ratingDisplay: 'shown',
    sources: { mark: null, account: null, hasJump: true },
    save,
    homeMark: document.createElement('div'),
    editTabs,
    ...options,
  });
  document.body.replaceChildren(section);
  return section;
}
const button = (section: HTMLElement, text: string): HTMLButtonElement => {
  const found = [...section.querySelectorAll('button')].find((node) => node.textContent === text);
  if (!found) throw new Error(`no ${text} button`);
  return found;
};
/** The list of styles with a second one, which the next version may have. */
function addStyle(): void {
  (BAR_STYLES as unknown as BarStyle[]).push({
    id: 'second',
    label: 'Second',
    group: 'compact',
    bestFor: 'A test of the picker',
    height: 40,
  });
}

describe('the Top bar group of Customize Overclock', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          // The preview's mark needs a layout, which happy-dom has not.
        }

        disconnect(): void {
          // Nothing is observed.
        }
      },
    );
    save.mockClear();
    editTabs.mockClear();
  });

  afterEach(() => {
    (BAR_STYLES as unknown as BarStyle[]).splice(1);
    vi.unstubAllGlobals();
  });

  it('draws no picker and no option that nobody can choose while there is one style', () => {
    expect(BAR_STYLES).toHaveLength(1);
    const section = draw();
    expect(section.querySelector('.oc-bar-picker, .oc-bar-card')).toBeNull();
    expect(section.textContent).not.toContain('Everyday');
    expect(section.textContent).not.toContain('Dock');
    expect(section.querySelector('[aria-label="Current tab colour"]')).toBeNull();
    addStyle();
    expect(draw().querySelectorAll('.oc-bar-card')).toHaveLength(2);
  });

  it('shows one card per style, with a preview no key, click or screen reader can enter', () => {
    addStyle();
    const section = draw();
    const picks = [...section.querySelectorAll<HTMLElement>('.oc-bar-card__pick')];
    expect(picks.map((pick) => pick.dataset.barStyle)).toEqual(BAR_STYLES.map(({ id }) => id));
    expect(picks.filter((pick) => pick.tabIndex === 0)).toHaveLength(1);
    for (const preview of section.querySelectorAll<HTMLElement>('[data-oc-bar-preview]')) {
      expect(preview.inert).toBe(true);
      expect(preview.getAttribute('aria-hidden')).toBe('true');
      expect(preview.querySelector('[href="/problemset"], button')).toBeNull();
    }
  });

  it("draws the site's own home slot, all four tools and the person's picture without the rating in a preview", () => {
    addStyle();
    const mark = document.createElement('span');
    mark.className = 'oc-home-mark';
    const account = document.createElement('button');
    account.style.setProperty('--rank', 'var(--rank-cyan)');
    account.innerHTML = '<span class="oc-account__avatar">S</span><span class="oc-account__rating">1424</span>';
    const preview = draw({ sources: { mark, account, hasJump: true } }).querySelector(
      '.oc-bar-card [data-oc-bar-preview]',
    );
    for (const part of [
      '.oc-home',
      '.oc-home-mark',
      '.oc-jump',
      '.oc-bar__icon-button',
      '.oc-tools__bell-link',
      '.oc-account',
    ]) {
      expect(preview?.querySelectorAll(part), part).toHaveLength(1);
    }
    expect(preview?.querySelector('.oc-account')?.textContent).toBe('S');
    expect(preview?.textContent).not.toContain('1424');
    const withoutPalette = draw({ sources: { mark, account, hasJump: false } });
    expect(withoutPalette.querySelector('.oc-jump')).toBeNull();
  });

  it('puts the options before the cards, so they stay in place as the list of styles grows', () => {
    addStyle();
    const section = draw();
    const labels = section.querySelector('[aria-label="Text or icons on tabs"]');
    const picker = section.querySelector('.oc-bar-picker');
    if (!labels || !picker) throw new Error('no options or no cards');
    expect(labels.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('turns its rating option off with a reason while the rating display hides the number', () => {
    const row = (section: HTMLElement): HTMLInputElement | null => section.querySelector('input[role="switch"]');
    row(draw())?.click();
    expect(save).toHaveBeenLastCalledWith({ ...DEFAULT_TOP_BAR, rating: false });
    const hidden = draw({ ratingDisplay: 'hidden' });
    expect(row(hidden)?.disabled).toBe(true);
    expect(hidden.textContent).toContain('Problem ratings are Hidden, so your rating is too.');
  });

  it('says that fewer tabs fit with icons and names together', () => {
    expect(draw({ topBar: { ...DEFAULT_TOP_BAR, labels: 'both' } }).textContent).toContain('fewer tabs fit');
    expect(draw().textContent).not.toContain('fewer tabs fit');
  });

  it('explains itself in Classic, which keeps the native header', () => {
    const section = draw({ drawn: false });
    expect(section.textContent).toContain("Classic keeps Codeforces' own header");
    expect(section.querySelector('button')).toBeNull();
  });

  it('saves an option a person picks and nothing for a click from a page script', () => {
    const section = draw();
    clickFromPageScript(button(section, 'Icons'));
    clickFromPageScript(section.querySelector('input[role="switch"]'));
    expect(save).not.toHaveBeenCalled();
    button(section, 'Icons').click();
    expect(save).toHaveBeenLastCalledWith({ ...DEFAULT_TOP_BAR, labels: 'icons' });
    button(section, 'Always').click();
    expect(save).toHaveBeenLastCalledWith({ ...DEFAULT_TOP_BAR, sticky: 'always' });
  });

  it('shows a live piece of the bar per tab light, as one tab stop, and saves the one a person picks', () => {
    addStyle();
    const section = draw({ topBar: { ...DEFAULT_TOP_BAR, light: 'halo' } });
    const picks = [...section.querySelectorAll<HTMLElement>('.oc-light')];
    expect(picks.map((pick) => pick.dataset.value)).toEqual(TAB_LIGHTS.map(({ id }) => id));
    expect(picks.map((pick) => pick.querySelector<HTMLElement>('[data-oc-bar-preview]')?.dataset.ocBarLight)).toEqual(
      TAB_LIGHTS.map(({ id }) => id),
    );
    expect(picks.filter((pick) => pick.tabIndex === 0).map((pick) => pick.dataset.value)).toEqual(['halo']);
    expect(section.querySelector<HTMLElement>('.oc-bar-card [data-oc-bar-preview]')?.dataset.ocBarLight).toBe('halo');
    clickFromPageScript(button(section, 'HomeEmber'));
    expect(save).not.toHaveBeenCalled();
    button(section, 'HomeEmber').click();
    expect(save).toHaveBeenLastCalledWith({ ...DEFAULT_TOP_BAR, light: 'ember' });
  });

  it('turns off an option the style refuses and another one takes, and says why', () => {
    addStyle();
    const section = draw();
    expect(button(section, 'Neutral').disabled).toBe(true);
    expect(section.textContent).toContain('Dock marks the current tab with light, not with a colour.');
  });

  it('offers Undo and Reset only when they would change something', () => {
    expect(button(draw(), 'Undo').hidden).toBe(true);
    expect(button(draw(), 'Reset top bar').hidden).toBe(true);
    const opened: TopBarSettings = { ...DEFAULT_TOP_BAR, labels: 'both' };
    const section = draw({ opened, topBar: { ...DEFAULT_TOP_BAR, labels: 'icons' } });
    button(section, 'Undo').click();
    expect(save).toHaveBeenLastCalledWith(opened);
    button(section, 'Reset top bar').click();
    expect(save).toHaveBeenLastCalledWith(DEFAULT_TOP_BAR);
  });

  it('opens the tab editor, where the page has a menu to edit', () => {
    button(draw(), 'Customize tabs').click();
    expect(editTabs).toHaveBeenCalledOnce();
    expect(draw({ editTabs: null }).textContent).not.toContain('Customize tabs');
  });
});
