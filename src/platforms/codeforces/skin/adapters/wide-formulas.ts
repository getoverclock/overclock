import type { SkinAdapter } from './adapter';

export const WIDE_FORMULA_ATTRIBUTE = 'data-oc-wide-formula';
export const WIDE_TABLE_ATTRIBUTE = 'data-oc-wide-table';

const observers = new WeakMap<HTMLElement, ResizeObserver>();

function unmarkWideParts(text: Element): void {
  for (const attribute of [WIDE_FORMULA_ATTRIBUTE, WIDE_TABLE_ATTRIBUTE])
    for (const part of text.querySelectorAll(`[${attribute}]`)) part.removeAttribute(attribute);
}

const endsPast = (part: Element, holder: Element): boolean =>
  part.getBoundingClientRect().right > holder.getBoundingClientRect().right + 0.5;

/** Marks each formula of a line that ends past its paragraph. MathJax never breaks such a formula. */
export function markWideFormulas(text: Element): void {
  for (const formula of text.querySelectorAll('.MathJax')) {
    if (formula.closest('.MathJax_Display') || formula.hasAttribute(WIDE_FORMULA_ATTRIBUTE)) continue;
    const paragraph = formula.closest('p, li, td, th, div');
    if (!paragraph || !endsPast(formula, paragraph)) continue;
    formula.setAttribute(WIDE_FORMULA_ATTRIBUTE, '');
  }
}

/** Marks each table that ends past what holds it, because its words or numbers cannot break any further. */
export function markWideTables(text: Element): void {
  for (const table of text.querySelectorAll('table')) {
    if (!table.parentElement || table.hasAttribute(WIDE_TABLE_ATTRIBUTE)) continue;
    if (endsPast(table, table.parentElement)) table.setAttribute(WIDE_TABLE_ATTRIBUTE, '');
  }
}

/**
 * A formula or a table that is wider than its column scrolls by itself, as a display formula does. The statement of a
 * split layout cuts what reaches past its side, and there is no other way to the rest of a table.
 */
export const wideFormula: SkinAdapter = {
  name: 'wide-formula',
  selector: '.ttypography',
  reason:
    'Only the drawn width tells that a formula or a table does not fit, and overflow on every one would move the baseline of a formula and draw a table as a block.',
  looks: 'skinned',
  adapt(text) {
    if (observers.has(text)) return;
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry?.contentRect.width ?? 0;
      if (next !== width) unmarkWideParts(text);
      width = next;
      markWideFormulas(text);
      markWideTables(text);
    });
    observer.observe(text);
    observers.set(text, observer);
  },
  revert(text) {
    observers.get(text)?.disconnect();
    observers.delete(text);
    unmarkWideParts(text);
  },
};
