import type { SkinAdapter } from './adapter';
import { markAsideShape } from './aside-blocks';
import { holdsMoreThan } from './native-rest';

/** On the Overclock row above a table that holds its filters. The tables adapter finds the bar by it. */
export const FILTER_BAR_ATTRIBUTE = 'data-oc-filter-bar';
/** On the bar's end slot, where the tables adapter puts the table's own tools. */
export const FILTER_BAR_TOOLS_ATTRIBUTE = 'data-oc-filter-bar-tools';
/** On the table under a bar, from the moment the bar is there: its caption row goes when it says nothing new. */
const TABLE_ATTRIBUTE = 'data-oc-filter-bar-table';
/** On a native form that moved into a bar: the form lays out as its children, so they join the bar's row. */
const FORM_ATTRIBUTE = 'data-oc-filter-bar-form';
/** On the problemset toolbar once its parts joined the filter bar; the empty toolbar row is hidden. */
const JOINED_ATTRIBUTE = 'data-oc-filter-bar-joined';
/** On the problemset Difficulty control, which becomes the "Custom" chip of the rating chips. */
const RATING_ATTRIBUTE = 'data-oc-filter-bar-rating';
const PROBLEMSET_TOOLBAR = 'div.oc-psbar';
/** On the joined problemset bar: how far it is shortened to stay on one row, `short` and then `menu`. */
export const FIT_ATTRIBUTE = 'data-oc-filter-bar-fit';
const FIT_STEPS = ['short', 'menu'] as const;
/** The page's one action link above a table ("Create group"); it joins the bar next to the table's tools. */
const PAGE_ACTION = '#pageContent > div.action-link:has(+ div.datatable)';
const PAGE_ACTION_ATTRIBUTE = 'data-oc-filter-bar-action';
/** On the aside box whose filter form will move into the bar, so the box never paints and the boxes below never move. */
export const BOX_LEAVING_FOR_FILTER_BAR_ATTRIBUTE = 'data-oc-filter-bar-source';
/** What a person reads a value from, presses or fills. Such a node never goes into the hidden stash. */
const VALUE_OR_CONTROL =
  "a, button, input:not([type='hidden']), select, textarea, ul, img, [title], [data-name]:not([data-name=''])";
/** What says nothing without the form: the title, and the template of a tag chip, which a style rule of the page hides. */
const FILTER_BOX_PARTS = `.caption:not(:has(${VALUE_OR_CONTROL})), form, ._FilterByTagsFrame_tagBoxPrototype`;

const TAG_BOXES = "div[class^='_FilterByTagsFrame_tagBoxes']";

interface FilterStart {
  readonly start: string;
  readonly name?: string;
  /** The rating range filter: joins the problemset toolbar's rating chips as their "Custom" chip. */
  readonly rating?: boolean;
}

/**
 * Every form that becomes part of a filter bar. `filters` lists the elements that start one filter each; a filter runs
 * to the next start or to the row of the submit button. A form without `filters` is one control, such as a check box
 * that submits on change. `instant`: the site submits the form on change, so the bar adds no Apply.
 */
const FILTER_FORMS: readonly { form: string; filters?: readonly FilterStart[]; instant?: boolean }[] = [
  { form: '#sidebar #past-contests-filter-form', filters: [{ start: ':scope > div.setting-name' }] },
  {
    form: '#sidebar #gym-filter-form',
    filters: [{ start: ':scope > div.setting-name' }, { start: ':scope > div:has(> div.setting-name)' }],
  },
  { form: '#sidebar form.status-filter', filters: [{ start: 'div.status-filter-form-part' }] },
  {
    form: "#sidebar form:has(> div[class^='_FilterByTagsFrame_difficulty'])",
    filters: [
      { start: ":scope > div[class^='_FilterByTagsFrame_difficulty']", rating: true },
      { start: `:scope > ${TAG_BOXES}`, name: 'Tags' },
    ],
  },
  { form: '#pageContent form.friendsEnabledSwitch' },
  { form: '#pageContent form.myEnabledSwitch' },
  { form: '#pageContent form.toggle-show-unofficial' },
  { form: '#pageContent form#typeSelectForm', filters: [{ start: ':scope > label', name: 'Show' }], instant: true },
];

const FIELD =
  "select, input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, ul[id^='vote-list-']";
const SUBMIT = "input[type='submit'], button[type='submit']";
const CHEVRON =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

