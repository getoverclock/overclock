import { compareButtonWidth } from './compare-button-width';

describe('compareButtonWidth', () => {
  it('removes the inline width and restores it on revert', () => {
    const button = document.createElement('button');
    button.className = 'showDiff';
    button.setAttribute('style', 'padding: 0.05em; width: 80px;');
    expect(button.matches(compareButtonWidth.selector)).toBe(true);

    compareButtonWidth.adapt(button);
    expect(button.style.width).toBe('');
    expect(button.style.padding).toBe('0.05em');

    compareButtonWidth.revert?.(button);
    expect(button.style.width).toBe('80px');
  });
});
