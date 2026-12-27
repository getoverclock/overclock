import { sleep } from '@/core/async/sleep';
import { el } from '@/core/dom/create-element';
import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import { readDraft } from '@/platforms/codeforces/drafts';
import { currentHandle } from '@/platforms/codeforces/session';
import { submittedProblemKey, visibleSourceError } from '@/platforms/codeforces/skin/adapters/submit-form-layout';
import { languagePicker } from '@/platforms/codeforces/ui/language-picker';
import { getSettings, type Settings } from '@/settings/settings';

import { CODE_HASH } from './code-hash';
import { optionForLanguage } from './code-language';
import { moveUnknownWordsIntoCard, takesCode } from './native-form';
import { LANGUAGE_SHOWN_EVENT, submitPanel } from './submit-panel';

/** The last field of each native form, matched as it is parsed, so the editor card replaces it before first paint. */
const LAST_NATIVE_FIELD = 'form.submit-form #singlePageSubmitButton, form.customtest textarea[name="output"]';

/** A palette look draws the page; in Classic no `data-oc-ds` is set and the native form stays as Codeforces draws it. */
function isPaletteLook(): boolean {
  return document.documentElement.hasAttribute('data-oc-ds');
}

/**
 * Codeforces' own submit and custom test pages. Palette looks get the problem page's editor card, with the native form
 * hidden in the page to receive the code and the language. Classic keeps the native form and only puts the language
 * picker in the native select's box. A live switch of the look swaps one for the other.
 */
export async function mountSubmitPageEditor(url: URL): Promise<void> {
  const settings = await getSettings();
  await whenElementParsed(LAST_NATIVE_FIELD);
  const form = document.querySelector<HTMLFormElement>('form.submit-form, form.customtest');
  if (!form || form.querySelector('.oc-submit, .oc-lang-picker')) return;
  type Editor = 'card' | 'native-file' | 'classic';
  const editorFor = (): Editor => (!isPaletteLook() ? 'classic' : takesCode(form) ? 'card' : 'native-file');
  const mount = (editor: Editor): (() => void) => {
    if (editor === 'classic') return mountClassicLanguagePicker(form);
    return editor === 'card' ? mountEditorCard(form, url, settings) : showNativeSubmitButton(form);
  };
  let shown = editorFor();
  if (shown === 'classic') await giveDraftToNativeForm(form);
  let unmount = mount(shown);
  const follow = new MutationObserver(() => {
    const next = editorFor();
    if (next === shown) return;
    unmount();
    shown = next;
    unmount = mount(shown);
  });
  follow.observe(document.documentElement, { attributeFilter: ['data-oc-ds'] });
  // Codeforces marks the form when the picked problem takes a file and no code.
  follow.observe(form, { attributeFilter: ['class'] });
}

/**
 * Where the form takes a file, Codeforces hides the row of the source. The look keeps the submit button in the card of
 * that row, so the button goes back to its own row.
 */
function showNativeSubmitButton(form: HTMLFormElement): () => void {
  const holder = form.querySelector('#singlePageSubmitButton')?.parentElement;
  const row = form.querySelector<HTMLElement>("tr[data-oc-submit-part='submit-row']");
  const place = row?.querySelector('td > div') ?? row?.querySelector('td');
  if (!holder?.parentNode || !row || !place || row.contains(holder)) return () => undefined;
  const { parentNode, nextSibling } = holder;
  const cssText = row.style.cssText;
  place.append(holder);
  row.style.setProperty('display', 'block', 'important');
  row.style.setProperty('grid-column', '1 / -1');
  // Under the row of the file (skin/kit/submit.css).
  row.style.setProperty('grid-row', '5');
  return () => {
    // The look may have taken its card away already and put the button back itself.
    if (parentNode.isConnected) parentNode.insertBefore(holder, nextSibling);
    row.style.cssText = cssText;
  };
}

