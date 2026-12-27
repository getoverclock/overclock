import type { SkinAdapter } from './adapter';

const LAYOUT_ATTRIBUTE = 'data-oc-submit-layout';
const PART_ATTRIBUTE = 'data-oc-submit-part';

interface MovedNode {
  readonly node: Node;
  readonly parent: Node;
  readonly next: Node | null;
}

interface SubmitFormLayoutState {
  readonly card: HTMLElement;
  readonly moves: MovedNode[];
  readonly labelTexts: { readonly node: Text; readonly original: string }[];
  readonly markedParts: Element[];
  readonly stopListening: AbortController;
}

const layoutStates = new WeakMap<HTMLElement, SubmitFormLayoutState>();

/** "Problem:" becomes "Problem": the mock's field labels carry no colon. */
export function labelWithoutColon(text: string): string {
  return text.replace(/\s*:\s*$/, '').trim();
}

/** The problem key the card head shows: "2294B" on a contest page, the typed code ("33A") on the problemset page. */
export function submittedProblemKey(pathname: string, problemIndex: string, problemCode: string): string {
  const code = problemCode.trim().toUpperCase();
  if (code) return code;
  const contestId = /\/(?:contest|gym)\/(\d+)\//.exec(pathname)?.[1];
  return contestId && problemIndex ? contestId + problemIndex : problemIndex;
}

function moveInto(state: SubmitFormLayoutState, target: Element, nodes: readonly (Node | null | undefined)[]): void {
  for (const node of nodes) {
    if (!node?.parentNode) continue;
    state.moves.push({ node, parent: node.parentNode, next: node.nextSibling });
    target.append(node);
  }
}

function markPart(state: SubmitFormLayoutState, element: Element | null | undefined, part: string): void {
  if (!element) return;
  element.setAttribute(PART_ATTRIBUTE, part);
  state.markedParts.push(element);
}

function stripLabelColon(state: SubmitFormLayoutState, element: Element | null | undefined): void {
  if (!element) return;
  for (const node of element.childNodes) {
    if (!(node instanceof Text) || !node.data.includes(':')) continue;
    state.labelTexts.push({ node, original: node.data });
    node.data = labelWithoutColon(node.data);
    return;
  }
}

