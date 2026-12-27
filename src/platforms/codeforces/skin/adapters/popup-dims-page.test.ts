import { PAGE_DIMMED_ATTRIBUTE, popupDimsPage } from './popup-dims-page';

const isDimmed = () => document.documentElement.hasAttribute(PAGE_DIMMED_ATTRIBUTE);
const observers = () => new Promise((done) => setTimeout(done));

function addOverlay(id: string, display: string): HTMLElement {
  const overlay = document.createElement('div');
  overlay.id = id;
  overlay.style.display = display;
  document.body.append(overlay);
  popupDimsPage.adapt(overlay);
  return overlay;
}

describe('popupDimsPage', () => {
  afterEach(() => {
    for (const overlay of document.querySelectorAll<HTMLElement>(popupDimsPage.selector)) {
      popupDimsPage.revert?.(overlay);
      overlay.remove();
    }
  });

  it('marks the page while the overlay of a facebox popup is there', async () => {
    const overlay = addOverlay('facebox_overlay', 'none');
    expect(isDimmed()).toBe(false);
    overlay.style.display = 'block';
    await observers();
    expect(isDimmed()).toBe(true);
    overlay.remove();
    await observers();
    expect(isDimmed()).toBe(false);
  });

  it('follows the overlay colorbox keeps in the page', async () => {
    const overlay = addOverlay('cboxOverlay', 'none');
    for (const display of ['block', 'none', 'block']) {
      overlay.style.display = display;
      await observers();
      expect(isDimmed()).toBe(display === 'block');
    }
  });

  it('clears the mark and stops when the look ends', async () => {
    const overlay = addOverlay('cboxOverlay', 'block');
    expect(isDimmed()).toBe(true);
    popupDimsPage.revert?.(overlay);
    overlay.style.display = 'inline';
    await observers();
    expect(isDimmed()).toBe(false);
  });
});
