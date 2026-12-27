import { selectList } from './select-list';

const IN_USE = 'data-oc-select-in-use';
const KEPT_WIDTH = '--oc-select-kept-width';

function mount(attributes = ''): { readonly body: HTMLElement; readonly select: HTMLSelectElement } {
  document.body.innerHTML = '<div id="body"></div><button></button>';
  const body = document.querySelector<HTMLElement>(selectList.selector);
  if (!body) throw new Error('no container');
  selectList.adapt(body);
  // Added after the adapter ran, as Codeforces and our own adapters add some.
  body.innerHTML = `<select ${attributes}><option>Any</option><option>Wrong answer</option></select>`;
  const select = body.querySelector('select');
  if (!select) throw new Error('no select');
  select.getBoundingClientRect = () => new DOMRect(0, 0, 132.5, 32);
  return { body, select };
}

const press = (select: Element): void => void select.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const leave = (from: Element, to: Element | null | undefined): void =>
  void from.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to ?? null }));

describe('selectList', () => {
  it('leaves the select alone at rest', () => {
    const { select } = mount();
    expect(select.hasAttribute(IN_USE)).toBe(false);
    expect(select.style.getPropertyValue(KEPT_WIDTH)).toBe('');
  });

  it('keeps the width while the select has the focus, also while an option of its list has it', () => {
    const { select } = mount();
    press(select);
    expect(select.hasAttribute(IN_USE)).toBe(true);
    expect(select.style.getPropertyValue(KEPT_WIDTH)).toBe('132.5px');

    leave(select, select.options[1]);
    expect(select.hasAttribute(IN_USE)).toBe(true);

    leave(select.options[1] ?? select, document.querySelector('button'));
    expect(select.hasAttribute(IN_USE)).toBe(false);
    expect(select.style.getPropertyValue(KEPT_WIDTH)).toBe('');
  });

  it('stops and restores the select when the look changes to Classic', () => {
    const { body, select } = mount();
    select.focus();
    expect(select.hasAttribute(IN_USE)).toBe(true);
    selectList.revert?.(body);
    expect(select.hasAttribute(IN_USE)).toBe(false);
    press(select);
    expect(select.hasAttribute(IN_USE)).toBe(false);
  });

  it.each(['multiple', 'size="4"', 'class="SumoUnder"'])('takes no select with %s', (attributes) => {
    const { select } = mount(attributes);
    press(select);
    expect(select.hasAttribute(IN_USE)).toBe(false);
  });
});