function createElement(tag: string, className: string, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

interface EditorCardParts {
  readonly card: HTMLElement;
  readonly sub: HTMLElement;
  readonly tools: HTMLElement;
  readonly body: HTMLElement;
  readonly foot: HTMLElement;
}

function buildEditorCard(): EditorCardParts {
  const card = createElement('section', 'oc oc-editor-card');
  card.setAttribute('aria-label', 'Source code');
  const head = createElement('div', 'oc-editor-card__head');
  const sub = createElement('span', 'oc-editor-card__sub');
  const tools = createElement('div', 'oc-editor-card__tools');
  head.append(createElement('h2', 'oc-editor-card__title', 'Source code'), sub, tools);
  const body = createElement('div', 'oc-editor-card__body');
  const foot = createElement('div', 'oc-editor-card__foot');
  foot.append(createElement('span', 'oc-editor-card__status'));
  card.append(head, body, foot);
  return { card, sub, tools, body, foot };
}

/** What Codeforces wrote about the source of the last try, for example that the same code was sent before. */
export function visibleSourceError(form: HTMLElement): string {
  return (
    [...form.querySelectorAll<HTMLElement>('span.error[class*="for__source"]')]
      .filter((error) => error.style.display !== 'none')
      .map((error) => error.textContent.trim())
      .find(Boolean) ?? ''
  );
}

function adaptSubmitForm(form: HTMLElement, state: SubmitFormLayoutState, parts: EditorCardParts): boolean {
  const editorCell = form.querySelector<HTMLElement>('td.aceEditorTd');
  const submitButton = form.querySelector<HTMLElement>('#singlePageSubmitButton');
  if (!editorCell || !submitButton) return false;
  editorCell.prepend(parts.card);
  moveInto(state, parts.body, [form.querySelector('#sourceCodeTextarea'), form.querySelector('#editor')]);
  moveInto(state, parts.tools, [
    form.querySelector('#toggleEditorCheckbox'),
    form.querySelector('label.toggleEditorCheckboxLabel'),
    form.querySelector('div.tabSizeDiv'),
  ]);
  stripLabelColon(state, form.querySelector('div.tabSizeDiv > label'));
  const submitWrapper = submitButton.parentElement?.tagName === 'DIV' ? submitButton.parentElement : submitButton;
  const submitRow = submitWrapper.closest('tr');
  moveInto(state, parts.foot, [submitWrapper]);
  markPart(state, form.querySelector('table.table-form'), 'table');
  markPart(state, editorCell.closest('tr'), 'source-row');
  markPart(state, submitRow, 'submit-row');
  markPart(state, form.querySelector('input[name="sourceFile"]')?.closest('tr'), 'file-row');
  markPart(state, form.querySelector('tr.subscription-row'), 'message-row');
  const fieldRows = [...form.querySelectorAll('tr')].filter((row) => row.querySelector(':scope > td.field-name'));
  markPart(state, fieldRows[0], 'problem-row');
  markPart(state, fieldRows[1], 'language-row');
  for (const label of form.querySelectorAll('td.field-name')) stripLabelColon(state, label);

  const problemIndex = form.querySelector<HTMLSelectElement>('select[name="submittedProblemIndex"]');
  const problemCode = form.querySelector<HTMLInputElement>('input[name="submittedProblemCode"]');
  const showProblemKey = (): void => {
    parts.sub.textContent = submittedProblemKey(location.pathname, problemIndex?.value ?? '', problemCode?.value ?? '');
  };
  showProblemKey();
  problemIndex?.addEventListener('change', showProblemKey, { signal: state.stopListening.signal });
  problemCode?.addEventListener('input', showProblemKey, { signal: state.stopListening.signal });
  return true;
}

function adaptCustomTest(form: HTMLElement, state: SubmitFormLayoutState, parts: EditorCardParts): boolean {
  const row = form.querySelector<HTMLElement>(':scope > table > tbody > tr');
  const [sourceCell, sideCell] = row ? [...row.children] : [];
  const runButton = form.querySelector<HTMLElement>('input[name="submit"]');
  const sourceBlock = sourceCell?.querySelector(':scope > div');
  if (!row || !sourceCell || !sideCell || !runButton || !sourceBlock) return false;
  parts.sub.remove();
  sourceBlock.append(parts.card);
  moveInto(state, parts.body, [form.querySelector('#sourceCodeTextarea'), form.querySelector('#editor')]);
  moveInto(state, parts.tools, [
    form.querySelector('#toggleEditorCheckbox'),
    form.querySelector('label.toggleEditorCheckboxLabel'),
    form.querySelector('div.tabSizeDiv'),
  ]);
  stripLabelColon(state, form.querySelector('div.tabSizeDiv > label'));
  const runBlock = runButton.parentElement;
  moveInto(state, parts.foot, [runButton]);
  markPart(state, form.querySelector(':scope > table'), 'table');
  markPart(state, row, 'customtest-row');
  markPart(state, sourceBlock, 'source');
  markPart(state, runBlock, 'run');
  const [languageBlock, inputBlock, outputBlock] = sideCell.querySelectorAll(':scope > div');
  markPart(state, languageBlock, 'language');
  markPart(state, inputBlock, 'input');
  markPart(state, outputBlock, 'output');
  stripLabelColon(state, languageBlock);
  stripLabelColon(state, inputBlock?.querySelector(':scope > div'));
  stripLabelColon(state, outputBlock?.querySelector(':scope > div'));
  return true;
}

/**
 * Builds the mock's submit layout from Codeforces' submit and custom test forms: one editor card (head with the
 * title, the problem key and the editor switches; body with the editor; foot with the one primary button), with
 * the fields above it and the file chooser, input and output under it.
 */
export const submitFormLayout: SkinAdapter = {
  name: 'submit-form-layout',
  // The last node each form needs, matched as it is parsed, so the card exists before the first paint.
  selector: 'form.submit-form #singlePageSubmitButton, form.customtest textarea[name="output"]',
  reason:
    'The editor, its switches and the submit button sit in separate table rows of the form, so the card that holds them as one head, body and foot needs a wrapper and moved nodes.',
  looks: 'skinned',
  matches: (url) => /\/(submit|customtest)(\/|$)/.test(url.pathname),
  adapt(lastField) {
    const form = lastField.closest<HTMLElement>('form');
    if (!form || layoutStates.has(form) || form.hasAttribute(LAYOUT_ATTRIBUTE)) return;
    const parts = buildEditorCard();
    const state: SubmitFormLayoutState = {
      card: parts.card,
      moves: [],
      labelTexts: [],
      markedParts: [],
      stopListening: new AbortController(),
    };
    const isCustomTest = form.classList.contains('customtest');
    const adapted = isCustomTest ? adaptCustomTest(form, state, parts) : adaptSubmitForm(form, state, parts);
    if (!adapted) {
      parts.card.remove();
      return;
    }
    if (visibleSourceError(form)) parts.card.classList.add('is-invalid');
    form.setAttribute(LAYOUT_ATTRIBUTE, isCustomTest ? 'customtest' : 'submit');
    layoutStates.set(form, state);
    window.dispatchEvent(new Event('resize'));
  },
  revert(lastField) {
    const form = lastField.closest<HTMLElement>('form');
    const state = form ? layoutStates.get(form) : undefined;
    if (!form || !state) return;
    state.stopListening.abort();
    for (const { node, parent, next } of [...state.moves].reverse()) parent.insertBefore(node, next);
    state.card.remove();
    for (const { node, original } of state.labelTexts) node.data = original;
    for (const element of state.markedParts) element.removeAttribute(PART_ATTRIBUTE);
    form.removeAttribute(LAYOUT_ATTRIBUTE);
    layoutStates.delete(form);
    window.dispatchEvent(new Event('resize'));
  },
};
