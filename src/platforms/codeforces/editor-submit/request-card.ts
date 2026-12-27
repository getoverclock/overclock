import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';

/** Submit stays off this long after the card shows code, so a press meant for something else cannot send it. */
const SETTLE_MS = 1000;

/** What a press on Submit led to when nothing was sent. `isOver`: this code can no longer be sent. */
export interface NotSent {
  readonly text: string;
  readonly isOver?: boolean;
}

export interface RequestCardParts {
  /** Problem key, for example `1932C`. */
  readonly problemKey: string;
  readonly problemName: string;
  readonly code: string;
  /** Lines and bytes of the code, in words. */
  readonly size: string;
  /** True when this code took the place of older code in the same card. */
  readonly isNewer: boolean;
  readonly languagePicker: HTMLElement;
  readonly languageSelect: HTMLSelectElement;
  /** A sentence for code that does not look like the chosen language, or null. */
  readonly doubt: (languageName: string) => string | null;
  /** Resolves to null once the submit box has taken the code over. */
  readonly submit: () => Promise<NotSent | null>;
  readonly cancel: () => void;
}

export interface RequestCard {
  readonly root: HTMLElement;
  /** Names the problem of a later submission that was dropped because this card waits. */
  readonly showPassedOver: (problemKey: string | undefined) => void;
}

/**
 * The card for code from the editor: which problem, how much code, which language, and the only button that sends it.
 * The code stands in the page as text only.
 */
export function drawRequestCard(parts: RequestCardParts): RequestCard {
  const { problemKey, problemName, code, size, isNewer, languagePicker, languageSelect, doubt, submit, cancel } = parts;
  const note = el('p', { class: 'oc-from-editor__note', role: 'status' });
  const passedOver = el('p', { class: 'oc-from-editor__note', role: 'status' });
  // Not a `pre`: Codeforces and every look style each `pre` of the page.
  const source = keepUntranslated(
    el(
      'div',
      {
        class: 'oc-from-editor__code',
        id: 'oc-from-editor-code',
        role: 'region',
        'aria-label': 'The code',
        tabindex: '0',
        hidden: true,
      },
      code,
    ),
  );
  let isOver = false;
  let isAsking = false;

  const showNote = (): void => {
    const language = languageSelect.selectedOptions[0]?.text ?? '';
    const doubtful = doubt(language);
    note.textContent = doubtful
      ? `${doubtful} The chosen language is ${language}.`
      : isNewer
        ? 'Newer code from your editor. It replaced the code that waited here.'
        : '';
  };
  const press = async (): Promise<void> => {
    if (isOver || isAsking) return;
    isAsking = true;
    submitButton.disabled = true;
    try {
      const notSent = await submit();
      if (!notSent) return;
      note.textContent = notSent.text;
      isOver = notSent.isOver ?? false;
    } finally {
      isAsking = false;
      submitButton.disabled = isOver;
    }
  };

  const codeButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost',
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': source.id,
      onclick: () => {
        source.hidden = !source.hidden;
        codeButton.setAttribute('aria-expanded', String(!source.hidden));
        codeButton.textContent = source.hidden ? 'Show code' : 'Hide code';
        source.parentElement?.scrollIntoView({ block: 'nearest' });
      },
    },
    'Show code',
  );
  const submitButton = el(
    'button',
    {
      class: 'oc-button oc-button--primary',
      type: 'button',
      disabled: true,
      onclick: byUser(() => void press()),
    },
    'Submit',
  );
  setTimeout(() => {
    submitButton.disabled = isOver || isAsking;
  }, SETTLE_MS);
  languageSelect.addEventListener('change', showNote);
  showNote();

  const root = el(
    'section',
    { class: 'oc-from-editor', tabindex: '-1', 'aria-label': `Code from your editor for ${problemKey}, ${size}` },
    [
      el('div', { class: 'oc-from-editor__head' }, [
        el('h2', { class: 'oc-from-editor__title' }, 'From your editor'),
        keepUntranslated(el('span', { class: 'oc-from-editor__key' }, problemKey)),
        keepUntranslated(el('span', { class: 'oc-from-editor__name' }, problemName)),
        el('span', { class: 'oc-from-editor__size' }, size),
      ]),
      note,
      passedOver,
      source,
      el('div', { class: 'oc-from-editor__foot' }, [
        languagePicker,
        codeButton,
        el('span', { class: 'oc-from-editor__answers' }, [
          el('button', { class: 'oc-button oc-button--ghost', type: 'button', onclick: byUser(cancel) }, 'Cancel'),
          submitButton,
        ]),
      ]),
    ],
  );
  return {
    root,
    showPassedOver: (key) => {
      passedOver.textContent = key
        ? `Your editor also sent ${key}, which was dropped. Answer here first, then submit ${key} from VS Code again.`
        : '';
    },
  };
}
