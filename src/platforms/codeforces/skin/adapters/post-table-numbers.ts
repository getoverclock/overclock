import type { SkinAdapter } from './adapter';

const PLAIN_NUMBER = /^\s*[+-]?\d[\d\s.,]*$/;
/** Longer TeX is no table figure. */
const MAX_NUMBER_LENGTH = 40;
/** A cell with more formulas than this is a text, not a figure; reading them all from each one takes quadratic time. */
const MAX_CELL_FORMULAS = 20;

/** True when the TeX source is only a number ("500", "1 000", "2.5"), which reads as a figure, not as math. */
export function isPlainNumberTex(tex: string): boolean {
  return tex.length <= MAX_NUMBER_LENGTH && PLAIN_NUMBER.test(tex);
}

const written = new Map<HTMLElement, HTMLSpanElement>();

/**
 * Post authors write table figures as TeX ("$$$500$$$"), so MathJax sets them in its serif math face next to sans
 * text. A table cell whose math is only numbers shows the number as plain text in the table's own type; the MathJax
 * output stays in the page, hidden by the kit.
 */
export const postTableNumbers: SkinAdapter = {
  name: 'post-table-numbers',
  selector:
    ".topic .ttypography td script[type^='math/tex'], .topic .ttypography th script[type^='math/tex'], .comment-table .ttypography td script[type^='math/tex']",
  reason: 'Only a script can read the TeX source of a figure and write it back as plain text.',
  looks: 'skinned',
  adapt(element) {
    if (written.has(element) || !isPlainNumberTex(element.textContent)) return;
    const cell = element.closest('td, th');
    if (!(cell instanceof HTMLElement)) return;
    const scripts = cell.querySelectorAll("script[type^='math/tex']");
    if (scripts.length > MAX_CELL_FORMULAS || ![...scripts].every((script) => isPlainNumberTex(script.textContent)))
      return;
    const number = document.createElement('span');
    number.className = 'oc-math-number';
    number.textContent = element.textContent.trim();
    element.after(number);
    written.set(element, number);
    cell.dataset.ocPlainNumberMath = '';
  },
  revert(element) {
    const number = written.get(element);
    if (!number) return;
    written.delete(element);
    number.remove();
    delete element.closest<HTMLElement>('td, th')?.dataset.ocPlainNumberMath;
  },
};
