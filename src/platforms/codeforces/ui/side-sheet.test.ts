import { openSideSheet } from './side-sheet';

describe('closing a side sheet', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('removes a sheet with no exit transition 50 ms after it closes', () => {
    vi.useFakeTimers();
    const sheet = openSideSheet({ title: 'Peek', body: 'Statement' });
    expect(getComputedStyle(sheet.element).transitionDuration).toBe('');
    sheet.close();
    vi.advanceTimersByTime(49);
    expect(sheet.element.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(sheet.element.isConnected).toBe(false);
  });
});

describe('the focus after a side sheet', () => {
  it('goes back to where it was and leaves the page at its place', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const sheet = openSideSheet({ title: 'Settings', body: 'Rows', modal: true });
    const focus = vi.spyOn(opener, 'focus');
    sheet.close();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    opener.remove();
  });
});

describe('a modal side sheet', () => {
  it('opens as a modal dialog and closes on a click beside it, not on a click inside it', () => {
    const sheet = openSideSheet({ title: 'Settings', body: 'Rows', modal: true });
    expect(sheet.element.hasAttribute('open')).toBe(true);
    vi.spyOn(sheet.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(800, 0, 400, 600));
    sheet.element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 900, clientY: 300 }));
    expect(sheet.element.hasAttribute('data-oc-sheet')).toBe(true);
    sheet.element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: 300 }));
    expect(sheet.element.hasAttribute('data-oc-sheet')).toBe(false);
  });
});
