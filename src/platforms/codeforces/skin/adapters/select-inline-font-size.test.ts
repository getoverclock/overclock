import { selectInlineFontSize } from './select-inline-font-size';

describe('selectInlineFontSize', () => {
  it('removes the inline font size and restores it on revert', () => {
    const select = document.createElement('select');
    select.setAttribute('style', 'font-size: 1.0rem !important; width: 5em');
    expect(select.matches(selectInlineFontSize.selector)).toBe(true);

    selectInlineFontSize.adapt(select);
    expect(select.style.getPropertyValue('font-size')).toBe('');
    expect(select.style.width).toBe('5em');

    selectInlineFontSize.revert?.(select);
    expect(select.style.getPropertyValue('font-size')).toBe('1rem');
    expect(select.style.getPropertyPriority('font-size')).toBe('important');
  });
});
