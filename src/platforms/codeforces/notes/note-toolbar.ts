import { el } from '@/core/dom/create-element';
import { ariaKeyShortcuts, shortcutLabel } from '@/core/dom/keyboard';
import { keepUntranslated } from '@/core/dom/untranslated';
import { NOTE_COLORS } from '@/core/markdown-editor/css-color';
import {
  FORMAT_SHORTCUTS,
  FORMAT_TOOLS,
  type MarkdownFormat,
  NOTE_TOOLS_KEY,
} from '@/core/markdown-editor/format-shortcuts';
import type { MarkdownEditor } from '@/core/markdown-editor/markdown-editor';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

const MARKDOWN_GUIDE_URL = 'https://www.markdownguide.org/cheat-sheet/';

/** The buttons in their groups: how text looks, what a line is, what to add. */
const TOOL_GROUPS: readonly (readonly MarkdownFormat[])[] = [
  ['bold', 'italic', 'strike', 'highlight', 'code'],
  ['heading', 'bulletList', 'numberedList', 'taskList', 'quote'],
  ['link', 'table', 'codeBlock'],
];
const PICKER_COLUMNS = 6;
const PICKER_ROWS = 5;

const HELP_ICON = ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'];

/** The note writes the colour's name, `[text]{.red}`; the stylesheet keeps each one legible on every theme. */
const TEXT_COLORS = Object.entries(NOTE_COLORS).map(([name, value]) => ({
  label: name.charAt(0).toUpperCase() + name.slice(1),
  value,
}));
const COLOR_ICON = [
  'M12 22a10 10 0 1 1 0-20c5.52 0 10 4 10 9a5 5 0 0 1-5 5h-1.8a1.7 1.7 0 0 0-1.2 2.9 1.7 1.7 0 0 1-1.2 2.9z',
  'M13.5 6.5h.01',
  'M17.5 10.5h.01',
  'M8.5 7.5h.01',
  'M6.5 12.5h.01',
];

/** What each guide row explains beyond the toolbar label. */
const GUIDE_NOTES: Partial<Record<MarkdownFormat, string>> = {
  heading: `Press again for a smaller one, or ${shortcutLabel('Mod-Alt-1')} to 3 for a level`,
  taskList: 'Click the box to tick it',
  codeBlock: 'Name the language after the fence. No name means C++',
  link: 'Paste an address and it becomes a link. The key needs selected words',
  table: 'Or paste cells from a spreadsheet',
};

