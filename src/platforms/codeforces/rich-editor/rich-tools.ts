import { el } from '@/core/dom/create-element';
import { ariaKeyShortcuts, shortcutLabel } from '@/core/dom/keyboard';
import { maskIcon } from '@/platforms/codeforces/ui/mask-icon';

import { RICH_ICONS, type RichIcon } from './icons';

interface Tool {
  /** The class of the site's own button. */
  readonly name: string;
  readonly label: string;
  readonly icon?: RichIcon;
  readonly words?: string;
  readonly shortcut?: string;
}

/** The tools that people use in a message; every other button of the site stands behind "More". */
const FIRST_TOOLS: readonly Tool[] = [
  { name: 'bold', label: 'Bold', icon: 'bold', shortcut: 'Mod-B' },
  { name: 'italic', label: 'Italic', icon: 'italic', shortcut: 'Mod-I' },
  { name: 'insertUnorderedList', label: 'Bulleted list', icon: 'bulletList' },
  { name: 'insertOrderedList', label: 'Numbered list', icon: 'numberList' },
  { name: 'createLink', label: 'Link', icon: 'link', shortcut: 'Mod-K' },
  { name: 'insertImage', label: 'Picture by address', icon: 'picture' },
];

/** The look of the text. */
const TEXT_TOOLS: readonly Tool[] = [
  { name: 'underline', label: 'Underline', icon: 'underline', shortcut: 'Mod-U' },
  { name: 'strikeThrough', label: 'Strikethrough', icon: 'strike' },
  { name: 'subscript', label: 'Subscript', icon: 'subscript' },
  { name: 'superscript', label: 'Superscript', icon: 'superscript' },
  { name: 'h1', label: 'Large heading', words: 'H1' },
  { name: 'h2', label: 'Heading', words: 'H2' },
  { name: 'h3', label: 'Small heading', words: 'H3' },
  { name: 'removeFormat', label: 'Clear formatting', icon: 'clear' },
];

/** The shape of the paragraph, and the tools of the editor itself. */
const BLOCK_TOOLS: readonly Tool[] = [
  { name: 'justifyLeft', label: 'Align left', icon: 'alignLeft' },
  { name: 'justifyCenter', label: 'Centre', icon: 'alignCenter' },
  { name: 'justifyRight', label: 'Align right', icon: 'alignRight' },
  { name: 'justifyFull', label: 'Justify', icon: 'alignFull' },
  { name: 'indent', label: 'Move right', icon: 'indent' },
  { name: 'outdent', label: 'Move left', icon: 'outdent' },
  { name: 'insertHorizontalRule', label: 'Line across', icon: 'rule' },
  { name: 'insertTable', label: 'Table', icon: 'table' },
  { name: 'undo', label: 'Undo', icon: 'undo' },
  { name: 'redo', label: 'Redo', icon: 'redo' },
  { name: 'pasteAsText', label: 'Paste as plain text', words: 'Paste plain' },
  { name: 'html', label: 'Write HTML', words: 'HTML' },
];

const KNOWN = new Set([...FIRST_TOOLS, ...TEXT_TOOLS, ...BLOCK_TOOLS].map(({ name }) => name));

/** The site's button for a tool. */
const nativeOf = (native: HTMLElement, name: string): HTMLElement | null =>
  native.querySelector<HTMLElement>(`:scope > li.${CSS.escape(name)}`);

/** Buttons of the site that this table does not know get the words of their own tip, so none of them is lost. */
function unknownTools(native: HTMLElement): Tool[] {
  return [...native.querySelectorAll<HTMLElement>(':scope > li:not(.separator)')].flatMap((item) => {
    const names = [...item.classList].filter((name) => name !== 'active' && name !== 'wysiwyg-button-hover');
    const [name] = names;
    if (!name || names.some((one) => KNOWN.has(one))) return [];
    return [{ name, label: item.title || name, words: item.title || name }];
  });
}

function toolButton({ name, label, icon, words, shortcut }: Tool): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      class: `oc-rich-editor__tool${words ? ' oc-rich-editor__tool--words' : ''}`,
      tabindex: -1,
      'data-tool': name,
      'data-tip': shortcut ? `${label}  ${shortcutLabel(shortcut)}` : label,
      'aria-label': label,
      'aria-keyshortcuts': shortcut && ariaKeyShortcuts(shortcut),
    },
    words ?? (icon && maskIcon(RICH_ICONS[icon], 'oc-rich-editor__icon')),
  );
}

