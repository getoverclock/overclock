import { el } from '@/core/dom/create-element';

/** The fields of Codeforces' submit forms that the box fills or keeps. */
const KNOWN_FIELDS = new Set([
  'submittedProblemIndex',
  'submittedProblemCode',
  'programTypeId',
  'source',
  'sourceFile',
  'tabSize',
]);
/** The check against bots, which the box moves to itself. */
const CHECK = '.turnstile-container, .cf-turnstile, .g-recaptcha, .h-captcha, .oc-check, [data-oc-check]';
/** What holds words that the box says itself or that only make sense beside the field they stand at. */
const KNOWN_WORDS = [
  'script',
  'style',
  'select',
  'label',
  'textarea',
  'button',
  'td.field',
  'td.field-name',
  '.programTypeNotice',
  '.outputOnlyProgramTypeIdNotice',
  '.error',
  '.genericError',
  '.notice',
  '#editor',
  '.tabSizeDiv',
  '.ajax-loading-gif',
  // The site's fields stand in a card of the look, so only the words of that card are ours.
  '.oc:not(.oc-editor-card)',
  '.oc-editor-card__head',
  '.oc-editor-card__status',
  CHECK,
].join(', ');

/** True when the box can send what this form is for: code in a language. An output only problem wants a file. */
export function takesCode(form: HTMLFormElement): boolean {
  return !form.classList.contains('output-only') && form.querySelector('select[name=programTypeId]') !== null;
}

/** True when the form asks for something that the box does not know, so the form has to stay in view. */
export function asksForMore(form: HTMLFormElement): boolean {
  return [...form.querySelectorAll<HTMLInputElement>('input, select, textarea')].some(
    (field) =>
      !/^(?:hidden|submit|button|image)$/.test(field.type) &&
      !KNOWN_FIELDS.has(field.name) &&
      field.id !== 'toggleEditorCheckbox' &&
      !field.closest(CHECK),
  );
}

/**
 * Moves whatever `parts` of the form say beside the known fields into the card, such as the time of the next
 * submission. The nodes themselves move, so the scripts of the site still show and hide them. Returns how to put them
 * back.
 */
export function moveUnknownWordsIntoCard(parts: readonly Element[], panel: HTMLElement): () => void {
  const row = el('div', { class: 'oc-submit-site-words' });
  const moved: { readonly node: Node; readonly parent: Node; readonly next: Node | null }[] = [];
  const holders = new Set<Node>();
  for (const part of parts) {
    const texts = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      const parent = text.parentElement;
      if (!parent || !/[\p{L}\d]/u.test(text.textContent ?? '') || parent.closest(KNOWN_WORDS)) continue;
      let holder: Node = text;
      // The widest element around the words that holds no field moves as a whole, with its links.
      for (
        let box = parent;
        !box.matches('td, tr, table, form') && !box.querySelector(`input, select, textarea, ${CHECK}`);
      ) {
        holder = box;
        if (!box.parentElement) break;
        box = box.parentElement;
      }
      holders.add(holder);
    }
  }
  for (const node of holders) {
    if (!node.parentNode) continue;
    moved.push({ node, parent: node.parentNode, next: node.nextSibling });
    if (node instanceof Element) node.classList.add('oc-submit-site-word');
    row.append(node instanceof Element ? node : el('span', { class: 'oc-submit-site-word' }, node));
  }
  if (moved.length) panel.querySelector('.oc-editor-card__foot')?.before(row);
  return () => {
    for (const { node, parent, next } of moved.reverse()) {
      if (node instanceof Element) node.classList.remove('oc-submit-site-word');
      parent.insertBefore(node, next?.parentNode === parent ? next : null);
    }
    row.remove();
  };
}
