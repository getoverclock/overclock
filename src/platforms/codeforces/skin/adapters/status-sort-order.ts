import type { SkinAdapter } from './adapter';
import { FILTER_BAR_ATTRIBUTE, FILTER_BAR_TOOLS_ATTRIBUTE } from './aside-filter-bar';

/** On the native "Sort by" row once the filter bar holds its choice; the row stays in the page for the site's scripts. */
const ROW_ATTRIBUTE = 'data-oc-order-in-filter-bar';
const SELECT_ID = 'oc-status-sort-order';

/** On the unseen control that holds the place of the choice while the row, which stands under the table, arrives. */
const ROOM_ATTRIBUTE = 'data-oc-sort-order-room';
const STATUS_PAGE = /\/status(?:\/|$)/;
/** The longest native choice; a select is as wide as its longest option. */
const LONGEST_CHOICE = 'Submission time';

const controls = new WeakMap<Element, HTMLElement>();

function sortControl(select: HTMLSelectElement): HTMLElement {
  const control = document.createElement('span');
  control.className = 'oc-filter-bar__control oc-filter-bar__control--inline';
  control.setAttribute('data-oc-works-alone', 'status-sort-order');
  const name = document.createElement('label');
  name.className = 'oc-filter-bar__name';
  name.htmlFor = SELECT_ID;
  name.textContent = 'Sort';
  select.id = SELECT_ID;
  control.append(name, select);
  return control;
}

function addToBar(control: HTMLElement, bar: Element): void {
  bar.insertBefore(control, bar.querySelector(`:scope > [${FILTER_BAR_TOOLS_ATTRIBUTE}]`));
}

function optionFor(radio: HTMLInputElement): HTMLOptionElement {
  const text = radio.closest('label')?.textContent.trim().replace(/\s+/gu, ' ') ?? radio.value;
  const option = document.createElement('option');
  option.value = radio.value;
  option.textContent = text.charAt(0) + text.slice(1).toLowerCase();
  option.selected = radio.checked;
  return option;
}

/**
 * Holds the place of the sort order in the bar of a status page from the first paint: in a narrow window the choice
 * can take one more row of the bar, and the table under it would move.
 */
export const statusSortOrderRoom: SkinAdapter = {
  name: 'status-sort-order-room',
  // The table, not its bar: the scheduler does not report what another adapter adds.
  selector: '#pageContent > .datatable',
  reason: 'The sort order stands under the table in the markup, so it is parsed after the table is painted.',
  looks: 'skinned',
  matches: (url) => STATUS_PAGE.test(url.pathname),
  adapt(table) {
    const bar = table.parentElement?.querySelector(`:scope > [${FILTER_BAR_ATTRIBUTE}]:has(> form.status-filter)`);
    if (document.readyState !== 'loading' || !bar || bar.querySelector(`#${SELECT_ID}`)) return;
    const select = document.createElement('select');
    const option = document.createElement('option');
    option.textContent = LONGEST_CHOICE;
    select.append(option);
    const room = sortControl(select);
    room.setAttribute(ROOM_ATTRIBUTE, '');
    addToBar(room, bar);
  },
  revert() {
    document.querySelector(`[${ROOM_ATTRIBUTE}]`)?.remove();
  },
};

/** Takes the held place back in the task that draws the choice, also on a page without one. */
export const statusSortOrderRoomEnds: SkinAdapter = {
  name: 'status-sort-order-room-ends',
  selector: `[${ROOM_ATTRIBUTE}]`,
  reason: statusSortOrderRoom.reason,
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => STATUS_PAGE.test(url.pathname),
  adapt(room) {
    room.remove();
  },
};

/**
 * The status page prints its sort order as a row of radio buttons between the table and the pagination. The filter bar
 * above the table gets one select in its place, which sets the native radio button and submits the native form.
 */
export const statusSortOrder: SkinAdapter = {
  name: 'status-sort-order',
  selector: '#pageContent form.choose-order',
  reason:
    'The sort order belongs with the filters above the table, and a stylesheet cannot turn five radio buttons into one select in another container.',
  looks: 'skinned',
  when: 'parsed',
  adapt(form) {
    const bar = document.querySelector(`#pageContent [${FILTER_BAR_ATTRIBUTE}]`);
    const radios = [...form.querySelectorAll<HTMLInputElement>("input[type='radio'][name='order']")];
    if (!(form instanceof HTMLFormElement) || !bar || radios.length === 0 || controls.has(form)) return;

    const select = document.createElement('select');
    const control = sortControl(select);
    select.append(...radios.map(optionFor));
    select.addEventListener('change', () => {
      const radio = radios[select.selectedIndex];
      if (!radio) return;
      radio.checked = true;
      form.requestSubmit();
    });
    addToBar(control, bar);
    controls.set(form, control);
    form.closest('#pageContent > div')?.setAttribute(ROW_ATTRIBUTE, '');
  },
  revert(form) {
    controls.get(form)?.remove();
    controls.delete(form);
    form.closest('#pageContent > div')?.removeAttribute(ROW_ATTRIBUTE);
  },
};