interface FormState {
  readonly moves: { node: Element; placeholder: Comment }[];
  readonly added: Element[];
  /** Unset options renamed to "Any", with their native text. */
  readonly renamed: { node: Element; text: string }[];
  /** Class names an adapt swapped, with the value to restore. */
  readonly classNames: { node: Element; className: string }[];
  readonly stop: AbortController;
}

const states = new WeakMap<Element, FormState>();

function move(state: FormState, node: Element, into: Element, before: Node | null = null): void {
  const placeholder = document.createComment('oc-filter-bar');
  node.before(placeholder);
  into.insertBefore(node, before);
  state.moves.push({ node, placeholder });
}

function newState(): FormState {
  return { moves: [], added: [], renamed: [], classNames: [], stop: new AbortController() };
}

/** A select option that means "no filter": an empty value, an `any...` value, or "Not used". */
function isUnsetOption(option: HTMLOptionElement | undefined): boolean {
  return !option || option.value === '' || /^any[A-Z]/u.test(option.value) || option.value === 'NOT_USED';
}

function rangeWords(from = '', to = ''): string {
  if (from && to) return `${from} to ${to}`;
  if (from) return `from ${from}`;
  return to && `to ${to}`;
}

/** The rating range in the problemset address, for example `tags=dp,900-1400`. */
function addressRatingRange(): string {
  const [, from, to] =
    /(?:^|,)(?=-?\d)(\d*)-(\d*)(?:,|$)/u.exec(new URLSearchParams(location.search).get('tags') ?? '') ?? [];
  return rangeWords(from, to);
}

function part<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

const PAST_CONTESTS_TABLE = '#pageContent .contests-table .datatable';

/** The table a filter form filters: the past contests table on /contests, else the first table of the page. */
function filteredTable(): Element | null {
  return document.querySelector(PAST_CONTESTS_TABLE) ?? document.querySelector('#pageContent .datatable');
}

/** The bar above `table`, made once per table with its empty end slot for the table's tools. */
const TABLE_WIDTH_PROPERTY = '--oc-filter-bar-table-width';
const tableWidthObservers = new WeakMap<Element, ResizeObserver>();

function barAbove(table: Element): HTMLElement {
  const existing = table.parentElement?.querySelector<HTMLElement>(`:scope > [${FILTER_BAR_ATTRIBUTE}]`);
  if (existing) return existing;
  const bar = part('div', 'oc oc-filter-bar');
  bar.setAttribute(FILTER_BAR_ATTRIBUTE, '');
  bar.setAttribute('role', 'search');
  const tools = part('div', 'oc-filter-bar__tools');
  tools.setAttribute(FILTER_BAR_TOOLS_ATTRIBUTE, '');
  bar.append(tools);
  // The bar is as wide as the table block, so a content width table keeps its tools next to it.
  const observer = new ResizeObserver(() => {
    bar.style.setProperty(TABLE_WIDTH_PROPERTY, `${Math.ceil(table.getBoundingClientRect().width)}px`);
  });
  observer.observe(table);
  tableWidthObservers.set(bar, observer);
  table.setAttribute(TABLE_ATTRIBUTE, '');
  // The problemset toolbar stays next to its table, so the filter bar goes above it and the two read as one block.
  const toolbar = table.previousElementSibling;
  (toolbar?.classList.contains('oc-psbar') ? toolbar : table).before(bar);
  return bar;
}

/** The first words of a filter's native label, without the colon. */
function labelText(start: Element): string {
  const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const words = (text.textContent ?? '').replace(/[\s:→]+$/u, '').replace(/^[\s→]+/u, '');
    if (words) return words;
  }
  return '';
}

/** What a field is set to, in words; empty when it is at its "any" value. */
function fieldValue(field: Element): string {
  if (field instanceof HTMLSelectElement) {
    if (field.multiple) return [...field.selectedOptions].map((option) => option.text.trim()).join(', ');
    const [option] = field.selectedOptions;
    return isUnsetOption(option) ? '' : (option?.text.trim() ?? '');
  }
  if (field instanceof HTMLInputElement)
    return field.type === 'checkbox' ? (field.checked ? 'on' : '') : field.value.trim();
  const stars = document.querySelector(`#${field.id.replace('vote-list-', 'vote-value-')}`);
  return stars instanceof HTMLInputElement && stars.value !== '0' ? `${stars.value}★` : '';
}

/** The entry of the site's tag list that turns "all of these tags" into "one of these tags". It is no tag. */
const ANY_OF_THE_TAGS = 'combine-tags-by-or';
const TAG_CHIP = "[data-name]:not([data-name=''])";