function buildGuide(): HTMLElement {
  const rows = TOOL_GROUPS.flat().map((format) => {
    const { label, syntax } = FORMAT_TOOLS[format];
    return el('div', { class: 'oc-note__guide-row' }, [
      keepUntranslated(el('span', { class: 'oc-note__guide-syntax' }, syntax)),
      el('span', {}, [label, GUIDE_NOTES[format] ? el('small', {}, GUIDE_NOTES[format]) : null]),
      el('kbd', { class: 'oc-kbd' }, shortcutLabel(FORMAT_SHORTCUTS[format])),
    ]);
  });
  rows.splice(
    5,
    0,
    el('div', { class: 'oc-note__guide-row' }, [
      keepUntranslated(el('span', { class: 'oc-note__guide-syntax' }, '[text]{.blue}')),
      el('span', {}, ['Text colour', el('small', {}, 'Red, orange, green, blue or purple')]),
      el('span', {}),
    ]),
  );
  rows.push(
    el('div', { class: 'oc-note__guide-row' }, [
      keepUntranslated(el('span', { class: 'oc-note__guide-syntax' }, '$O(n \\log n)$')),
      el('span', {}, ['Maths', el('small', {}, 'TeX between dollars, as in statements')]),
      el('span', {}),
    ]),
  );
  return el('div', { class: 'oc-note__guide', hidden: true }, [
    el('div', { class: 'oc-note__guide-rows' }, rows),
    el('div', { class: 'oc-note__guide-foot' }, [
      `Type / at the start of a line to add a list, a table, a link or a video. Code pasted from an editor such as VS Code becomes a code block in its language. Copying from the note keeps the formatting. Tab indents, Esc ends the writing, and ${shortcutLabel(NOTE_TOOLS_KEY)} goes to these tools. `,
      el('a', { href: MARKDOWN_GUIDE_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Full Markdown guide'),
    ]),
  ]);
}

/**
 * The note's formatting toolbar and its Markdown guide. Buttons keep the focus and the selection in the text, so a
 * click formats what is selected; every button names its shortcut.
 */
export function buildNoteToolbar(editor: MarkdownEditor, onUse: () => void): HTMLElement {
  const keepSelection = (event: Event): void => {
    event.preventDefault();
  };
  const guide = buildGuide();
  const swatchButton = (color: { label: string; value: string } | null): HTMLElement =>
    el('button', {
      class: `oc-note__swatch${color ? ' oc-ink' : ' oc-note__swatch--none'}`,
      type: 'button',
      style: color ? { '--oc-ink': color.value } : null,
      title: color?.label ?? 'No colour',
      'aria-label': color?.label ?? 'No colour',
      onmousedown: (event) => {
        event.preventDefault();
      },
      onclick: () => {
        editor.color(color?.value ?? null);
        colors.hidden = true;
        colorButton.setAttribute('aria-expanded', 'false');
      },
    });
  const colors = el('div', { class: 'oc-note__colors', hidden: true, role: 'group', 'aria-label': 'Text colour' }, [
    ...TEXT_COLORS.map(swatchButton),
    swatchButton(null),
  ]);
  const colorButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon',
      type: 'button',
      title: 'Text colour',
      'aria-label': 'Text colour',
      'aria-expanded': 'false',
      onmousedown: (event) => {
        event.preventDefault();
      },
      onclick: () => {
        colors.hidden = !colors.hidden;
        colorButton.setAttribute('aria-expanded', String(!colors.hidden));
      },
    },
    lineIcon(COLOR_ICON),
  );
  const pickerLabel = el('span', { class: 'oc-note__picker-size', 'aria-live': 'polite' });
  const cells = Array.from({ length: PICKER_ROWS }, (_, row) =>
    Array.from({ length: PICKER_COLUMNS }, (_, column) =>
      el('button', {
        class: 'oc-note__picker-cell',
        type: 'button',
        tabindex: '-1',
        'aria-label': `${(column + 1).toString()} columns, ${(row + 1).toString()} rows`,
        onmousedown: keepSelection,
        onmousemove: () => {
          choose(column + 1, row + 1);
        },
        onfocus: () => {
          choose(column + 1, row + 1);
        },
        onclick: () => {
          togglePicker(false);
          editor.insertTable(column + 1, row + 1);
          onUse();
        },
      }),
    ),
  );
  const choose = (columns: number, rows: number): void => {
    cells.forEach((row, r) => {
      row.forEach((cell, c) => {
        cell.classList.toggle('is-in', r < rows && c < columns);
        cell.tabIndex = r === rows - 1 && c === columns - 1 ? 0 : -1;
      });
    });
    pickerLabel.textContent = `${columns.toString()} ${columns === 1 ? 'column' : 'columns'}, ${rows.toString()} ${rows === 1 ? 'row' : 'rows'}`;
  };
  const picker = el('div', { class: 'oc-note__picker', hidden: true, role: 'group', 'aria-label': 'Table size' }, [
    el(
      'div',
      {
        class: 'oc-note__picker-grid',
        onkeydown: (event) => {
          const row = cells.findIndex((line) => line.includes(event.target as HTMLButtonElement));
          const column = cells[row]?.indexOf(event.target as HTMLButtonElement) ?? -1;
          if (row < 0) return;
          if (event.key === 'Escape') {
            event.stopPropagation();
            togglePicker(false);
            tableButton.focus();
          } else {
            const steps: Partial<Record<string, readonly [number, number]>> = {
              ArrowUp: [-1, 0],
              ArrowDown: [1, 0],
              ArrowLeft: [0, -1],
              ArrowRight: [0, 1],
            };
            const step = steps[event.key];
            if (!step) return;
            cells[row + step[0]]?.[column + step[1]]?.focus();
          }
          event.preventDefault();
        },
      },
      cells.flat(),
    ),
    pickerLabel,
  ]);
  choose(3, 3);
  const togglePicker = (open: boolean): void => {
    picker.hidden = !open;
    tableButton.setAttribute('aria-expanded', String(open));
  };
  const guideButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon',
      type: 'button',
      title: 'Markdown guide',
      'aria-label': 'Markdown guide',
      'aria-expanded': 'false',
      onclick: () => {
        guide.hidden = !guide.hidden;
        guideButton.setAttribute('aria-expanded', String(!guide.hidden));
      },
    },
    lineIcon(HELP_ICON),
  );
  const useTool = (format: MarkdownFormat): void => {
    editor.format(format);
    onUse();
  };
  const toolButton = (
    format: MarkdownFormat,
    onclick: (event: MouseEvent) => void = () => {
      useTool(format);
    },
  ): HTMLButtonElement => {
    const { label, icon } = FORMAT_TOOLS[format];
    const shortcut = shortcutLabel(FORMAT_SHORTCUTS[format]);
    return el(
      'button',
      {
        class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon',
        type: 'button',
        // The key opens the page's search while no word is selected.
        title: format === 'link' ? `Link (${shortcut} on selected words)` : `${label} (${shortcut})`,
        'aria-label': label,
        'aria-keyshortcuts': ariaKeyShortcuts(FORMAT_SHORTCUTS[format]),
        onmousedown: (event) => {
          event.preventDefault();
        },
        onclick,
      },
      lineIcon(icon),
    );
  };
  const tableButton = toolButton('table', (event) => {
    togglePicker(!!picker.hidden);
    // A click by key goes on with the keys.
    if (event.detail === 0 && !picker.hidden) picker.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  });
  tableButton.setAttribute('aria-expanded', 'false');
  const groups = TOOL_GROUPS.flatMap((group, i) => [
    i > 0 ? el('span', { class: 'oc-note__tools-sep', 'aria-hidden': 'true' }) : null,
    ...group.map((format) => (format === 'table' ? tableButton : toolButton(format))),
    i === 0 ? colorButton : null,
  ]);
  return el(
    'div',
    {
      class: 'oc-note__toolbar',
      onkeydown: (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        editor.resume();
      },
    },
    [
      el(
        'div',
        {
          class: 'oc-note__tools',
          role: 'toolbar',
          'aria-label': 'Formatting',
          'aria-keyshortcuts': ariaKeyShortcuts(NOTE_TOOLS_KEY),
        },
        [...groups, el('span', { class: 'oc-note__tools-end' }, guideButton)],
      ),
      colors,
      picker,
      guide,
    ],
  );
}

/** Moves the focus from the text to the tools, or to the button after them that shows them while they are folded. */
export function focusNoteTools(toolbar: HTMLElement): void {
  const place = toolbar.hidden ? toolbar.nextElementSibling : toolbar;
  place?.querySelector<HTMLElement>('button:not([hidden])')?.focus();
}
