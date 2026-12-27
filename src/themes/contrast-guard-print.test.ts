import { startContrastGuard } from './contrast-guard';

describe('the contrast guard and paper', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.className = '';
  });

  it('gives a text its own color back while the page prints, and the readable one after it', async () => {
    document.documentElement.className = 'oc-skin';
    document.body.innerHTML =
      '<div style="background-color: rgb(10, 10, 10)"><span style="color: rgb(20, 20, 20)">dark on dark</span></div>';
    const text = document.querySelector('span')!;
    vi.spyOn(text, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    startContrastGuard();
    await vi.advanceTimersByTimeAsync(500);
    const readable = text.style.color;
    expect(readable).not.toBe('rgb(20, 20, 20)');
    dispatchEvent(new Event('beforeprint'));
    expect(text.style.color).toBe('rgb(20, 20, 20)');
    dispatchEvent(new Event('afterprint'));
    await vi.advanceTimersByTimeAsync(500);
    expect(text.style.color).toBe(readable);
  });
});