/** The tags of the chips: all of them must fit, or one of them when the chip of the site for that is there. */
function tagSummary(panel: Element): string {
  const names = [...panel.querySelectorAll(TAG_CHIP)].map((chip) => chip.getAttribute('data-name') ?? '');
  const tags = names.filter((name) => name !== ANY_OF_THE_TAGS);
  const [first] = tags;
  if (first === undefined) return 'Any';
  const isAnyOf = tags.length < names.length;
  if (tags.length > 2) return isAnyOf ? `${first} or ${tags.length - 1} more` : `${first} +${tags.length - 1}`;
  return tags.join(isAnyOf ? ' or ' : ', ');
}

/** The value a menu control shows: a range as "from a to b", chosen items as a short list, else "Any". */
function summary(fields: readonly Element[], panel: Element): string {
  if (fields.every((field) => field instanceof HTMLInputElement && field.type === 'checkbox')) {
    const on = fields.filter((field) => (field as HTMLInputElement).checked).length;
    return on ? `${on} on` : 'None';
  }
  const values = fields.map(fieldValue);
  const [from, to] = values;
  if (values.length === 2 && fields[0]?.tagName === fields[1]?.tagName) return rangeWords(from, to) || 'Any';
  // The select beside the chips only adds a tag, and keeps its last pick when that chip is gone.
  if (panel.querySelector(TAG_BOXES)) return tagSummary(panel);
  const chosen = values.filter(Boolean);
  if (chosen.length === 0) return 'Any';
  return chosen.length > 2 ? `${chosen[0]} +${chosen.length - 1}` : chosen.join(', ');
}

/** A GET form's filter is on when the URL carries one of its fields; a POST form shows it in its chosen values. */
function isFilterOn(form: HTMLFormElement): boolean {
  const fields = [...form.elements].filter(
    (field) => !['csrf_token', 'action'].includes(field.getAttribute('name') ?? ''),
  );
  if (form.method.toLowerCase() === 'get') {
    const query = new URLSearchParams(location.search);
    return fields.some((field) => Boolean(query.get(field.getAttribute('name') ?? '')));
  }
  return fields.some((field) => field.matches(FIELD) && fieldValue(field) !== '');
}

/** Marks with a tooltip, such as the help of the "Participant" filter: a label in our words would lose what they say. */
const EXPLAINED = 'i[title], img[title], abbr[title], [data-title]';

/** The parts of a form the bar draws itself. */
const REPLACED_FORM_PARTS = `input[type="submit"], button[type="submit"], input.reset-button, :is(label, .setting-name):not(:has(${VALUE_OR_CONTROL}))`;

/** Moves the help marks of a native filter into its control, and shows its small print in the empty field. */
function keepExplanations(state: FormState, nodes: readonly Element[], field: Element, control: Element): void {
  for (const node of nodes) {
    for (const mark of node.querySelectorAll(EXPLAINED))
      if (!mark.closest('div.SumoSelect, ul') && !control.contains(mark)) move(state, mark, control);
    const hint = node.querySelector('.notice')?.textContent.trim();
    if (!hint || !(field instanceof HTMLInputElement) || field.placeholder) continue;
    field.placeholder = hint;
    state.stop.signal.addEventListener('abort', () => {
      field.removeAttribute('placeholder');
    });
  }
}

function setOpen(control: Element, open: boolean): void {
  const trigger = control.querySelector(':scope > .oc-filter-bar__trigger');
  const panel = control.querySelector<HTMLElement>(':scope > .oc-filter-bar__panel');
  const bar = control.closest(`[${FILTER_BAR_ATTRIBUTE}]`);
  if (!trigger || !panel || !bar) return;
  trigger.setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
  if (!open) return;
  // Under its own control, left edges aligned; right edges aligned only when the panel would pass the bar's end.
  panel.removeAttribute('data-align-end');
  const fits = panel.getBoundingClientRect().right <= bar.getBoundingClientRect().right;
  panel.toggleAttribute('data-align-end', !fits);
}

