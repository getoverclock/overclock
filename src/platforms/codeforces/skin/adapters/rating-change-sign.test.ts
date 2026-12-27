import { RATING_CHANGE_ATTRIBUTE, ratingChangeSign } from './rating-change-sign';

function change(text: string): HTMLElement {
  document.body.innerHTML = `<table class="user-contests-table"><tbody><tr>${'<td></td>'.repeat(5)}<td data-oc-col="change"><span style="color:gray;font-weight:bold;">${text}</span></td></tr></tbody></table>`;
  const element = document.querySelector<HTMLElement>(ratingChangeSign.selector);
  if (!element) throw new Error('no rating change');
  return element;
}

describe('ratingChangeSign', () => {
  it.each([
    ['+42', 'rise'],
    ['-108', 'fall'],
    ['\u2212108', 'fall'],
    ['0', 'zero'],
    ['+0', 'zero'],
    ['-0', 'zero'],
    [' 7 ', 'rise'],
  ])('marks "%s" as a %s', (text, sign) => {
    const element = change(text);
    ratingChangeSign.adapt(element);
    expect(element.getAttribute(RATING_CHANGE_ATTRIBUTE)).toBe(sign);
  });

  it('leaves text that is no number alone', () => {
    const element = change('unrated');
    ratingChangeSign.adapt(element);
    expect(element.hasAttribute(RATING_CHANGE_ATTRIBUTE)).toBe(false);
  });

  it('takes the mark back on revert and never runs in Classic', () => {
    const element = change('-6');
    const native = document.body.innerHTML;
    ratingChangeSign.adapt(element);
    ratingChangeSign.revert?.(element);
    expect(document.body.innerHTML).toBe(native);
    expect(ratingChangeSign.looks).toBe('skinned');
  });
});