/** The submit box led here because its own way did not work, so Codeforces' form gets the code of that box. */
async function giveDraftToNativeForm(form: HTMLFormElement): Promise<void> {
  if (!location.hash.startsWith(CODE_HASH)) return;
  const key = decodeURIComponent(location.hash.slice(CODE_HASH.length));
  const source = form.querySelector<HTMLTextAreaElement>('textarea[name=source]');
  const draft = key ? await readDraft(key, currentHandle()) : null;
  if (!draft || !source || source.value) return;
  await whenDocumentReady();
  source.value = draft.code;
  const select = form.querySelector<HTMLSelectElement>('select[name=programTypeId]');
  const language =
    draft.lang &&
    optionForLanguage(draft.lang, select ? [...select.options].map(({ value, text }) => [value, text]) : []);
  if (select && language) {
    select.value = language;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // Codeforces' script takes the code into its editor on this event.
  source.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Puts the language picker in the native select's box: same size, float, margins and alignment, so nothing moves. The
 * select stays in the flow under the trigger, invisible, because the line around it aligns to its baseline.
 */
function mountClassicLanguagePicker(form: HTMLFormElement): () => void {
  const select = form.querySelector<HTMLSelectElement>('select[name=programTypeId]');
  if (!select?.parentNode) return () => undefined;
  const { parentNode, nextSibling } = select;
  const box = select.getBoundingClientRect();
  // A computed style is live and empties once the picker takes the select, so its values are copied first.
  const { float, margin, verticalAlign } = getComputedStyle(select);
  const placement = { float, margin, 'vertical-align': verticalAlign };
  const picker = languagePicker(select, 'start');
  picker.root.classList.add('oc-lang-picker--native-box');
  picker.root.style.setProperty('--oc-native-box-width', `${box.width}px`);
  picker.root.style.setProperty('--oc-native-box-height', `${box.height}px`);
  for (const [property, value] of Object.entries(placement)) picker.root.style.setProperty(property, value);
  parentNode.insertBefore(picker.root, nextSibling);
  picker.refresh();
  return () => {
    parentNode.insertBefore(select, picker.root);
    picker.root.remove();
    select.hidden = false;
    select.removeAttribute('tabindex');
    select.removeAttribute('aria-hidden');
  };
}

/** The error that Codeforces wrote beside the source of the last try stands under the card until the code changes. */
function showSourceError(form: HTMLFormElement, panel: HTMLElement): () => void {
  const text = visibleSourceError(form);
  if (!text) return () => undefined;
  const error = el('p', { class: 'oc-submit-error', role: 'alert' }, text);
  panel.querySelector('.oc-editor-card')?.after(error);
  const remove = (): void => {
    error.remove();
  };
  panel.addEventListener('input', remove, { once: true });
  return remove;
}

/**
 * Codeforces' note about the picked language, for example that PyPy is faster than Python. Its script fills the native
 * element when the native select changes, so that element moves into the card and the select hears of each pick.
 */
function moveLanguageNoteIntoCard(form: HTMLFormElement, panel: HTMLElement): () => void {
  const note = form.querySelector<HTMLElement>('.programTypeNotice');
  const place = note?.parentElement;
  const nativeLanguage = form.querySelector<HTMLSelectElement>('select[name=programTypeId]');
  const picked = panel.querySelector<HTMLSelectElement>('.oc-lang-select');
  if (!note || !place || !nativeLanguage || !picked) return () => undefined;
  const foot = panel.querySelector('.oc-editor-card__foot');
  const row = el('div', { class: 'oc-submit-language-note', role: 'status' }, note);
  foot?.before(row);
  // Where there is nothing to say, the script writes a space.
  const syncRow = (): void => {
    row.hidden = !note.textContent.trim();
  };
  syncRow();
  const words = new MutationObserver(syncRow);
  words.observe(note, { childList: true, characterData: true, subtree: true });
  const tellNativeForm = (): void => {
    nativeLanguage.value = picked.value;
    nativeLanguage.dispatchEvent(new Event('change', { bubbles: true }));
  };
  for (const type of ['change', LANGUAGE_SHOWN_EVENT]) picked.addEventListener(type, tellNativeForm);
  void whenDocumentReady().then(async () => {
    // Codeforces' ready scripts write the note for the language that the page was served with.
    await sleep(0);
    if (row.isConnected && nativeLanguage.value !== picked.value) tellNativeForm();
  });
  return () => {
    words.disconnect();
    for (const type of ['change', LANGUAGE_SHOWN_EVENT]) picked.removeEventListener(type, tellNativeForm);
    place.append(note);
    row.remove();
  };
}

/** The same words on a problem page, while the look hides the form beside the statement. Classic shows that form. */
export function showWordsOfHiddenForm(form: HTMLFormElement, panel: HTMLElement): void {
  let undo: (() => void)[] = [];
  const follow = (): void => {
    const isHidden = document.documentElement.hasAttribute('data-oc-ds');
    if (isHidden === undo.length > 0) return;
    for (const back of undo) back();
    undo = isHidden
      ? [showSourceError(form, panel), moveLanguageNoteIntoCard(form, panel), moveUnknownWordsIntoCard([form], panel)]
      : [];
  };
  follow();
  new MutationObserver(follow).observe(document.documentElement, { attributeFilter: ['data-oc-ds'] });
}

/** Mounts the editor card and hides the native parts it replaces; the returned function puts the native form back. */
function mountEditorCard(form: HTMLFormElement, url: URL, settings: Settings): () => void {
  const hidden: [HTMLElement, string][] = [];
  const hideNativePart = (part: Element | null | undefined): void => {
    if (!(part instanceof HTMLElement)) return;
    hidden.push([part, part.style.cssText]);
    part.style.setProperty('display', 'none', 'important');
  };
  const contestId = Number(/\/(?:contest|gym)\/(\d+)/.exec(url.pathname)?.[1] ?? 0);
  const problem = { contestId, index: '', basePath: url.pathname.replace(/\/(submit|customtest).*$/, ''), key: '' };
  const context = { problem: { ...problem, kind: 'contest' as const }, settings };
  let panel: HTMLElement;
  const unmounted = new AbortController();
  let putLanguageNoteBack = (): void => undefined;
  let putWordsBack = (): void => undefined;
  const placeholders: [HTMLTextAreaElement, string | null][] = [];
  if (form.classList.contains('customtest')) {
    const sourceBlock = form.querySelector(':scope > table > tbody > tr > td:first-child > div');
    const languageBlock = form.querySelector('select[name=programTypeId]')?.closest('td > div');
    panel = submitPanel(context, currentHandle(), { kind: 'customtest', form, unmounted: unmounted.signal });
    panel.style.setProperty('grid-area', '2 / 1 / auto / -1');
    sourceBlock?.before(panel);
    const input = form.querySelector<HTMLTextAreaElement>('textarea[name=input]');
    const output = form.querySelector<HTMLTextAreaElement>('textarea[name=output]');
    for (const [field, text] of [
      [input, 'Input for your program'],
      [output, 'Run the code to see its output here.'],
    ] as const) {
      if (!field) continue;
      placeholders.push([field, field.getAttribute('placeholder')]);
      field.placeholder = text;
    }
    hideNativePart(sourceBlock);
    hideNativePart(languageBlock);
    hideNativePart(form.querySelector('input[name="submit"]')?.parentElement);
  } else {
    const problemIndex = form.querySelector<HTMLSelectElement>('select[name="submittedProblemIndex"]');
    const problemCode = form.querySelector<HTMLInputElement>('input[name="submittedProblemCode"]');
    const problemKey = (): string =>
      submittedProblemKey(url.pathname, problemIndex?.value ?? '', problemCode?.value ?? '');
    const sourceRow = form.querySelector('td.aceEditorTd')?.closest('tr');
    panel = submitPanel(context, currentHandle(), { kind: 'submit', form, problemKey, unmounted: unmounted.signal });
    sourceRow?.closest('table')?.after(panel);
    putLanguageNoteBack = moveLanguageNoteIntoCard(form, panel);
    hideNativePart(sourceRow);
    hideNativePart(form.querySelector('select[name=programTypeId]')?.closest('tr'));
    hideNativePart(form.querySelector('input[name="sourceFile"]')?.closest('tr'));
    hideNativePart(form.querySelector('#singlePageSubmitButton')?.closest('tr'));
    const submitRow = form.querySelector("tr[data-oc-submit-part='submit-row']");
    putWordsBack = moveUnknownWordsIntoCard(
      [...hidden.map(([part]) => part), ...(submitRow ? [submitRow] : [])],
      panel,
    );
  }
  showSourceError(form, panel);
  return () => {
    unmounted.abort();
    putWordsBack();
    putLanguageNoteBack();
    panel.remove();
    for (const [part, cssText] of hidden) part.style.cssText = cssText;
    for (const [field, text] of placeholders) {
      if (text === null) field.removeAttribute('placeholder');
      else field.placeholder = text;
    }
  };
}
