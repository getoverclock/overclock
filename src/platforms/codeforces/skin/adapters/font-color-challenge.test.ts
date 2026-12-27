import { fontColorChallenge } from './font-color-challenge';

describe('fontColorChallenge', () => {
  it('runs only on pages with challenge counts', () => {
    expect(fontColorChallenge.matches?.(new URL('https://codeforces.com/contest/2294/standings'))).toBe(true);
    expect(fontColorChallenge.matches?.(new URL('https://codeforces.com/contest/2294/hacks'))).toBe(true);
    expect(fontColorChallenge.matches?.(new URL('https://codeforces.com/problemset/status'))).toBe(true);
    expect(fontColorChallenge.matches?.(new URL('https://codeforces.com/blog/entry/1'))).toBe(false);
  });

  it('marks a font color as a tone and restores the attribute on revert', () => {
    const font = document.createElement('font' as keyof HTMLElementTagNameMap);
    font.setAttribute('color', 'green');
    expect(font.matches(fontColorChallenge.selector)).toBe(true);

    fontColorChallenge.adapt(font);
    fontColorChallenge.adapt(font);
    expect(font.hasAttribute('color')).toBe(false);
    expect(font.getAttribute('data-oc-challenge')).toBe('ok');

    fontColorChallenge.revert?.(font);
    expect(font.getAttribute('color')).toBe('green');
    expect(font.hasAttribute('data-oc-challenge')).toBe(false);
  });

  it('moves an inline red color to a tone and keeps the other inline styles', () => {
    const span = document.createElement('span');
    span.setAttribute('style', 'color: red !important; font-weight: bold');

    fontColorChallenge.adapt(span);
    expect(span.style.getPropertyValue('color')).toBe('');
    expect(span.style.fontWeight).toBe('bold');
    expect(span.getAttribute('data-oc-challenge')).toBe('bad');

    fontColorChallenge.revert?.(span);
    expect(span.style.getPropertyValue('color')).toBe('red');
    expect(span.style.getPropertyPriority('color')).toBe('important');
  });

  it('leaves colors it does not know untouched', () => {
    const span = document.createElement('span');
    span.setAttribute('style', 'color: #123456');

    fontColorChallenge.adapt(span);
    expect(span.style.getPropertyValue('color')).not.toBe('');
    expect(span.hasAttribute('data-oc-challenge')).toBe(false);
  });
});
