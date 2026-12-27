import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getSettings, saveSettings } from '@/settings/settings';

import { openSideSheet } from './side-sheet';
import { clampSheetWidth, sheetMaxWidth, sheetWidthAfterKey } from './side-sheet-resize';

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const afterSaveDelay = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 320));

describe('side sheet width limits', () => {
  it('holds a width between 360 px and the smaller of 960 px and 60% of the window', () => {
    expect(clampSheetWidth(200, 1440)).toBe(360);
    expect(clampSheetWidth(500, 1440)).toBe(500);
    expect(clampSheetWidth(2000, 1920)).toBe(960);
    expect(clampSheetWidth(900, 1280)).toBe(768);
  });

  it('keeps 360 px when the window is narrower than the minimum allows', () => {
    expect(sheetMaxWidth(400)).toBe(360);
    expect(clampSheetWidth(700, 400)).toBe(360);
  });

  it('steps 16 px with the arrows, 64 px with Shift, and goes to the limits with Home and End', () => {
    expect(sheetWidthAfterKey('ArrowLeft', false, 420, 1440)).toBe(436);
    expect(sheetWidthAfterKey('ArrowRight', false, 420, 1440)).toBe(404);
    expect(sheetWidthAfterKey('ArrowLeft', true, 420, 1440)).toBe(484);
    expect(sheetWidthAfterKey('ArrowRight', true, 380, 1440)).toBe(360);
    expect(sheetWidthAfterKey('Home', false, 600, 1440)).toBe(360);
    expect(sheetWidthAfterKey('End', false, 600, 1440)).toBe(864);
    expect(sheetWidthAfterKey('a', false, 600, 1440)).toBeNull();
  });
});

describe('resizable side sheet', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    document.body.replaceChildren();
  });

  const open = () => openSideSheet({ title: 'Peek', body: 'Statement', widthSetting: 'problemPeekWidth' });
  const handleOf = (sheet: HTMLElement): HTMLElement => {
    const handle = sheet.querySelector<HTMLElement>('[role="separator"]');
    if (!handle) throw new Error('no resize handle');
    return handle;
  };
  const press = (handle: HTMLElement, key: string, shiftKey = false): void => {
    handle.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
  };

  it('opens at the saved width from the page copy and names its limits for screen readers', () => {
    localStorage.setItem('oc-sheet-width:problemPeekWidth', '600');
    const sheet = open();
    const element = sheet.element;
    const handle = handleOf(element);
    expect(element.style.getPropertyValue('--oc-sheet-size')).toBe('600px');
    expect(handle.getAttribute('aria-orientation')).toBe('vertical');
    expect(handle.getAttribute('aria-label')).toBe('Resize panel');
    expect(handle.getAttribute('aria-valuemin')).toBe('360');
    expect(handle.getAttribute('aria-valuenow')).toBe('600');
    expect(handle.tabIndex).toBe(0);
    sheet.close();
  });

  it('saves a keyboard change and resets to the default with Enter', async () => {
    const sheet = open();
    const element = sheet.element;
    const handle = handleOf(element);
    const start = Number(handle.getAttribute('aria-valuenow'));
    press(handle, 'ArrowLeft', true);
    expect(handle.getAttribute('aria-valuenow')).toBe(String(start + 64));
    await afterSaveDelay();
    expect((await getSettings()).problemPeekWidth).toBe(start + 64);
    expect(localStorage.getItem('oc-sheet-width:problemPeekWidth')).toBe(String(start + 64));
    press(handle, 'Enter');
    await afterSaveDelay();
    expect(handle.getAttribute('aria-valuenow')).toBe(String(start));
    expect((await getSettings()).problemPeekWidth).toBeNull();
    sheet.close();
  });

  it('writes the setting once for a held arrow key, also when the sheet closes at once', async () => {
    const set = vi.spyOn(fakeBrowser.storage.sync, 'set').mockClear();
    const sheet = open();
    const handle = handleOf(sheet.element);
    const start = Number(handle.getAttribute('aria-valuenow'));
    for (let i = 0; i < 5; i++) press(handle, 'ArrowLeft');
    await settle();
    expect(set).not.toHaveBeenCalled();
    sheet.close();
    await settle();
    expect(set).toHaveBeenCalledOnce();
    expect((await getSettings()).problemPeekWidth).toBe(start + 80);
  });

  it('follows a width saved in another tab', async () => {
    const sheet = open();
    const element = sheet.element;
    await saveSettings({ problemPeekWidth: 520 });
    await settle();
    expect(element.style.getPropertyValue('--oc-sheet-size')).toBe('520px');
    expect(localStorage.getItem('oc-sheet-width:problemPeekWidth')).toBe('520');
    sheet.close();
  });
});