/** Tools with a state: what `queryCommandState` calls them. */
const WITH_STATE = [
  'bold',
  'italic',
  'underline',
  'strikeThrough',
  'subscript',
  'superscript',
  'insertUnorderedList',
  'insertOrderedList',
];

export interface RichTools {
  readonly root: HTMLElement;
  /** Shows which tools hold at the caret. */
  readonly sync: (page: Document, isSource: boolean) => void;
  readonly focus: () => void;
}

/** The row of tools: one stop for Tab, arrows inside, and a press never takes the focus from the text. */
export function buildRichTools(native: HTMLElement, onTool: (name: string, native: HTMLElement) => void): RichTools {
  const has = ({ name }: Tool): boolean => nativeOf(native, name) !== null;
  const first = FIRST_TOOLS.filter(has).map(toolButton);
  const more = [TEXT_TOOLS.filter(has), [...BLOCK_TOOLS.filter(has), ...unknownTools(native)]];
  const moreRows = el(
    'div',
    { id: 'oc-rich-more-tools', hidden: true },
    more.map((tools) => el('div', { class: 'oc-rich-editor__tool-row' }, tools.map(toolButton))),
  );
  const moreButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-rich-editor__tool',
      tabindex: -1,
      'data-tip': 'More tools',
      'aria-label': 'More tools',
      'aria-expanded': 'false',
      'aria-controls': moreRows.id,
      onclick: () => {
        moreRows.hidden = !moreRows.hidden;
        moreButton.setAttribute('aria-expanded', String(!moreRows.hidden));
      },
    },
    maskIcon(RICH_ICONS.more, 'oc-rich-editor__icon'),
  );
  const root = el('div', { class: 'oc-rich-editor__tools', role: 'toolbar', 'aria-label': 'Formatting' }, [
    el('div', { class: 'oc-rich-editor__tool-row' }, [first, more.flat().length ? moreButton : null]),
    moreRows,
  ]);
  const buttons = [...root.querySelectorAll('button')];
  const makeStop = (stop: HTMLButtonElement): void => {
    for (const button of buttons) button.tabIndex = button === stop ? 0 : -1;
  };
  if (buttons[0]) makeStop(buttons[0]);
  root.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  root.addEventListener('click', ({ target }) => {
    const button = target instanceof Element ? target.closest('button') : null;
    if (!button) return;
    makeStop(button);
    const { tool } = button.dataset;
    const item = tool ? nativeOf(native, tool) : null;
    if (tool && item && button.getAttribute('aria-disabled') !== 'true') onTool(tool, item);
  });
  root.addEventListener('keydown', (event) => {
    const seen = buttons.filter((button) => button.checkVisibility());
    const at = seen.findIndex((button) => button === document.activeElement);
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: -1 }[
      event.key
    ];
    if (next === undefined || at < 0) return;
    event.preventDefault();
    const button = seen.at(next % seen.length);
    if (!button) return;
    makeStop(button);
    button.focus();
  });
  const press = (button: HTMLButtonElement, isOn: boolean): void => {
    button.setAttribute('aria-pressed', String(isOn));
  };
  return {
    root,
    sync: (page, isSource) => {
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- the site's editor works with these commands
      const block = isSource ? '' : page.queryCommandValue('formatBlock').toLowerCase();
      for (const button of buttons) {
        const { tool = '' } = button.dataset;
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- the site's editor works with these commands
        if (WITH_STATE.includes(tool)) press(button, !isSource && page.queryCommandState(tool));
        else if (/^h[1-6]$/.test(tool)) press(button, block === tool);
        else if (tool === 'pasteAsText' || tool === 'html')
          press(button, nativeOf(native, tool)?.classList.contains('active') ?? false);
        if (tool && tool !== 'html') button.setAttribute('aria-disabled', String(isSource));
      }
    },
    focus: () => {
      (buttons.find((button) => button.tabIndex === 0 && button.checkVisibility()) ?? buttons[0])?.focus();
    },
  };
}
