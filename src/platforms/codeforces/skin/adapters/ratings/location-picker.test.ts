import { describe, expect, it, vi } from 'vitest';

import { locationPicker, type PickerRow } from './location-picker';

const row = (value: string): PickerRow => ({
  key: value,
  kind: 'option',
  height: 36,
  value,
  label: value,
  render: (node) => {
    node.textContent = value;
  },
});

function setup() {
  const choose = vi.fn();
  const names = ['India', 'Indonesia', 'China', 'Chile'];
  const picker = locationPicker({
    id: 'test',
    name: 'Country',
    searchLabel: 'Search countries',
    emptyText: 'No country matches',
    rows: (query) => [
      { key: 'heading', kind: 'heading', height: 30, label: 'All', render: () => undefined },
      ...names.filter((name) => name.toLowerCase().includes(query.toLowerCase())).map(row),
    ],
    choose,
    renderValue: (slot) => {
      slot.textContent = 'Any';
      return false;
    },
  });
  document.body.replaceChildren(picker.control);
  const search = picker.control.querySelector<HTMLInputElement>('[role=combobox]');
  if (!search) throw new Error('no search field');
  const key = (name: string) => search.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const active = () =>
    document.querySelector(`#${search.getAttribute('aria-activedescendant') ?? 'none'}`)?.textContent;
  return { picker, search, key, active, choose };
}

describe('locationPicker keyboard', () => {
  it('opens with the focus in the search field and moves over options only', () => {
    const { picker, search, key, active } = setup();
    picker.trigger.click();
    expect(picker.trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(search);
    expect(picker.control.querySelector('[role=listbox]')).not.toBeNull();
    expect(active()).toBe('India');
    key('ArrowDown');
    expect(active()).toBe('Indonesia');
    key('End');
    expect(active()).toBe('Chile');
    key('ArrowDown');
    expect(active()).toBe('India');
    key('ArrowUp');
    expect(active()).toBe('Chile');
    key('Home');
    expect(active()).toBe('India');
  });

  it('filters while typing, chooses with Enter and gives the focus back to the trigger', () => {
    const { picker, search, key, active, choose } = setup();
    picker.trigger.click();
    search.value = 'chi';
    search.dispatchEvent(new Event('input'));
    expect(active()).toBe('China');
    key('ArrowDown');
    key('Enter');
    expect(choose).toHaveBeenCalledWith('Chile');
    expect(picker.trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(picker.trigger);
  });

  it('closes on Escape without choosing', () => {
    const { picker, key, choose } = setup();
    picker.trigger.click();
    key('Escape');
    expect(choose).not.toHaveBeenCalled();
    expect(picker.control.querySelector<HTMLElement>('[role=listbox]')?.closest('[hidden]')).not.toBeNull();
    expect(document.activeElement).toBe(picker.trigger);
  });

  it('takes the focus while the list is empty and empties it on close, so the focus restyles no rows', () => {
    const { picker, search, key } = setup();
    const rowsAtFocus: number[] = [];
    search.addEventListener('focus', () => {
      rowsAtFocus.push(picker.control.querySelectorAll('.oc-loc-row').length);
    });
    picker.trigger.click();
    expect(picker.control.querySelectorAll('.oc-loc-row').length).toBeGreaterThan(0);
    key('Escape');
    expect(picker.control.querySelectorAll('.oc-loc-row')).toHaveLength(0);
    picker.trigger.click();
    expect(rowsAtFocus).toEqual([0, 0]);
  });
});

describe('locationPicker list', () => {
  it('brings up the rows a folded row opened when they lie below the edge', () => {
    let open = false;
    const fold: PickerRow = { ...row('More'), key: 'more', value: null };
    const picker = locationPicker({
      id: 'fold',
      name: 'Country',
      searchLabel: 'Search countries',
      emptyText: 'No country matches',
      rows: () => [
        ...Array.from({ length: 20 }, (_, at) => row(`Place ${at}`)),
        { ...fold, expanded: open },
        ...(open ? Array.from({ length: 30 }, (_, at) => ({ ...row(`Small ${at}`), depth: 1 })) : []),
      ],
      choose: vi.fn(),
      toggle: () => (open = !open),
      renderValue: () => false,
    });
    document.body.replaceChildren(picker.control);
    const list = picker.control.querySelector<HTMLElement>('[role=listbox]');
    const search = picker.control.querySelector<HTMLInputElement>('[role=combobox]');
    if (!list || !search) throw new Error('no list');
    Object.defineProperty(list, 'clientHeight', { value: 360 });
    const key = (name: string) => search.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
    picker.trigger.click();
    expect(list.hasAttribute('data-oc-more')).toBe(true);
    key('End');
    expect(list.scrollTop).toBe(21 * 36 - 360);
    expect(list.hasAttribute('data-oc-more')).toBe(false);
    key('Enter');
    expect(list.scrollTop).toBe(20 * 36);
    expect(list.hasAttribute('data-oc-more')).toBe(true);
  });

  it('opens with a chosen row from far down the list in the middle', () => {
    const picker = locationPicker({
      id: 'far',
      name: 'Country',
      searchLabel: 'Search countries',
      emptyText: 'No country matches',
      rows: () => Array.from({ length: 60 }, (_, at) => ({ ...row(`Place ${at}`), selected: at === 40 })),
      choose: vi.fn(),
      renderValue: () => false,
    });
    document.body.replaceChildren(picker.control);
    const list = picker.control.querySelector<HTMLElement>('[role=listbox]');
    if (!list) throw new Error('no list');
    Object.defineProperty(list, 'clientHeight', { value: 360 });
    picker.trigger.click();
    expect(list.scrollTop).toBe(40 * 36 - (360 - 36) / 2);
  });

  it('moves a panel that is too wide for its place left, never past the left edge of the bar', () => {
    const { picker } = setup();
    const bar = document.createElement('div');
    bar.setAttribute('data-oc-filter-bar', '');
    document.body.replaceChildren(bar);
    bar.append(picker.control);
    const panel = picker.control.querySelector<HTMLElement>('.oc-loc-panel');
    if (!panel) throw new Error('no panel');
    const box = (left: number, right: number) => () => ({ left, right }) as DOMRect;
    bar.getBoundingClientRect = box(24, 336);
    panel.getBoundingClientRect = box(100, 428);
    picker.trigger.click();
    expect(panel.style.left).toBe('-76px');
    picker.trigger.click();
    panel.getBoundingClientRect = box(100, 356);
    picker.trigger.click();
    expect(panel.style.left).toBe('-20px');
    picker.trigger.click();
    panel.getBoundingClientRect = box(24, 300);
    picker.trigger.click();
    expect(panel.style.left).toBe('');
  });
});
