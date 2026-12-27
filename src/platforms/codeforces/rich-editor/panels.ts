import { el } from '@/core/dom/create-element';

export interface RichPanel {
  readonly root: HTMLElement;
  readonly focus: () => void;
}

interface Field {
  readonly label: string;
  readonly value?: string;
  readonly hint?: string;
}

/**
 * A few fields and one button under the tools. The fields have no `name`, so the form of the site never sends them.
 * `apply` returns words when a field cannot be used.
 */
export function fieldsPanel(
  title: string,
  fields: readonly Field[],
  action: string,
  apply: (values: readonly string[]) => string | null,
  onClose: () => void,
): RichPanel {
  const inputs = fields.map(({ value = '', hint }) =>
    el('input', {
      type: 'text',
      class: 'oc-input',
      value,
      placeholder: hint,
      autocomplete: 'off',
      spellcheck: 'false',
    }),
  );
  const note = el('p', { class: 'oc-rich-editor__panel-note', role: 'alert' });
  const use = (): void => {
    note.textContent = apply(inputs.map((input) => input.value.trim())) ?? '';
  };
  const root = el('div', { class: 'oc-rich-editor__panel', role: 'group', 'aria-label': title }, [
    fields.map(({ label }, at) => el('label', { class: 'oc-rich-editor__field' }, [label, inputs[at]])),
    el('button', { type: 'button', class: 'oc-button oc-button--primary', onclick: use }, action),
    el('button', { type: 'button', class: 'oc-button', onclick: onClose }, 'Cancel'),
    note,
  ]);
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    // Enter in a field would send the form.
    event.preventDefault();
    if (!event.isComposing) use();
  });
  return {
    root,
    focus: () => {
      inputs[0]?.focus();
      inputs[0]?.select();
    },
  };
}
