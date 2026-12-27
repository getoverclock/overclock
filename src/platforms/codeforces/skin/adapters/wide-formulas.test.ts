import { markWideFormulas, markWideTables, WIDE_FORMULA_ATTRIBUTE, WIDE_TABLE_ATTRIBUTE } from './wide-formulas';

const endsAt = (selector: string, right: number): void => {
  for (const node of document.querySelectorAll(selector))
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({ right } as DOMRect);
};

describe('wide formulas', () => {
  it('marks only a formula of a line that ends past its paragraph', () => {
    document.body.innerHTML =
      '<div class="ttypography"><p><span class="MathJax" id="wide"></span><span class="MathJax" id="fits"></span></p>' +
      '<div class="MathJax_Display"><span class="MathJax" id="block"></span></div></div>';
    endsAt('p, .MathJax_Display', 336);
    endsAt('#wide, #block', 355);
    endsAt('#fits', 336.4);
    const text = document.querySelector('.ttypography');
    if (!text) throw new Error('no text');
    markWideFormulas(text);
    expect([...document.querySelectorAll(`[${WIDE_FORMULA_ATTRIBUTE}]`)].map(({ id }) => id)).toEqual(['wide']);
  });
});

describe('wide tables', () => {
  it('marks only a table that ends past what holds it', () => {
    document.body.innerHTML =
      '<div class="ttypography"><center><table id="wide"></table><table id="fits"></table></center></div>';
    endsAt('center', 600);
    endsAt('#wide', 1049);
    endsAt('#fits', 600.4);
    markWideTables(document.querySelector('.ttypography')!);
    expect([...document.querySelectorAll(`[${WIDE_TABLE_ATTRIBUTE}]`)].map(({ id }) => id)).toEqual(['wide']);
  });
});
