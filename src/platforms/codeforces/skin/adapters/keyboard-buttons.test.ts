import {
  catalogActionButton,
  noticeCloseButton,
  popupCloseButton,
  popupCloseName,
  popupTextButton,
} from './keyboard-buttons';

function timeFilter(): { icon: HTMLElement; menu: HTMLElement; option: HTMLElement } {
  document.body.innerHTML = `
    <div>
      <i class="_CatalogViewFrame_catalog-action-icon _CatalogViewFrame_filter-time" title="Filter by time"></i>
      <ul class="_CatalogViewFrame_choose-time" data-open="false"><li>Day</li></ul>
    </div>`;
  return {
    icon: document.querySelector<HTMLElement>('i')!,
    menu: document.querySelector<HTMLElement>('ul')!,
    option: document.querySelector<HTMLElement>('li')!,
  };
}

const press = (target: HTMLElement, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
};

describe('catalog action button', () => {
  it('opens from the keyboard and clicks once when adapted twice', () => {
    const { icon } = timeFilter();
    const clicks = vi.fn();
    icon.addEventListener('click', clicks);
    catalogActionButton.adapt(icon);
    catalogActionButton.adapt(icon);
    expect([icon.tabIndex, icon.getAttribute('role'), icon.getAttribute('aria-label')]).toEqual([
      0,
      'button',
      'Filter by time',
    ]);
    press(icon, 'Enter');
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it('closes the open time menu on Escape and gives focus back to the icon, with no listener on the document', () => {
    const { icon, menu, option } = timeFilter();
    const documentListener = vi.spyOn(document, 'addEventListener');
    catalogActionButton.adapt(icon);
    menu.setAttribute('data-open', 'true');
    option.focus();
    press(option, 'Escape');
    expect([menu.getAttribute('data-open'), menu.style.display, icon.getAttribute('aria-expanded')]).toEqual([
      'false',
      'none',
      'false',
    ]);
    expect(document.activeElement).toBe(icon);
    expect(documentListener).not.toHaveBeenCalled();
  });
});

describe('notice close button', () => {
  it.each(['infobar-close', 'diff-notifier-close'])('gives %s a name and closes once from the keyboard', (name) => {
    document.body.innerHTML = `<div class="alert"><span class="${name}">×</span></div>`;
    const cross = document.querySelector<HTMLElement>('span')!;
    const clicks = vi.fn();
    cross.addEventListener('click', clicks);
    expect(cross.matches(noticeCloseButton.selector)).toBe(true);
    noticeCloseButton.adapt(cross);
    noticeCloseButton.adapt(cross);
    expect([cross.tabIndex, cross.getAttribute('role'), cross.getAttribute('aria-label')]).toEqual([
      0,
      'button',
      'Close message',
    ]);
    press(cross, ' ');
    expect(clicks).toHaveBeenCalledTimes(1);
  });
});

describe('popup buttons', () => {
  it('names every cross "Close" and presses the site\'s own blocks from the keyboard', () => {
    document.body.innerHTML = `
      <div id="facebox"><a class="close" href="#"><img alt=""></a></div>
      <div id="jGrowl"><div class="jGrowl-notification"><div class="close">×</div></div><div class="jGrowl-closer">[ close all ]</div></div>
      <div class="drafts-popup"><div class="drafts-close">×</div><span class="drafts-button">Use it</span></div>
      <div id="cboxClose">close</div>`;
    popupCloseName.adapt(document.querySelector<HTMLElement>(popupCloseName.selector)!);
    const crosses = [...document.querySelectorAll<HTMLElement>(popupCloseButton.selector)];
    const texts = [...document.querySelectorAll<HTMLElement>(popupTextButton.selector)];
    expect([crosses.length, texts.length]).toEqual([3, 2]);
    crosses.forEach((cross) => {
      popupCloseButton.adapt(cross);
    });
    texts.forEach((text) => {
      popupTextButton.adapt(text);
    });
    expect(document.querySelectorAll('[aria-label="Close"]')).toHaveLength(4);
    for (const button of [...crosses, ...texts]) {
      const clicks = vi.fn();
      button.addEventListener('click', clicks);
      press(button, 'Enter');
      expect([button.tabIndex, button.getAttribute('role'), clicks.mock.calls.length]).toEqual([0, 'button', 1]);
    }
  });
});
