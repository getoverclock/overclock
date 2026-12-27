import { savePicture } from './save-picture';

describe('savePicture', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gives the address back as soon as the download has started, and puts no link into the page', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:card');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
    const pressed: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      pressed.push(`${this.href} ${this.download} ${String(this.isConnected)}`);
    });
    savePicture(new File(['x'], 'expert-post.png'));
    expect(pressed).toEqual(['blob:card expert-post.png false']);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:card');
  });
});
