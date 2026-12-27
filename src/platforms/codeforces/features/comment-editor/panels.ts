import { el } from '@/core/dom/create-element';
import { shortcutKeys } from '@/core/dom/keyboard';
import { isComposingText } from '@/core/dom/text-area-editing';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { KeptComment } from '@/platforms/codeforces/kept-comments';

import { codeforcesTag, TAG_KINDS, type TagKind, tagValue } from './site-address';

const ADDRESS = /^https?:\/\/\S+$/;
const PEOPLE_SHOWN = 6;

export interface HandleHit {
  readonly handle: string;
  readonly rankClass: string;
}

/** Enter in a field presses the button of the panel; in the site's form it would post the comment. */
function onEnter(panel: HTMLElement, submit: () => void): void {
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement) || isComposingText(event)) return;
    event.preventDefault();
    event.stopPropagation();
    submit();
  });
}

function field(label: string, value: string, attributes: Readonly<Record<string, string>> = {}) {
  const input = el('input', {
    class: 'oc-input',
    type: 'text',
    value,
    autocomplete: 'off',
    spellcheck: 'false',
    ...attributes,
  });
  return { input, root: el('label', { class: 'oc-comment-editor__field' }, [label, input]) };
}

function noteLine(text: string) {
  const root = el('p', { class: 'oc-comment-editor__note', role: 'status' }, text);
  return {
    root,
    show: (words: string, isWrong = false): void => {
      root.textContent = words;
      root.classList.toggle('oc-comment-editor__note--bad', isWrong);
    },
  };
}

const mainButton = (label: string, run: () => void): HTMLElement =>
  el('button', { type: 'button', class: 'oc-button oc-button--primary', onclick: run }, label);

/** The panel for a link or a picture. `onAdd` gets a checked address. */
export function addressPanel(
  kind: 'link' | 'picture',
  selected: string,
  onAdd: (address: string, words: string) => void,
): HTMLElement {
  const isPicture = kind === 'picture';
  const isAddress = ADDRESS.test(selected);
  const address = field('Address', isAddress ? selected : '', { placeholder: 'https://', inputmode: 'url' });
  const words = field(isPicture ? 'Description, if you like' : 'Words of the link', isAddress ? '' : selected);
  const note = noteLine(
    isPicture
      ? 'Codeforces takes no picture files in a comment. Put the picture on the web first, then paste its address here.'
      : 'Without words, the address itself is shown.',
  );
  const add = (): void => {
    const typed = address.input.value.trim();
    if (ADDRESS.test(typed)) {
      onAdd(typed, words.input.value.trim());
      return;
    }
    address.input.setAttribute('aria-invalid', 'true');
    note.show('An address starts with https:// and has no spaces.', true);
    address.input.focus();
  };
  const panel = el('div', { class: 'oc-comment-editor__panel' }, [
    el('div', { class: 'oc-comment-editor__row' }, [
      address.root,
      words.root,
      mainButton(isPicture ? 'Add picture' : 'Add link', add),
    ]),
    note.root,
  ]);
  onEnter(panel, add);
  return panel;
}

/** The panel for a tag of Codeforces. A person is found among people known here; nothing is asked of the site. */
export function tagPanel(
  kind: TagKind,
  selected: string,
  findPeople: (query: string) => readonly HandleHit[],
  onKind: (kind: TagKind, typed: string) => void,
  onAdd: (value: string) => void,
): HTMLElement {
  const words = TAG_KINDS[kind];
  const wasTag = codeforcesTag(selected);
  const first = wasTag?.kind === kind ? wasTag.value : words.accepts(selected) ? selected : '';
  const box = field(words.field, first, { placeholder: words.example, autocapitalize: 'off' });
  const note = noteLine('');
  const people = el('div', { class: 'oc-comment-editor__people', role: 'group', 'aria-label': 'Handles' });
  const value = (): string => tagValue(kind, box.input.value);
  const add = (): void => {
    if (words.accepts(value())) {
      onAdd(value());
      return;
    }
    box.input.setAttribute('aria-invalid', 'true');
    note.show(words.wrong, true);
    box.input.focus();
  };
  const show = (): void => {
    box.input.removeAttribute('aria-invalid');
    const typed = value();
    if (typed && words.accepts(typed)) note.show(`Adds [${kind}:${typed}]`);
    else note.show(kind === 'user' ? 'Type a handle, or a part of one.' : 'A number or a pasted Codeforces address.');
    if (kind !== 'user') return;
    people.replaceChildren(
      ...findPeople(typed)
        .slice(0, PEOPLE_SHOWN)
        .map(({ handle, rankClass }) =>
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button oc-button--sm oc-button--ghost',
              onclick: () => {
                onAdd(handle);
              },
            },
            keepUntranslated(el('span', { class: rankClass }, handle)),
          ),
        ),
    );
  };
  const kinds = Object.entries(TAG_KINDS).map(([name, { label }]) =>
    el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--sm oc-button--ghost',
        'aria-pressed': name === kind ? 'true' : 'false',
        onclick: () => {
          onKind(name as TagKind, box.input.value.trim());
        },
      },
      label,
    ),
  );
  box.input.addEventListener('input', show);
  const panel = el('div', { class: 'oc-comment-editor__panel' }, [
    el('div', { class: 'oc-comment-editor__kinds', role: 'group', 'aria-label': 'What to name' }, kinds),
    el('div', { class: 'oc-comment-editor__row' }, [box.root, mainButton(`Add ${words.label.toLowerCase()}`, add)]),
    kind === 'user' && people,
    note.root,
  ]);
  onEnter(panel, add);
  show();
  return panel;
}

