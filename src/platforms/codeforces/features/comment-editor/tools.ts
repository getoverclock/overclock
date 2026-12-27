import { el } from '@/core/dom/create-element';
import { ariaKeyShortcuts, shortcutLabel } from '@/core/dom/keyboard';

import { type EditorIcon, editorIcon } from './icons';

export type ToolName =
  | 'bold'
  | 'italic'
  | 'bulletList'
  | 'numberList'
  | 'picture'
  | 'link'
  | 'codeBlock'
  | 'codeInLine'
  | 'formula'
  | 'formulaOnOwnLine'
  | 'spoiler'
  | 'user'
  | 'submission'
  | 'problem'
  | 'contest'
  | 'standings'
  | 'more'
  | 'keys';

interface Tool {
  readonly name: ToolName;
  /** The name for a screen reader and the start of the tip. */
  readonly label: string;
  /** Words on the button; without them it shows its icon. */
  readonly words?: string;
  readonly icon?: EditorIcon;
  /** What the tip adds: a key or the marks. */
  readonly hint?: string;
  /** In the form of `ariaKeyShortcuts`. */
  readonly shortcut?: string;
}

/** The tools in their groups, in the order of Codeforces' own toolbar. */
const TOOL_GROUPS: readonly (readonly Tool[])[] = [
  [
    { name: 'bold', label: 'Bold', icon: 'bold', shortcut: 'Mod-B' },
    { name: 'italic', label: 'Italic', icon: 'italic', shortcut: 'Mod-I' },
  ],
  [
    { name: 'bulletList', label: 'Bulleted list', icon: 'bulletList', shortcut: 'Mod-Shift-8' },
    { name: 'numberList', label: 'Numbered list', icon: 'numberList', shortcut: 'Mod-Shift-7' },
  ],
  [
    { name: 'picture', label: 'Picture by address', icon: 'picture', hint: 'Ctrl+P' },
    { name: 'link', label: 'Link', icon: 'link', hint: `Ctrl+L or ${shortcutLabel('Mod-K')}`, shortcut: 'Mod-K' },
  ],
  [
    { name: 'codeBlock', label: 'Code block', words: 'Code', shortcut: 'Mod-Shift-E' },
    { name: 'codeInLine', label: 'Code in a line of text', icon: 'codeInLine', shortcut: 'Mod-E' },
  ],
  [
    { name: 'formula', label: 'Formula in the text', words: 'Formula' },
    { name: 'formulaOnOwnLine', label: 'Formula on its own line', icon: 'formulaOnOwnLine' },
  ],
  [
    { name: 'spoiler', label: 'Spoiler', words: 'Spoiler', hint: 'text that opens on a press' },
    { name: 'user', label: 'Name a person', words: 'User' },
    { name: 'submission', label: 'Link to a submission', words: 'Submission' },
    { name: 'problem', label: 'Link to a problem', words: 'Problem' },
    { name: 'contest', label: 'Link to a contest', words: 'Contest' },
    { name: 'standings', label: 'Link to the standings', words: 'Standings' },
    { name: 'more', label: 'Submission, problem, contest or standings', words: 'Problem…' },
  ],
  [{ name: 'keys', label: 'Keys and help', icon: 'keys' }],
];

function toolButton({ name, label, words, icon, hint, shortcut }: Tool): HTMLButtonElement {
  const detail = hint ?? (shortcut && shortcutLabel(shortcut));
  return el(
    'button',
    {
      type: 'button',
      class: `oc-comment-editor__tool${words ? ' oc-comment-editor__tool--words' : ''}`,
      tabindex: -1,
      'data-tool': name,
      'data-tip': detail ? `${label}  ${detail}` : label,
      'aria-label': label,
      'aria-keyshortcuts': shortcut && ariaKeyShortcuts(shortcut),
    },
    words ?? (icon && editorIcon(icon)),
  );
}

export interface Toolbar {
  readonly root: HTMLElement;
  /** Puts the keyboard on the tool that was used last. */
  readonly focus: () => void;
  /** Marks the tool whose panel is open. */
  readonly markOpen: (name: ToolName | null) => void;
}

/** The row of tools: one stop for Tab, arrows inside, and a press never takes the focus from the text. */
export function buildToolbar(onTool: (name: ToolName) => void): Toolbar {
  const root = el(
    'div',
    { class: 'oc-comment-editor__tools', role: 'toolbar', 'aria-label': 'Formatting' },
    TOOL_GROUPS.map((group) => el('div', { class: 'oc-comment-editor__tool-group' }, group.map(toolButton))),
  );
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
    onTool(button.dataset.tool as ToolName);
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
  return {
    root,
    focus: () => {
      (buttons.find((button) => button.tabIndex === 0 && button.checkVisibility()) ?? buttons[0])?.focus();
    },
    markOpen: (name) => {
      for (const button of buttons) {
        const { tool } = button.dataset;
        const isTag = name !== null && ['submission', 'problem', 'contest', 'standings'].includes(name);
        if (tool === name || (isTag && tool === 'more')) button.setAttribute('aria-expanded', 'true');
        else button.removeAttribute('aria-expanded');
      }
    },
  };
}
