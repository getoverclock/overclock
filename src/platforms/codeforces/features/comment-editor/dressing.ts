import type { NativeForm } from './native-form';

const PART = 'data-oc-editor-part';
/** The place of the whole editor. Its position and size follow from it in the stylesheets, never from the markup. */
const PLACE = 'data-oc-editor-place';

/** The marks stay on Codeforces' elements only while the face is on; `undress` leaves the form as it was. */
export interface Dressing {
  readonly undress: () => void;
}

/**
 * Marks the native form for the stylesheet: the boxes between the form and its text and preview dissolve (`glue`), the
 * rest of the form is hidden (`gone`), and the box of the text stays one (`text`). No element of the form is moved, because Codeforces' scripts hold on to it.
 */
export function dressForm({ form, table, textarea, preview, isEdit }: NativeForm): Dressing {
  const marked = new Set<Element>();
  const mark = (node: Element, part: string): void => {
    node.setAttribute(PART, part);
    marked.add(node);
  };
  for (const kept of [textarea, preview]) {
    for (let box = kept.parentElement; box && box !== form; box = box.parentElement) mark(box, 'glue');
  }
  if (textarea.parentElement && textarea.parentElement !== form) mark(textarea.parentElement, 'text');
  mark(textarea, 'writing');
  mark(preview, 'preview');
  const cell = isEdit ? null : form.parentElement;
  if (cell) mark(cell, 'host');
  if (cell?.previousElementSibling) mark(cell.previousElementSibling, 'gone');
  for (const box of [form, ...marked]) {
    if (box !== form && !['glue', 'text'].includes(box.getAttribute(PART) ?? '')) continue;
    for (const child of box.children) {
      if (!marked.has(child) && !child.matches('input[type=hidden]')) {
        mark(child, 'gone');
      }
    }
  }
  const styles = [textarea, preview, ...(isEdit ? [form] : [])].map((node) => ({
    node,
    style: node.getAttribute('style'),
  }));
  // An inline height would switch off `field-sizing`. The corner handle writes one later, and that one counts.
  textarea.style.width = '';
  textarea.style.height = '';
  if (isEdit) {
    // Codeforces shows the box of an edit with an inline width and display, which beat every stylesheet.
    form.style.width = '';
    form.style.display = '';
  }
  form.setAttribute(PLACE, isEdit ? 'popup' : 'inline');
  table.setAttribute('data-oc-has-editor', '');
  return {
    undress: () => {
      for (const node of marked) node.removeAttribute(PART);
      form.removeAttribute(PLACE);
      form.removeAttribute('data-oc-preview');
      table.removeAttribute('data-oc-has-editor');
      for (const { node, style } of styles) {
        if (node === preview && preview.childElementCount) preview.style.display = 'block';
        else if (style === null) node.removeAttribute('style');
        else node.setAttribute('style', style);
      }
    },
  };
}