const KEYS: readonly (readonly [keys: readonly string[], does: string])[] = [
  [['Mod-Enter'], 'Post'],
  [['Alt-Enter'], 'Preview'],
  [['Mod-B', 'Mod-I'], 'Bold, italic'],
  [['Mod-K'], 'Link'],
  [['Mod-E'], 'Code in a line'],
  [['Mod-Shift-E'], 'Code block, on and off'],
  [['$'], 'On selected text: a formula'],
  [['@'], 'Finds a handle'],
  [['Enter'], 'Goes on with a list'],
  [['Shift-Enter'], 'New paragraph'],
  [['Tab'], 'Moves code to the right'],
  [['Esc', 'Tab'], 'One after the other: leaves the text'],
  [['Alt-F10'], 'To the tools, then arrows'],
];

export function keysPanel(): HTMLElement {
  return el('div', { class: 'oc-comment-editor__panel', tabindex: -1, role: 'region', 'aria-label': 'Keys and help' }, [
    el(
      'dl',
      { class: 'oc-comment-editor__keys' },
      KEYS.map(([shortcuts, does]) =>
        el('div', {}, [
          el(
            'dt',
            {},
            shortcuts.map((shortcut) =>
              el(
                'span',
                { class: 'oc-comment-editor__chord' },
                shortcutKeys(shortcut).map((key) => el('kbd', { class: 'oc-kbd' }, key)),
              ),
            ),
          ),
          el('dd', {}, does),
        ]),
      ),
    ),
    el(
      'p',
      { class: 'oc-comment-editor__note' },
      'Paste code or a Codeforces address, and the editor offers the right marks. Tab takes the offer. Your text stays as it is until you press. One Enter does not start a new line for readers, an empty line does.',
    ),
  ]);
}

const TIME = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DAY = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

export const clockTime = (at: number): string => TIME.format(at);

const whenKept = (at: number): string =>
  `${new Date(at).toDateString() === new Date().toDateString() ? 'Today' : DAY.format(at)}, ${clockTime(at)}`;

/** The start of a kept text on one line, without the lines it quotes. */
export const textStart = (text: string): string =>
  (text.replace(/^>.*$/gm, '').trim() || text).replace(/\s+/g, ' ').trim().slice(0, 160);

/** The texts kept in this browser, and the way to the list that Codeforces keeps in the account. */
export function draftsPanel(
  kept: readonly KeptComment[],
  onUse: (comment: KeptComment) => void,
  onAccountList: () => void,
): HTMLElement {
  const rows = kept.map((comment) =>
    el('li', {}, [
      el('div', {}, [
        el('p', { dir: 'auto' }, textStart(comment.text)),
        el('small', {}, `${comment.label}, ${whenKept(comment.at)}`),
      ]),
      el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--sm',
          onclick: () => {
            onUse(comment);
          },
        },
        'Use it',
      ),
    ]),
  );
  return el(
    'div',
    { class: 'oc-comment-editor__panel oc-comment-editor__panel--low', role: 'region', 'aria-label': 'Drafts' },
    [
      el('strong', {}, 'In this browser'),
      el('p', {}, rows.length ? 'Kept for 30 days, only on this computer.' : 'No other text waits here.'),
      rows.length > 0 && el('ul', { class: 'oc-comment-editor__drafts' }, rows),
      el('div', { class: 'oc-comment-editor__account' }, [
        el('div', {}, [
          el('strong', {}, 'In your Codeforces account'),
          el('p', {}, 'Codeforces keeps no date and no place.'),
        ]),
        el('button', { type: 'button', class: 'oc-button oc-button--sm', onclick: onAccountList }, 'Open its list'),
      ]),
      el('p', { class: 'oc-comment-editor__note' }, '“Use it” first keeps the text that you have now in this list.'),
    ],
  );
}