/** Builds one control per filter of `form`, moves the native fields into them and hides the rest of the form. */
function buildControls(form: HTMLFormElement, filters: readonly FilterStart[], instant: boolean, state: FormState) {
  const signal = state.stop.signal;
  const nativeChildren = [...form.children];
  const starts = filters
    .flatMap((filter) =>
      [...form.querySelectorAll(filter.start)].map((start) => ({ start, name: filter.name, rating: filter.rating })),
    )
    .sort((a, b) => (a.start.compareDocumentPosition(b.start) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const startSet = new Set(starts.map(({ start }) => start));
  const stash = part('div', 'oc-filter-bar__stash');
  form.append(stash);
  state.added.push(stash);
  const refreshers: (() => void)[] = [];
  let optionsControl: { fields: Element[]; panel: HTMLElement } | null = null;

  for (const { start, name, rating } of starts) {
    const nodes = [start];
    for (let next = start.nextElementSibling; next; next = next.nextElementSibling) {
      if (next === stash || startSet.has(next) || next.matches(SUBMIT) || next.querySelector(SUBMIT)) break;
      if (!next.matches('script, style')) nodes.push(next);
    }
    const fields = nodes.flatMap((node) => (node.matches(FIELD) ? [node] : [...node.querySelectorAll(FIELD)]));
    if (fields.length === 0) continue;
    for (const select of fields) {
      if (!(select instanceof HTMLSelectElement)) continue;
      for (const option of select.options) {
        if (!isUnsetOption(option) || option.getAttribute('label') !== null) continue;
        // SumoSelect builds its caption and list from the option text, sometimes after this runs: rename the text.
        state.renamed.push({ node: option, text: option.text });
        option.text = 'Any';
      }
    }
    const checksOnly = fields.every((field) => field instanceof HTMLInputElement && field.type === 'checkbox');
    const [field] = fields;
    const isPlainField =
      (field instanceof HTMLSelectElement && (!field.multiple || field.closest('div.SumoSelect') !== null)) ||
      (field instanceof HTMLInputElement && !['checkbox', 'radio'].includes(field.type));
    // The explanations move into the inline control too; anything else beside its field needs the panel.
    const holdsMoreThanField = nodes.some((node) =>
      [node, ...node.querySelectorAll('*')].some(
        (item) =>
          item.matches(VALUE_OR_CONTROL) &&
          !item.matches(EXPLAINED) &&
          !field?.contains(item) &&
          !item.closest('div.SumoSelect'),
      ),
    );
    let control: HTMLElement;

    if (field && fields.length === 1 && isPlainField && !holdsMoreThanField) {
      control = part('span', 'oc-filter-bar__control oc-filter-bar__control--inline');
      const label = part('span', 'oc-filter-bar__name', name ?? labelText(start));
      control.append(label);
      keepExplanations(state, nodes, field, control);
      move(state, field.closest('div.SumoSelect') ?? field, control);
      for (const node of nodes) move(state, node, stash);
      label.addEventListener(
        'click',
        () => {
          (field as HTMLElement).focus();
        },
        { signal },
      );
    } else {
      const panel: HTMLElement =
        checksOnly && optionsControl ? optionsControl.panel : part('div', 'oc-popover oc-filter-bar__panel');
      if (checksOnly && optionsControl) {
        optionsControl.fields.push(...fields);
        for (const node of nodes) move(state, node, panel);
        continue;
      }
      control = part('div', 'oc-filter-bar__control oc-filter-bar__control--menu');
      const trigger = part('button', 'oc-button oc-button--sm oc-filter-bar__trigger');
      trigger.type = 'button';
      trigger.setAttribute('aria-expanded', 'false');
      const label = checksOnly ? 'Options' : (name ?? labelText(start));
      const value = part('span', 'oc-filter-bar__value');
      trigger.append(part('span', 'oc-filter-bar__name', label), value);
      trigger.insertAdjacentHTML('beforeend', CHEVRON);
      panel.hidden = true;
      panel.setAttribute('role', 'group');
      panel.setAttribute('aria-label', label);
      control.append(trigger, panel);
      const isPureLabel =
        !start.querySelector(VALUE_OR_CONTROL) && !start.matches(VALUE_OR_CONTROL) && start.textContent.trim() !== '';
      for (const node of nodes) move(state, node, node === start && isPureLabel && !checksOnly ? stash : panel);
      const shownFields = checksOnly ? (optionsControl = { fields: [...fields], panel }).fields : fields;
      if (rating) control.setAttribute(RATING_ATTRIBUTE, '');
      refreshers.push(() => {
        const text = summary(shownFields, panel);
        if (!rating || !control.parentElement?.matches('.oc-segmented')) {
          value.textContent = text;
          return;
        }
        // In the rating chips: the chip reads the range it filters by, or "Custom" while another chip is on.
        const addressRange = addressRatingRange();
        const chipOn = control.parentElement.querySelector(":scope > button[aria-pressed='true']") !== null;
        const typed = text === 'Any' || (chipOn && text === addressRange) ? '' : text;
        const shown = typed || (chipOn ? '' : addressRange);
        value.textContent = shown || 'Custom';
        trigger.toggleAttribute('data-oc-on', shown !== '');
      });
      trigger.addEventListener(
        'click',
        () => {
          setOpen(control, trigger.getAttribute('aria-expanded') !== 'true');
        },
        {
          signal,
        },
      );
      control.addEventListener(
        'keydown',
        (event) => {
          if (event.key !== 'Escape' || panel.hidden) return;
          event.stopPropagation();
          setOpen(control, false);
          trigger.focus();
        },
        { signal },
      );
      control.addEventListener(
        'focusout',
        (event) => {
          if (event.relatedTarget instanceof Node && !control.contains(event.relatedTarget)) setOpen(control, false);
        },
        { signal },
      );
      document.addEventListener(
        'pointerdown',
        (event) => {
          if (!panel.hidden && event.target instanceof Node && !control.contains(event.target)) setOpen(control, false);
        },
        { signal },
      );
    }
    if (!checksOnly) optionsControl = null;
    refreshers.push(() => {
      control.hidden = start instanceof HTMLElement && start.style.display === 'none';
    });
    form.append(control);
    state.added.push(control);
  }

  const submit = form.querySelector<HTMLElement>(SUBMIT);
  const nativeReset = form.querySelector<HTMLElement>('input.reset-button');
  for (const child of nativeChildren) {
    if (child.parentElement !== form || child === stash) continue;
    // What the bar does not know, such as a message of the site, stays in view at the end of the row.
    if (!child.matches(REPLACED_FORM_PARTS) && holdsMoreThan(child, REPLACED_FORM_PARTS)) continue;
    move(state, child, stash);
  }
  const actions = part('span', 'oc-filter-bar__actions');
  const applyButton = () => {
    const apply = part('button', 'oc-button oc-button--sm oc-button--ghost oc-filter-bar__apply', 'Apply');
    apply.type = 'button';
    apply.addEventListener(
      'click',
      () => {
        form.requestSubmit(submit);
      },
      { signal },
    );
    return apply;
  };
  // A form whose filters all open a popover applies from inside each popover, so the bar row stays short.
  const panels = [...form.querySelectorAll<HTMLElement>(':scope > .oc-filter-bar__control > .oc-filter-bar__panel')];
  const onlyMenus = panels.length > 0 && !form.querySelector(':scope > .oc-filter-bar__control--inline');
  if (!instant && onlyMenus) for (const panel of panels) panel.append(applyButton());
  else if (!instant) actions.append(applyButton());
  if (!instant && isFilterOn(form)) {
    const reset = part('button', 'oc-button oc-button--sm oc-button--ghost oc-filter-bar__reset', 'Reset');
    reset.type = 'button';
    reset.addEventListener(
      'click',
      () => {
        if (nativeReset) nativeReset.click();
        else location.assign(location.pathname);
      },
      { signal },
    );
    actions.append(reset);
  }
  form.append(actions);
  state.added.push(actions);

  const refresh = () => {
    for (const refresher of refreshers) refresher();
  };
  refresh();
  refreshBy.set(form, refresh);
  // The site's scripts further down the page can still fill or hide a field.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true, signal });
  for (const type of ['input', 'change', 'click'])
    form.addEventListener(
      type,
      () => {
        queueMicrotask(refresh);
      },
      { signal },
    );
}

const refreshBy = new WeakMap<Element, () => void>();

/** The form whose rating control is in the bar above `table`, once that form is adapted. */
function ratingForm(bar: Element): HTMLFormElement | null {
  return bar.querySelector(`[${RATING_ATTRIBUTE}]`)?.closest('form') ?? null;
}

/**
 * Makes the problemset filters and the Overclock problemset toolbar one row: the rating chips first, with the
 * Difficulty control as their last chip ("Custom"), then the other filters, then Random unsolved and Hide solved before
 * the tools slot. Runs from whichever of the two arrives last. The chips move inside the form, which lays out as its
 * children, so the Difficulty fields stay in their form and still submit with it.
 */
function joinProblemsetToolbar(toolbar: Element): void {
  const table = filteredTable();
  const bar = table?.parentElement?.querySelector(`:scope > [${FILTER_BAR_ATTRIBUTE}]`);
  const form = bar ? ratingForm(bar) : null;
  const chips = toolbar.querySelector(':scope > .oc-segmented');
  const custom = form?.querySelector(`[${RATING_ATTRIBUTE}]`);
  const trigger = custom?.querySelector(':scope > .oc-filter-bar__trigger');
  if (!bar || !form || !chips || !custom || !trigger || states.has(toolbar)) return;
  const state = newState();
  states.set(toolbar, state);
  move(state, chips, form, form.querySelector(':scope > .oc-filter-bar__control'));
  move(state, custom, chips);
  state.classNames.push({ node: chips, className: chips.className }, { node: trigger, className: trigger.className });
  chips.classList.add('oc-segmented--sm');
  trigger.className = 'oc-seg-btn oc-filter-bar__trigger';
  const extras = part('span', 'oc-filter-bar__extras');
  bar.insertBefore(extras, bar.querySelector(`:scope > [${FILTER_BAR_TOOLS_ATTRIBUTE}]`));
  state.added.push(extras);
  for (const node of [...toolbar.children]) {
    move(state, node, extras);
    if (!node.matches('.oc-button')) continue;
    state.classNames.push({ node, className: node.className });
    node.classList.add('oc-button--ghost', 'oc-button--icon', 'oc-button--sm');
  }
  toolbar.setAttribute(JOINED_ATTRIBUTE, '');
  refreshBy.get(form)?.();
  fitOnOneRow(bar);
  keepOnOneRow(bar);
}

const fitObservers = new WeakMap<Element, ResizeObserver>();

/** True when every control of the bar shares one line box, the controls inside its display-contents forms included. */
export function isOneRow(bar: Element): boolean {
  const boxes = [...bar.querySelectorAll(':scope > *, :scope > form > *')]
    .map((item) => item.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  if (boxes.length === 0) return true;
  return Math.max(...boxes.map((box) => box.top)) < Math.min(...boxes.map((box) => box.bottom));
}

/** Shortens the bar one step at a time until it is one row, so it never wraps while a shorter form fits. */
export function fitOnOneRow(bar: Element): void {
  bar.removeAttribute(FIT_ATTRIBUTE);
  for (const step of FIT_STEPS) {
    if (isOneRow(bar)) return;
    bar.setAttribute(FIT_ATTRIBUTE, step);
  }
}

/** Fits the bar again when its width or its tools change; the steps change only its height, which is not watched. */
function keepOnOneRow(bar: Element): void {
  if (fitObservers.has(bar)) return;
  const tools = bar.querySelector(`:scope > [${FILTER_BAR_TOOLS_ATTRIBUTE}]`);
  let measured = '';
  const observer = new ResizeObserver(() => {
    const widths = `${bar.clientWidth} ${tools?.clientWidth ?? 0}`;
    if (widths === measured) return;
    measured = widths;
    fitOnOneRow(bar);
  });
  observer.observe(bar);
  if (tools) observer.observe(tools);
  fitObservers.set(bar, observer);
}

function stopKeepingOnOneRow(bar: Element): void {
  fitObservers.get(bar)?.disconnect();
  fitObservers.delete(bar);
  bar.removeAttribute(FIT_ATTRIBUTE);
}

function leaveProblemsetToolbar(toolbar: Element): void {
  const state = states.get(toolbar);
  if (!state) return;
  const bar = state.added[0]?.parentElement;
  if (bar) stopKeepingOnOneRow(bar);
  for (const { node, placeholder } of state.moves.reverse()) placeholder.replaceWith(node);
  for (const { node, className } of state.classNames) node.className = className;
  for (const node of state.added) node.remove();
  toolbar.removeAttribute(JOINED_ATTRIBUTE);
  states.delete(toolbar);
  const form = document.querySelector(`[${RATING_ATTRIBUTE}]`)?.closest('form');
  if (form) refreshBy.get(form)?.();
}

const actionStyles = new WeakMap<Element, { node: Element; style: string | null }[]>();

function joinPageAction(action: HTMLElement): void {
  const table = action.nextElementSibling;
  if (!table || states.has(action)) return;
  const bar = barAbove(table);
  const state = newState();
  states.set(action, state);
  const styled = [action, ...action.querySelectorAll(':scope > div')];
  actionStyles.set(
    action,
    styled.map((node) => ({ node, style: node.getAttribute('style') })),
  );
  for (const node of styled) node.setAttribute('style', '');
  action.setAttribute(PAGE_ACTION_ATTRIBUTE, '');
  move(state, action, bar, bar.querySelector(`:scope > [${FILTER_BAR_TOOLS_ATTRIBUTE}]`));
}

function leavePageAction(action: Element): void {
  const state = states.get(action);
  if (!state) return;
  for (const { node, placeholder } of state.moves.reverse()) placeholder.replaceWith(node);
  for (const { node, style } of actionStyles.get(action) ?? []) {
    if (style === null) node.removeAttribute('style');
    else node.setAttribute('style', style);
  }
  actionStyles.delete(action);
  action.removeAttribute(PAGE_ACTION_ATTRIBUTE);
  states.delete(action);
  removeEmptyBars();
}

/**
 * The site's scripts look for a form inside the class of its frame, `._FilterByTagsFrame_main form`, once the page is
 * parsed, which is after the form moved. So the bar carries that class while it holds the form (RC-14): without it the
 * site's own submit is never bound, and Apply sends the form without its tags.
 */
function bringFrameClasses(box: Element, bar: Element, whileMoved: AbortSignal): void {
  const names = [...box.classList].filter((name) => /^_\w+Frame_main$/u.test(name));
  bar.classList.add(...names);
  whileMoved.addEventListener('abort', () => {
    bar.classList.remove(...names);
  });
}

function removeEmptyBars(): void {
  for (const bar of document.querySelectorAll(`[${FILTER_BAR_ATTRIBUTE}]`))
    if (!bar.querySelector(`form, [${PAGE_ACTION_ATTRIBUTE}]`)) {
      tableWidthObservers.get(bar)?.disconnect();
      bar.parentElement?.querySelector(`:scope > [${TABLE_ATTRIBUTE}]`)?.removeAttribute(TABLE_ATTRIBUTE);
      bar.remove();
    }
}

/**
 * Moves a filter form from the aside (or a check box form from above the table) into one bar of system controls above
 * the table it filters. The form node itself moves, so the site's scripts and its submit keep working; every moved node
 * leaves a placeholder, so a revert puts each one back.
 */
export const asideFilterBar: SkinAdapter = {
  name: 'aside-filter-bar',
  selector: [...FILTER_FORMS.map(({ form }) => form), PROBLEMSET_TOOLBAR, PAGE_ACTION].join(', '),
  reason:
    'A filter form must leave the aside and sit above its table as one row, and a stylesheet cannot move an element into another container.',
  looks: 'skinned',
  when: 'parsed',
  adapt(form) {
    if (form.matches(PROBLEMSET_TOOLBAR)) {
      joinProblemsetToolbar(form);
      return;
    }
    if (form.matches(PAGE_ACTION)) {
      joinPageAction(form);
      return;
    }
    if (!(form instanceof HTMLFormElement) || states.has(form)) return;
    const spec = FILTER_FORMS.find((entry) => form.matches(entry.form));
    const table = filteredTable();
    if (!spec || !table) {
      form.closest('#sidebar > div')?.removeAttribute(BOX_LEAVING_FOR_FILTER_BAR_ATTRIBUTE);
      return;
    }
    const bar = barAbove(table);
    const state = newState();
    states.set(form, state);
    const box = form.closest('#sidebar > div');
    if (box) bringFrameClasses(box, bar, state.stop.signal);
    const tools = bar.querySelector(`:scope > [${FILTER_BAR_TOOLS_ATTRIBUTE}]`);
    const placeholder = document.createComment('oc-filter-bar');
    form.before(placeholder);
    const firstSwitch = spec.filters ? bar.querySelector(':scope > form[data-oc-filter-bar-switch]') : null;
    bar.insertBefore(form, firstSwitch ?? tools);
    state.moves.push({ node: form, placeholder });
    form.setAttribute(FORM_ATTRIBUTE, '');
    form.setAttribute('data-oc-works-alone', 'filter-form-of-site');
    if (!spec.filters) form.setAttribute('data-oc-filter-bar-switch', '');
    if (spec.filters) buildControls(form, spec.filters, spec.instant === true, state);
    // The page head's Filter button only scrolls to this form; with the form in the bar it is a second way to the same.
    if (form.matches('form.status-filter'))
      for (const button of document.querySelectorAll('[data-oc-status-filter-button]')) {
        const placeholder = document.createComment('oc-filter-bar');
        button.replaceWith(placeholder);
        state.moves.push({ node: button, placeholder });
      }
    box?.removeAttribute(BOX_LEAVING_FOR_FILTER_BAR_ATTRIBUTE);
    // The box goes with its title once the form is out, unless it says more.
    if (box && !holdsMoreThan(box, FILTER_BOX_PARTS)) {
      const stash = part('div', 'oc-filter-bar__stash');
      bar.insertBefore(stash, tools);
      state.added.push(stash);
      const sidebar = box.parentElement;
      move(state, box, stash);
      if (sidebar) markAsideShape(sidebar);
    }
    const toolbar = document.querySelector(PROBLEMSET_TOOLBAR);
    if (toolbar) joinProblemsetToolbar(toolbar);
  },
  revert(form) {
    if (form.matches(PROBLEMSET_TOOLBAR)) {
      leaveProblemsetToolbar(form);
      return;
    }
    if (form.hasAttribute(PAGE_ACTION_ATTRIBUTE)) {
      leavePageAction(form);
      return;
    }
    const state = states.get(form);
    if (!state) return;
    const joinedToolbar = document.querySelector(`${PROBLEMSET_TOOLBAR}[${JOINED_ATTRIBUTE}]`);
    if (joinedToolbar && form.querySelector(':scope > .oc-segmented')) leaveProblemsetToolbar(joinedToolbar);
    state.stop.abort();
    // The site builds its list around a select also after the select moved, so the list goes back with it.
    for (const { node, placeholder } of state.moves.reverse())
      placeholder.replaceWith(node.closest('div.SumoSelect') ?? node);
    for (const { node, text } of state.renamed) {
      node.textContent = text;
      const list = node.closest('select:not([multiple])')?.closest('div.SumoSelect');
      for (const copy of list?.querySelectorAll('.CaptionCont, .CaptionCont > span, li > label') ?? []) {
        if (copy.getAttribute('title')?.trim() === 'Any') copy.setAttribute('title', ` ${text}`);
        if (copy.childElementCount === 0 && copy.textContent.trim() === 'Any')
          copy.textContent = copy.textContent.replace('Any', text);
      }
    }
    for (const node of state.added) node.remove();
    form.removeAttribute(FORM_ATTRIBUTE);
    form.removeAttribute('data-oc-works-alone');
    form.removeAttribute('data-oc-filter-bar-switch');
    states.delete(form);
    removeEmptyBars();
    const sidebar = form.closest('#sidebar');
    if (sidebar) markAsideShape(sidebar);
  },
};

const FILTER_FORM_SELECTOR = FILTER_FORMS.map(({ form }) => form).join(', ');
/** The problemset form is known only from its children, so it is found from its first one while the page parses. */
const PROBLEMSET_FORM_PART = "#sidebar form > div[class^='_FilterByTagsFrame_difficulty']";
const ASIDE_FILTER_FORM = '#sidebar #past-contests-filter-form, #sidebar #gym-filter-form, #sidebar form.status-filter';

/** The table whose bar takes `form`. Asked while the page parses, when only the tables up to this one exist. */
function isFilteredBy(form: Element, table: Element): boolean {
  if (form.matches('#past-contests-filter-form')) return table.matches(PAST_CONTESTS_TABLE);
  return document.querySelector('#pageContent .datatable') === table;
}

/**
 * Builds the filter bar when its table enters the page, before either is painted, so the table is drawn once, in its
 * place. The aside and the forms above the table come first in Codeforces' markup, so they are complete by then. Until
 * the table comes, the aside box whose form will leave is hidden.
 */
export const filterBarWithTable: SkinAdapter = {
  name: 'filter-bar-with-table',
  selector: [ASIDE_FILTER_FORM, PROBLEMSET_FORM_PART, '#pageContent .datatable'].join(', '),
  reason:
    'A bar that is built once the whole page is parsed comes after the first paint and moves the table under it; no stylesheet knows its height, which depends on how many rows its filters take.',
  looks: 'skinned',
  adapt(element) {
    if (!element.matches('.datatable')) {
      element.closest('#sidebar > div')?.setAttribute(BOX_LEAVING_FOR_FILTER_BAR_ATTRIBUTE, '');
      return;
    }
    // Asked first: a bar between the action link and the table hides that the link belongs to the table.
    const action = element.previousElementSibling;
    const isAction = action instanceof HTMLElement && action.matches(PAGE_ACTION);
    for (const form of document.querySelectorAll<HTMLFormElement>(FILTER_FORM_SELECTOR))
      if (isFilteredBy(form, element)) asideFilterBar.adapt(form);
    if (isAction) asideFilterBar.adapt(action);
  },
  revert(element) {
    element.closest('#sidebar > div')?.removeAttribute(BOX_LEAVING_FOR_FILTER_BAR_ATTRIBUTE);
    if (!element.matches('.datatable')) return;
    // In the bar a form no longer matches the selector of the adapter that moved it, so it is put back from here.
    const bar = element.parentElement?.querySelector(`:scope > [${FILTER_BAR_ATTRIBUTE}]`);
    for (const part of bar?.querySelectorAll<HTMLElement>(`[${FORM_ATTRIBUTE}], [${PAGE_ACTION_ATTRIBUTE}]`) ?? [])
      asideFilterBar.revert?.(part);
  },
};
